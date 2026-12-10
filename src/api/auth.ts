import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { env } from 'cloudflare:workers'
import {
  addDays,
  audit,
  first,
  nowIso,
  run,
  all,
} from '~/lib/db'
import {
  hashPassword,
  hashToken,
  randomToken,
  verifyPassword,
} from '~/lib/crypto'
import {
  assertSameOrigin,
  checkRateLimit,
  clearRateLimit,
  createSession,
  destroySession,
  getClientIp,
  getCurrentUser,
  requireAdmin,
} from '~/lib/auth'
import { enqueueEmail, sendOutboxRow } from '~/lib/email/outbox'
import { getSettings } from '~/lib/settings'

const emailSchema = z.string().trim().toLowerCase().email()
const passwordSchema = z.string().min(10, 'Use at least 10 characters.')

type UserRow = {
  id: string
  email: string
  name: string
  role: 'admin' | 'operator'
  status: 'active' | 'disabled'
  last_login_at: string | null
  created_at: string
}

export const getSession = createServerFn({ method: 'GET' }).handler(
  async () => {
    const user = await getCurrentUser()
    return user
      ? {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        }
      : null
  },
)

export const needsSetup = createServerFn({ method: 'GET' }).handler(
  async () => {
    const row = await first<{ count: number }>(`SELECT COUNT(*) AS count FROM users`)
    return (row?.count ?? 0) === 0
  },
)

export const setupAdmin = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      name: z.string().trim().min(1),
      email: emailSchema,
      password: passwordSchema,
    }),
  )
  .handler(async ({ data }) => {
    assertSameOrigin()
    const row = await first<{ count: number }>(`SELECT COUNT(*) AS count FROM users`)
    if ((row?.count ?? 0) > 0) throw new Error('Setup has already been completed.')

    const now = nowIso()
    const id = crypto.randomUUID()
    await run(
      `INSERT INTO users (id, email, name, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 'active', ?, ?)`,
      id,
      data.email,
      data.name,
      await hashPassword(data.password),
      now,
      now,
    )
    await createSession(id)
    await audit(id, 'setup.completed', 'user', id)
    return { id, email: data.email, name: data.name, role: 'admin' as const }
  },
)

export const login = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      email: emailSchema,
      password: z.string().min(1),
    }),
  )
  .handler(async ({ data }) => {
    assertSameOrigin()
    const ip = getClientIp()
    const allowed = await checkRateLimit(
      `login:${ip}:${data.email}`,
      10,
      15 * 60,
    )
    if (!allowed) {
      throw new Error('Too many attempts. Try again in a few minutes.')
    }

    const user = await first<
      UserRow & { password_hash: string }
    >(
      `SELECT id, email, name, password_hash, role, status FROM users WHERE email = ?`,
      data.email,
    )
    if (!user || !(await verifyPassword(data.password, user.password_hash))) {
      throw new Error('Email or password is incorrect.')
    }
    if (user.status !== 'active') {
      throw new Error('This account is disabled. Contact an admin.')
    }

    await createSession(user.id)
    await run(`UPDATE users SET last_login_at = ? WHERE id = ?`, nowIso(), user.id)
    await clearRateLimit(`login:${ip}:${data.email}`)
    await audit(user.id, 'auth.login', 'user', user.id)
    return { ok: true, role: user.role }
  },
)

export const logout = createServerFn({ method: 'POST' }).handler(async () => {
  destroySession()
  return { ok: true }
})

