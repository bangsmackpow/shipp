import { first } from './db'
import { enqueueEmail } from './email/outbox'
import type { EmailEvent, ShipmentEmailPayload } from './email/templates'
import { publicTrackingUrl } from './public-token'
import { getSettings } from './settings'

export type ShipmentEvent = EmailEvent

type ShipmentSummary = {
  id: string
  status: string
  carrier: string | null
  service: string | null
  tracking_number: string | null
  tracking_url: string | null
  rate_snapshot: string | null
  purchased_at: string | null
  is_return: number
  contact_name: string | null
  contact_email: string | null
  contact_city: string | null
  contact_state: string | null
  creator_email: string | null
  creator_name: string | null
}

export async function notifyShipment(
  shipmentId: string,
  event: ShipmentEvent,
  options?: {
    dedupeKey?: string
    audience?: 'both' | 'recipient' | 'shipper'
  },
) {
  const settings = await getSettings()
  const isLabelEvent = event === 'label_created' || event === 'return_created'
  if (!isLabelEvent && settings.tracking_notifications !== '1') return

  const eventKey = options?.dedupeKey ?? `status:${event}`
  const audience = options?.audience ?? 'both'

  const shipment = await first<ShipmentSummary>(
    `SELECT s.id, s.status, s.carrier, s.service, s.tracking_number, s.tracking_url,
            s.rate_snapshot, s.purchased_at, s.is_return,
            c.name AS contact_name, c.email AS contact_email,
            c.city AS contact_city, c.state AS contact_state,
            u.email AS creator_email, u.name AS creator_name
       FROM shipments s
       JOIN users u ON u.id = s.created_by
       LEFT JOIN contacts c ON c.id = s.contact_id
      WHERE s.id = ?`,
    shipmentId,
  )
  if (!shipment) return null

  const trackingUrl = await publicTrackingUrl(shipment.id)
  const companyName = settings.company_name ?? 'Shipp'
  const eta = estimateDelivery(shipment)

  const payloadBase = {
    event,
    trackingNumber: shipment.tracking_number,
    carrier: shipment.carrier,
    service: shipment.service,
    trackingUrl,
    eta,
    statusDetail: null,
    companyName,
    isReturn: shipment.is_return === 1,
    recipientName: shipment.creator_name ?? 'there',
    contactName: shipment.contact_name ?? 'your recipient',
  }

  const queued: Array<string | null> = []

  const recipientEmail = shipment.contact_email
  if (recipientEmail && audience !== 'shipper') {
    queued.push(
      await enqueueEmail({
        shipmentId: shipment.id,
        eventKey,
        template: 'shipment',
        recipient: recipientEmail,
        recipientType: 'recipient',
        payload: {
          ...payloadBase,
          audience: 'recipient',
        } satisfies ShipmentEmailPayload,
      }),
    )
  }

  if (shipment.creator_email && audience !== 'recipient') {
    queued.push(
      await enqueueEmail({
        shipmentId: shipment.id,
        eventKey,
        template: 'shipment',
        recipient: shipment.creator_email,
        recipientType: 'shipper',
        payload: {
          ...payloadBase,
          audience: 'shipper',
        } satisfies ShipmentEmailPayload,
      }),
    )
  }

  return queued
}

function estimateDelivery(shipment: ShipmentSummary) {
  if (!shipment.purchased_at || !shipment.rate_snapshot) return null
  try {
    const rate = JSON.parse(shipment.rate_snapshot) as {
      estimatedDays?: number | null
    }
    if (!rate.estimatedDays) return null
    const date = new Date(
      new Date(shipment.purchased_at).getTime() +
        rate.estimatedDays * 86400000,
    )
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'America/Chicago',
    }).format(date)
  } catch {
    return null
  }
}
