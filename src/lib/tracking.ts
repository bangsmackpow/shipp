import { all, first, nowIso, run } from './db'
import { getTrack } from './shippo'
import { notifyShipment, type ShipmentEvent } from './notifications'
import { sha256Hex } from './crypto'

type TrackingRow = {
  id: string
  status: string
  tracking_number: string | null
  carrier: string | null
}

const RANK: Record<string, number> = {
  draft: 0,
  purchased: 1,
  in_transit: 2,
  out_for_delivery: 3,
  exception: 3,
  returned: 4,
  delivered: 5,
  voided: -1,
}

export function mapTrackingStatus(
  rawStatus: string | null | undefined,
  detail?: string | null,
): { status: string; event: ShipmentEvent | null } {
  const status = (rawStatus ?? '').toUpperCase().replace(/[\s-]+/g, '_')
  const text = `${detail ?? ''}`.toLowerCase()
  if (status === 'DELIVERED') return { status: 'delivered', event: 'delivered' }
  if (status === 'RETURNED') return { status: 'returned', event: 'returned' }
  if (status === 'FAILURE' || status === 'EXPIRED' || status === 'EXCEPTION')
    return { status: 'exception', event: 'exception' }
  if (status === 'PRE_TRANSIT' || status === 'PURCHASED')
    return { status: 'purchased', event: null }
  if (status === 'OUT_FOR_DELIVERY' || text.includes('out for delivery'))
    return { status: 'out_for_delivery', event: 'out_for_delivery' }
  if (status === 'TRANSIT' || status === 'IN_TRANSIT')
    return { status: 'in_transit', event: 'in_transit' }
  return { status: 'in_transit', event: 'in_transit' }
}