export const createInvite = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      email: emailSchema,
      name: z.string().trim().default(''),
      role: z.enum(['admin', 'operator']).default('operator'),
    }),
  )
  .handler(async ({ data }) => {
    assertSameOrigin()
    const admin = await requireAdmin()
    const existing = await first<{ id: string }>(
      `SELECT id FROM users WHERE email = ?`,
      data.email,
    )
    if (existing) throw new Error('A user with that email already exists.')

    const token = randomToken(32)
    const id = crypto.randomUUID()
    const now = nowIso()
    const expires = addDays(7)
    await run(
      `INSERT INTO invites (id, email, name, role, token_hash, invited_by, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      data.email,
      data.name,
      data.role,
      await hashToken(token),
      admin.id,
      expires,
      now,
    )
    await audit(admin.id, 'invite.created', 'invite', id, { email: data.email })

    const settings = await getSettings()
    const outboxId = await enqueueEmail({
      shipmentId: null,
      eventKey: `invite:${id}`,
      template: 'system',
      recipient: data.email,
      recipientType: 'admin',
      payload: {
        kind: 'invite',
        name: data.name || data.email,
        companyName: settings.company_name ?? env.APP_NAME,
        inviterName: admin.name,
        url: `${env.APP_URL.replace(/\/$/, '')}/accept-invite?token=${token}`,
        expiresIn: '7 days',
      },
    })
    if (outboxId) await sendOutboxRow(outboxId)

    return {
      id,
      email: data.email,
      role: data.role,
      expires_at: expires,
      inviteUrl: `${env.APP_URL.replace(/\/$/, '')}/accept-invite?token=${token}`,
    }
  },
)

export const getInvite = createServerFn({ method: 'GET' })
  .validator(z.object({ token: z.string().min(10) }))
  .handler(async ({ data }) => {
    const invite = await first<{
      id: string
      email: string
      name: string
      role: 'admin' | 'operator'
      expires_at: string
      accepted_at: string | null
    }>(
      `SELECT id, email, name, role, expires_at, accepted_at
         FROM invites WHERE token_hash = ?`,
      await hashToken(data.token),
    )
    if (!invite || invite.accepted_at || new Date(invite.expires_at) < new Date()) {
      return null
    }
    return invite
  },
)

export const acceptInvite = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      token: z.string().min(10),
      name: z.string().trim().min(1),
      password: passwordSchema,
    }),
  )
  .handler(async ({ data }) => {
    assertSameOrigin()
    const invite = await first<{
      id: string
      email: string
      role: 'admin' | 'operator'
      expires_at: string
      accepted_at: string | null
    }>(
      `SELECT id, email, role, expires_at, accepted_at
         FROM invites WHERE token_hash = ?`,
      await hashToken(data.token),
    )
    if (!invite || invite.accepted_at) throw new Error('This invite is no longer valid.')
    if (new Date(invite.expires_at) < new Date()) throw new Error('This invite has expired.')

    const now = nowIso()
    const userId = crypto.randomUUID()
    await run(
      `INSERT INTO users (id, email, name, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      userId,
      invite.email,
      data.name,
      await hashPassword(data.password),
      invite.role,
      now,
      now,
    )
    await run(
      `UPDATE invites SET accepted_at = ? WHERE id = ?`,
      now,
      invite.id,
    )
    await createSession(userId)
    await audit(userId, 'invite.accepted', 'user', userId)
    return { ok: true }
  },
)

export const requestPasswordReset = createServerFn({ method: 'POST' })
  .validator(z.object({ email: emailSchema }))
  .handler(async ({ data }) => {
    assertSameOrigin()
    const allowed = await checkRateLimit(
      `reset:${getClientIp()}:${data.email}`,
      5,
      60 * 60,
    )
    if (!allowed) return { ok: true }

    const user = await first<{ id: string; name: string; email: string }>(
      `SELECT id, name, email FROM users WHERE email = ? AND status = 'active'`,
      data.email,
    )
    if (!user) return { ok: true }

    const token = randomToken(32)
    const id = crypto.randomUUID()
    await run(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      id,
      user.id,
      await hashToken(token),
      addDays(1),
      nowIso(),
    )
    await audit(user.id, 'password.reset_requested', 'user', user.id)

    const settings = await getSettings()
    const outboxId = await enqueueEmail({
      shipmentId: null,
      eventKey: `reset:${id}`,
      template: 'system',
      recipient: user.email,
      recipientType: 'admin',
      payload: {
        kind: 'reset',
        name: user.name,
        companyName: settings.company_name ?? env.APP_NAME,
        url: `${env.APP_URL.replace(/\/$/, '')}/reset-password?token=${token}`,
        expiresIn: '24 hours',
      },
    })
    if (outboxId) await sendOutboxRow(outboxId)
    return { ok: true }
  },
)

export const resetPassword = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      token: z.string().min(10),
      password: passwordSchema,
    }),
  )
  .handler(async ({ data }) => {
    assertSameOrigin()
    const row = await first<{
      id: string
      user_id: string
      expires_at: string
      used_at: string | null
    }>(
      `SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?`,
      await hashToken(data.token),
    )
    if (!row || row.used_at || new Date(row.expires_at) < new Date()) {
      throw new Error('This reset link is invalid or expired.')
    }
    await run(
      `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`,
      await hashPassword(data.password),
      nowIso(),
      row.user_id,
    )
    await run(`UPDATE password_resets SET used_at = ? WHERE id = ?`, nowIso(), row.id)
    await run(`DELETE FROM sessions WHERE user_id = ?`, row.user_id)
    await audit(row.user_id, 'password.reset', 'user', row.user_id)
    return { ok: true }
  },
)

