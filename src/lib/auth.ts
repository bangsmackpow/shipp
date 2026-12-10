import {
  deleteCookie,
  getCookie,
  getRequest,
  setCookie,
} from '@tanstack/react-start/server'
import { redirect } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { first, nowIso } from './db'
import { hashToken, randomToken, sha256Hex } from './crypto'

export const SESSION_COOKIE = 'shipp_session'
const SESSION_DAYS = 14

export type SessionUser = {
  id: string
  email: string
  name: string
  role: 'admin' | 'operator'
  status: 'active' | 'disabled'
  session_id: string
}

export type SessionRow = SessionUser & {
  expires_at: string
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  let token: string | undefined
  try {
    token = getCookie(SESSION_COOKIE)
  } catch {
    return null
  }
  if (!token) return null
  const tokenHash = await hashToken(token)
  const row = await first<SessionRow>(
    `SELECT u.id, u.email, u.name, u.role, u.status, s.id AS session_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'
      LIMIT 1`,
    tokenHash,
    nowIso(),
  )
  if (!row) return null
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status,
    session_id: row.session_id,
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) throw redirect({ to: '/login' })
  return user
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser()
  if (user.role !== 'admin') {
    throw new Error('Only admins can do that.')
  }
  return user
}

export async function createSession(userId: string) {
  const token = randomToken(32)
  const tokenHash = await hashToken(token)
  const now = new Date()
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000)
  let ip: string | null = null
  let userAgent: string | null = null
  try {
    const request = getRequest()
    ip = request.headers.get('cf-connecting-ip')
    userAgent = request.headers.get('user-agent')
  } catch {
    // ignore, not in a request context
  }
  const { run } = await import('./db')
  await run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    userId,
    tokenHash,
    expires.toISOString(),
    ip,
    userAgent,
    now.toISOString(),
  )
  setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps(),
    path: '/',
    expires,
  })
}

export function destroySession() {
  let token: string | undefined
  try {
    token = getCookie(SESSION_COOKIE)
  } catch {
    token = undefined
  }
  if (token) {
    void hashToken(token).then(async (hash) => {
      const { run } = await import('./db')
      await run(`DELETE FROM sessions WHERE token_hash = ?`, hash)
    })
  }
  try {
    deleteCookie(SESSION_COOKIE, { path: '/' })
  } catch {
    // ignore
  }
}

export function isHttps() {
  try {
    return new URL(getRequest().url).protocol === 'https:'
  } catch {
    return true
  }
}

export function getClientIp() {
  try {
    return getRequest().headers.get('cf-connecting-ip') ?? '127.0.0.1'
  } catch {
    return '127.0.0.1'
  }
}

export function getUserAgent() {
  try {
    return getRequest().headers.get('user-agent') ?? null
  } catch {
    return null
  }
}

/** Rejects cross-site form posts while allowing server-side/SSR calls. */
export function assertSameOrigin() {
  let request: Request
  try {
    request = getRequest()
  } catch {
    return
  }
  const origin = request.headers.get('origin')
  if (!origin) return
  try {
    if (new URL(origin).host !== new URL(request.url).host) {
      throw new Error('Invalid request origin.')
    }
  } catch {
    throw new Error('Invalid request origin.')
  }
}

type Bucket = { count: number; resetAt: number }

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
) {
  try {
    const cacheKey = `rl:${key}:${await sha256Hex(key)}`
    const existing = await env.CACHE.get<Bucket>(cacheKey, 'json')
    const now = Date.now()
    if (existing && existing.resetAt > now) {
      if (existing.count >= limit) return false
      await env.CACHE.put(
        cacheKey,
        JSON.stringify({ count: existing.count + 1, resetAt: existing.resetAt }),
        { expirationTtl: windowSeconds },
      )
      return true
    }
    await env.CACHE.put(
      cacheKey,
      JSON.stringify({ count: 1, resetAt: now + windowSeconds * 1000 }),
      { expirationTtl: windowSeconds },
    )
    return true
  } catch {
    return true
  }
}

export async function clearRateLimit(key: string) {
  try {
    await env.CACHE.delete(`rl:${key}:${await sha256Hex(key)}`)
  } catch {
    // ignore
  }
}
