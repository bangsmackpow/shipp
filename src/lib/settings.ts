import { all, batch, db, nowIso, run } from './db'

export type SettingsMap = Record<string, string>

export const DEFAULT_SETTINGS: SettingsMap = {
  company_name: 'Shipp',
  default_label_format: 'pdf_letter',
  default_signature: '0',
  default_insurance: '0',
  carriers: 'USPS,UPS,FedEx',
  public_tracking: '1',
  tracking_notifications: '1',
  support_email: '',
}

export async function getSettings(): Promise<SettingsMap> {
  const rows = await all<{ key: string; value: string }>(
    `SELECT key, value FROM settings`,
  )
  const map = { ...DEFAULT_SETTINGS }
  for (const row of rows) map[row.key] = row.value
  return map
}

export async function getSetting(key: string, fallback = '') {
  const settings = await getSettings()
  return settings[key] ?? fallback
}

export async function saveSettings(values: SettingsMap) {
  const now = nowIso()
  const statements = Object.entries(values).map(([key, value]) =>
    db()
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(key, value, now),
  )
  if (statements.length) await batch(statements)
}

export async function settingEnabled(key: string) {
  return (await getSetting(key, '1')) === '1'
}

export async function enabledCarriers(): Promise<Array<string>> {
  const raw = await getSetting('carriers', 'USPS,UPS,FedEx')
  return raw
    .split(',')
    .map((carrier) => carrier.trim().toUpperCase())
    .filter(Boolean)
}

export async function touchSetting(key: string, value: string) {
  await run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    value,
    nowIso(),
  )
}
