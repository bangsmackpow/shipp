import { env } from 'cloudflare:workers'

export function db() {
  return env.DB
}

export async function first<T>(
  sql: string,
  ...params: Array<unknown>
): Promise<T | null> {
  return (await env.DB.prepare(sql).bind(...params).first<T>()) ?? null
}

export async function all<T>(
  sql: string,
  ...params: Array<unknown>
): Promise<Array<T>> {
  const result = await env.DB.prepare(sql).bind(...params).all<T>()
  return result.results ?? []
}

export async function run(sql: string, ...params: Array<unknown>) {
  return env.DB.prepare(sql).bind(...params).run()
}

export async function batch(statements: Array<D1PreparedStatement>) {
  return env.DB.batch(statements)
}

export function nowIso() {
  return new Date().toISOString()
}

export function addDays(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString()
}

export function addMinutes(minutes: number) {
  return new Date(Date.now() + minutes * 60000).toISOString()
}

export async function audit(
  userId: string | null,
  action: string,
  entity: string,
  entityId: string | null,
  meta?: Record<string, unknown>,
) {
  await run(
    `INSERT INTO audit_log (id, user_id, action, entity, entity_id, meta, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    userId,
    action,
    entity,
    entityId,
    meta ? JSON.stringify(meta) : null,
    nowIso(),
  )
}
