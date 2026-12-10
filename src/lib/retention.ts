import { env } from 'cloudflare:workers'
import { all, nowIso, run } from './db'

const TWO_YEARS_MS = 2 * 365 * 86400000

/** Removes label and manifest PDFs older than the retention window. */
export async function purgeOldLabels() {
  const cutoff = new Date(Date.now() - TWO_YEARS_MS).toISOString()

  const shipments = await all<{
    id: string
    label_key: string | null
    commercial_invoice_key: string | null
  }>(
    `SELECT id, label_key, commercial_invoice_key
       FROM shipments
      WHERE purchased_at IS NOT NULL AND purchased_at < ?
        AND (label_key IS NOT NULL OR commercial_invoice_key IS NOT NULL)
      LIMIT 100`,
    cutoff,
  )

  const keys = shipments
    .flatMap((row) => [row.label_key, row.commercial_invoice_key])
    .filter((key): key is string => Boolean(key))
  if (keys.length) {
    try {
      await env.LABELS.delete(keys)
    } catch (error) {
      console.error('Could not purge label objects', error)
    }
  }
  for (const shipment of shipments) {
    await run(
      `UPDATE shipments SET label_key = NULL, commercial_invoice_key = NULL, updated_at = ? WHERE id = ?`,
      nowIso(),
      shipment.id,
    )
  }

  const manifests = await all<{ id: string; r2_key: string | null }>(
    `SELECT id, r2_key FROM manifests WHERE created_at < ? AND r2_key IS NOT NULL LIMIT 100`,
    cutoff,
  )
  const manifestKeys = manifests
    .map((row) => row.r2_key)
    .filter((key): key is string => Boolean(key))
  if (manifestKeys.length) {
    try {
      await env.LABELS.delete(manifestKeys)
      await run(
        `UPDATE manifests SET r2_key = NULL WHERE id IN (${manifests.map(() => '?').join(',')})`,
        ...manifests.map((row) => row.id),
      )
    } catch (error) {
      console.error('Could not purge manifest objects', error)
    }
  }

  return { shipments: shipments.length, manifests: manifests.length }
}