export async function applyTrackingEvent(input: {
  shipmentId: string
  status: string
  statusDetail?: string | null
  message?: string | null
  location?: string | null
  occurredAt: string
  source?: string
  raw?: unknown
}) {
  const shipment = await first<TrackingRow>(
    `SELECT id, status, tracking_number, carrier FROM shipments WHERE id = ?`,
    input.shipmentId,
  )
  if (!shipment) return { applied: false, event: null as ShipmentEvent | null }

  const inserted = await run(
    `INSERT OR IGNORE INTO tracking_events
      (id, shipment_id, status, status_detail, message, location, occurred_at, source, raw, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    shipment.id,
    input.status,
    input.statusDetail ?? null,
    input.message ?? null,
    input.location ?? null,
    input.occurredAt,
    input.source ?? 'shippo',
    input.raw ? JSON.stringify(input.raw) : null,
    nowIso(),
  )

  const duplicate = (inserted.meta.changes ?? 0) === 0
  if (duplicate) return { applied: false, event: null as ShipmentEvent | null }

  const { event } = mapTrackingStatus(input.status, input.statusDetail)
  const currentRank = RANK[shipment.status] ?? 0
  const nextRank = RANK[input.status] ?? currentRank

  // Never move a shipment backwards (e.g. a late in-transit scan after delivery).
  if (nextRank < currentRank && input.status !== 'exception') {
    return { applied: true, event: null as ShipmentEvent | null }
  }

  await run(
    `UPDATE shipments
        SET status = ?, status_detail = ?, updated_at = ?,
            delivered_at = CASE WHEN ? = 'delivered' THEN COALESCE(delivered_at, ?) ELSE delivered_at END
      WHERE id = ?`,
    input.status,
    input.statusDetail ?? null,
    nowIso(),
    input.status,
    input.occurredAt,
    shipment.id,
  )

  const shouldNotify = event && event !== 'label_created'
  if (shouldNotify) {
    await notifyShipment(shipment.id, event)
  }

  return { applied: true, event }
}

export type ShippoWebhookPayload = {
  event?: string
  event_id?: string
  data?: {
    tracking_number?: string
    carrier?: string
    tracking_status?: {
      status?: string
      status_details?: string
      status_date?: string
      location?: {
        city?: string
        state?: string
        zip?: string
        country?: string
      }
    }
    object_id?: string
  }
}

export async function handleShippoWebhook(
  payload: ShippoWebhookPayload,
  rawBody: string,
) {
  const eventType = payload.event ?? 'unknown'
  const eventId =
    payload.event_id ??
    (await sha256Hex(rawBody).then((hash) => `${eventType}:${hash}`))

  const inserted = await run(
    `INSERT OR IGNORE INTO webhook_deliveries
      (id, event_id, event_type, payload, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    eventId,
    eventType,
    rawBody,
    nowIso(),
  )

  if ((inserted.meta.changes ?? 0) === 0) {
    return { duplicate: true, handled: false }
  }

  try {
    if (eventType !== 'track_updated') {
      await run(
        `UPDATE webhook_deliveries SET processed_at = ?, error = ? WHERE event_id = ?`,
        nowIso(),
        `Ignored event type ${eventType}`,
        eventId,
      )
      return { duplicate: false, handled: false }
    }

    const trackingNumber = payload.data?.tracking_number
    if (!trackingNumber) {
      throw new Error('Webhook did not include a tracking number.')
    }

    const shipment = await first<{ id: string }>(
      `SELECT id FROM shipments WHERE tracking_number = ? LIMIT 1`,
      trackingNumber,
    )
    if (!shipment) {
      await run(
        `UPDATE webhook_deliveries SET processed_at = ?, error = ? WHERE event_id = ?`,
        nowIso(),
        'No local shipment matches this tracking number.',
        eventId,
      )
      return { duplicate: false, handled: false }
    }

    const tracking = payload.data?.tracking_status
    const mapped = mapTrackingStatus(tracking?.status, tracking?.status_details)
    const location = tracking?.location
      ? [tracking.location.city, tracking.location.state]
          .filter(Boolean)
          .join(', ')
      : null

    const result = await applyTrackingEvent({
      shipmentId: shipment.id,
      status: mapped.status,
      statusDetail: tracking?.status_details ?? null,
      message: tracking?.status_details ?? null,
      location,
      occurredAt: tracking?.status_date ?? nowIso(),
      source: 'shippo-webhook',
      raw: payload,
    })

    await run(
      `UPDATE webhook_deliveries SET processed_at = ?, error = NULL WHERE event_id = ?`,
      nowIso(),
      eventId,
    )
    return { duplicate: false, handled: true, ...result }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await run(
      `UPDATE webhook_deliveries SET processed_at = ?, error = ? WHERE event_id = ?`,
      nowIso(),
      message.slice(0, 500),
      eventId,
    )
    return { duplicate: false, handled: false, error: message }
  }
}

export async function reconcileTracking() {
  const stale = await all<{
    id: string
    tracking_number: string
    carrier: string
  }>(
    `SELECT s.id, s.tracking_number, s.carrier
       FROM shipments s
      WHERE s.status IN ('purchased', 'in_transit', 'out_for_delivery')
        AND s.tracking_number IS NOT NULL
        AND s.carrier IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM tracking_events e
           WHERE e.shipment_id = s.id AND e.created_at > ?
        )
      ORDER BY s.updated_at ASC
      LIMIT 25`,
    new Date(Date.now() - 12 * 3600000).toISOString(),
  )

  let checked = 0
  for (const shipment of stale) {
    const track = await getTrack(shipment.carrier, shipment.tracking_number)
    if (!track?.tracking_status?.status) continue
    const mapped = mapTrackingStatus(
      track.tracking_status.status,
      track.tracking_status.status_details,
    )
    await applyTrackingEvent({
      shipmentId: shipment.id,
      status: mapped.status,
      statusDetail: track.tracking_status.status_details ?? null,
      message: track.tracking_status.status_details ?? null,
      occurredAt: track.tracking_status.status_date ?? nowIso(),
      source: 'shippo-poll',
      raw: track,
    })
    checked += 1
  }
  return checked
}