export const listUsers = createServerFn({ method: 'GET' }).handler(async () => {
  await requireAdmin()
  const users = await all<UserRow>(
    `SELECT id, email, name, role, status, last_login_at, created_at
       FROM users ORDER BY created_at ASC`,
  )
  const invites = await all<{
    id: string
    email: string
    role: string
    expires_at: string
    accepted_at: string | null
    created_at: string
  }>(
    `SELECT id, email, role, expires_at, accepted_at, created_at
       FROM invites WHERE accepted_at IS NULL ORDER BY created_at DESC`,
  )
  return { users, invites }
})

export const updateUser = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().min(1),
      role: z.enum(['admin', 'operator']).optional(),
      status: z.enum(['active', 'disabled']).optional(),
    }),
  )
  .handler(async ({ data }) => {
    assertSameOrigin()
    const admin = await requireAdmin()
    if (data.id === admin.id && data.status === 'disabled') {
      throw new Error('You cannot disable your own account.')
    }
    if (data.id === admin.id && data.role === 'operator') {
      throw new Error('You cannot remove your own admin role.')
    }
    const target = await first<{ role: string; status: string }>(
      `SELECT role, status FROM users WHERE id = ?`,
      data.id,
    )
    if (!target) throw new Error('User not found.')
    if (target.role === 'admin' && (data.role === 'operator' || data.status === 'disabled')) {
      const admins = await first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'`,
      )
      if ((admins?.count ?? 0) <= 1) throw new Error('At least one active admin is required.')
    }

    await run(
      `UPDATE users SET role = COALESCE(?, role), status = COALESCE(?, status), updated_at = ? WHERE id = ?`,
      data.role ?? null,
      data.status ?? null,
      nowIso(),
      data.id,
    )
    await audit(admin.id, 'user.updated', 'user', data.id, data)
    return { ok: true }
  },
)

export const sendTestEmail = createServerFn({ method: 'POST' })
  .validator(z.object({ to: emailSchema }))
  .handler(async ({ data }) => {
    assertSameOrigin()
    const admin = await requireAdmin()
    const settings = await getSettings()
    const outboxId = await enqueueEmail({
      shipmentId: null,
      eventKey: `test:${Date.now()}`,
      template: 'system',
      recipient: data.to,
      recipientType: 'admin',
      payload: {
        kind: 'test',
        name: admin.name,
        companyName: settings.company_name ?? env.APP_NAME,
      },
    })
    const sent = outboxId ? await sendOutboxRow(outboxId) : false
    return { ok: sent, mode: env.MAIL_MODE }
  },
)

export const getAuditLog = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireAdmin()
    return all<{
      id: string
      action: string
      entity: string
      entity_id: string | null
      meta: string | null
      created_at: string
      user_name: string | null
    }>(
      `SELECT a.id, a.action, a.entity, a.entity_id, a.meta, a.created_at,
              u.name AS user_name
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC LIMIT 200`,
    )
  },
)
