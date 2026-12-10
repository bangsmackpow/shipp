import { env } from 'cloudflare:workers'
import { addMinutes, first, nowIso, all, run } from '../db'
import {
  renderShipmentEmail,
  renderSystemEmail,
  type ShipmentEmailPayload,
} from './templates'

export type RecipientType = 'shipper' | 'recipient' | 'admin'

type OutboxRow = {
  id: string
  shipment_id: string | null
  event_key: string
  template: string
  recipient: string
  recipient_type: RecipientType
  payload: string
  status: 'queued' | 'sending' | 'sent' | 'failed'
  attempts: number
  next_attempt_at: string | null
  sent_at: string | null
  provider_message_id: string | null
  error: string | null
  created_at: string
  updated_at: string
}

type SystemPayload = {
  kind: 'invite' | 'reset' | 'test'
  name: string
  url?: string
  companyName: string
  inviterName?: string
  expiresIn?: string
}

export async function enqueueEmail(input: {
  shipmentId: string | null
  eventKey: string
  template: 'shipment' | 'system'
  recipient: string
  recipientType: RecipientType
  payload: ShipmentEmailPayload | SystemPayload
}) {
  const now = nowIso()
  const id = crypto.randomUUID()
  await run(
    `INSERT OR IGNORE INTO notification_outbox
      (id, shipment_id, event_key, template, recipient, recipient_type, payload, status, attempts, next_attempt_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?)`,
    id,
    input.shipmentId,
    input.eventKey,
    input.template,
    input.recipient.toLowerCase(),
    input.recipientType,
    JSON.stringify(input.payload),
    now,
    now,
    now,
  )

  const row = await first<{ id: string }>(
    `SELECT id FROM notification_outbox
      WHERE shipment_id IS ? AND event_key = ? AND recipient = ?`,
    input.shipmentId,
    input.eventKey,
    input.recipient.toLowerCase(),
  )
  if (row) await kickQueue(row.id)
  return row?.id ?? null
}

async function kickQueue(id: string) {
  try {
    await env.EMAIL_QUEUE.send({ outboxId: id })
  } catch (error) {
    console.warn('Could not enqueue email message; cron will retry.', error)
  }
}

export async function sendOutboxRow(id: string): Promise<boolean> {
  const row = await first<OutboxRow>(
    `SELECT * FROM notification_outbox WHERE id = ?`,
    id,
  )
  if (!row) return true
  if (row.status === 'sent') return true

  await run(
    `UPDATE notification_outbox SET status = 'sending', updated_at = ? WHERE id = ?`,
    nowIso(),
    id,
  )

  let subject = ''
  let html = ''
  let text = ''

  try {
    const payload = JSON.parse(row.payload) as ShipmentEmailPayload | SystemPayload
    if (row.template === 'shipment') {
      const rendered = renderShipmentEmail(payload as ShipmentEmailPayload)
      subject = rendered.subject
      html = rendered.html
      text = rendered.text
    } else {
      const rendered = renderSystemEmail(payload as SystemPayload)
      subject = rendered.subject
      html = rendered.html
      text = rendered.text
    }

    if (env.MAIL_MODE === 'log' || !env.EMAIL) {
      console.log(
        `[mail:log] to=${row.recipient} subject=${JSON.stringify(subject)}`,
      )
      await markSent(row.id, 'log-local', null)
      return true
    }

    const result = await env.EMAIL.send({
      to: row.recipient,
      from: env.EMAIL_FROM,
      subject,
      html,
      text,
    })
    await markSent(row.id, result.messageId, null)
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const attempts = row.attempts + 1
    const permanent = attempts >= 5
    const nextAttempt = permanent ? null : addMinutes([1, 5, 15, 30, 60][attempts - 1] ?? 60)
    await run(
      `UPDATE notification_outbox
          SET status = ?, attempts = ?, error = ?, next_attempt_at = ?, updated_at = ?
        WHERE id = ?`,
      permanent ? 'failed' : 'queued',
      attempts,
      message.slice(0, 500),
      nextAttempt,
      nowIso(),
      row.id,
    )
    console.error('Email send failed', row.id, message)
    return false
  }
}

async function markSent(id: string, providerMessageId: string, error: string | null) {
  await run(
    `UPDATE notification_outbox
        SET status = 'sent', attempts = attempts + 1, provider_message_id = ?, error = ?,
            sent_at = ?, next_attempt_at = NULL, updated_at = ?
      WHERE id = ?`,
    providerMessageId,
    error,
    nowIso(),
    nowIso(),
    id,
  )
}

export async function flushOutbox(limit = 25) {
  const rows = await all<{ id: string }>(
    `SELECT id FROM notification_outbox
      WHERE status = 'queued' AND attempts < 5
        AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
      ORDER BY created_at ASC
      LIMIT ?`,
    nowIso(),
    limit,
  )
  for (const row of rows) await sendOutboxRow(row.id)
  return rows.length
}

export async function processEmailQueue(batch: MessageBatch<{ outboxId: string }>) {
  for (const message of batch.messages) {
    try {
      await sendOutboxRow(message.body.outboxId)
      message.ack()
    } catch (error) {
      console.error('Queue message failed', error)
      message.retry()
    }
  }
}

export async function sendTestEmail(to: string) {
  return enqueueEmail({
    shipmentId: null,
    eventKey: `test:${Date.now()}`,
    template: 'system',
    recipient: to,
    recipientType: 'admin',
    payload: {
      kind: 'test',
      name: 'Test recipient',
      companyName: env.APP_NAME,
    },
  })
}

export async function outboxForShipment(shipmentId: string) {
  return all<OutboxRow>(
    `SELECT * FROM notification_outbox WHERE shipment_id = ? ORDER BY created_at DESC`,
    shipmentId,
  )
}
