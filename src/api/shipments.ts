import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { env } from 'cloudflare:workers'
import { all, audit, first, nowIso, run } from '~/lib/db'
import { requireAdmin, requireUser } from '~/lib/auth'
import { addressFromRow, type AddressFields } from '~/lib/address'
import { addressSchema, type ContactRow } from './contacts'
import type { LocationRow } from './locations'
import { upsertContactAddress, savePackagePreset } from '~/lib/contact-service'
import { getSettings, enabledCarriers } from '~/lib/settings'
import {
  buyLabel,
  createScanForm,
  createShipmentQuote,
  fetchRemoteLabel,
  isMockMode,
  mockTrackingNumber,
  registerTracking,
  voidLabel,
  type RateQuote,
} from '~/lib/shippo'
import { makeLabelPdf, makeScanFormPdf, mergePdfs } from '~/lib/label-pdf'
import { notifyShipment } from '~/lib/notifications'
import { publicTokenHash, publicTrackingUrl } from '~/lib/public-token'
import { sha256Hex } from '~/lib/crypto'

const formatSchema = z.enum(['pdf_letter', 'pdf_4x6'])

const rateSchema = z.object({
  id: z.string().min(1),
  carrier: z.string().min(1),
  service: z.string().min(1),
  amountCents: z.number().int().min(0),
  currency: z.string().default('USD'),
  estimatedDays: z.number().int().nullable().default(null),
  durationTerms: z.string().nullable().default(null),
})

export type ShipmentRecord = {
  id: string
  public_token_hash: string
  status: string
  mode: 'label' | 'external'
  parent_shipment_id: string | null
  is_return: number
  created_by: string
  from_location_id: string | null
  contact_id: string | null
  address_snapshot: string | null
  rate_snapshot: string | null
  carrier: string | null
  service: string | null
  amount_cents: number | null
  currency: string
  tracking_number: string | null
  tracking_url: string | null
  label_key: string | null
  label_format: string | null
  commercial_invoice_key: string | null
  shippo_shipment_id: string | null
  shippo_transaction_id: string | null
  shippo_rate_id: string | null
  external_carrier: string | null
  signature_required: number
  insured: number
  declared_value_cents: number | null
  contents: string | null
  notes: string | null
  manifest_id: string | null
  manifested_at: string | null
  purchased_at: string | null
  delivered_at: string | null
  canceled_at: string | null
  status_detail: string | null
  created_at: string
  updated_at: string
  contact_name?: string | null
  contact_email?: string | null
  contact_city?: string | null
  contact_state?: string | null
  creator_name?: string | null
  creator_email?: string | null
  has_label?: number
  package_count?: number
}

export type ShipmentListRow = {
  id: string
  status: string
  mode: string
  is_return: number
  carrier: string | null
  service: string | null
  amount_cents: number | null
  currency: string
  tracking_number: string | null
  created_at: string
  purchased_at: string | null
  delivered_at: string | null
  contact_name: string | null
  contact_city: string | null
  contact_state: string | null
  creator_name: string | null
  has_label: number
  package_count: number
  parent_shipment_id: string | null
}

export type PackageRow = {
  id: string
  shipment_id: string
  preset_id: string | null
  length_in: number
  width_in: number
  height_in: number
  weight_oz: number
  created_at: string
}

export type TrackingEventRow = {
  id: string
  shipment_id: string
  status: string
  status_detail: string | null
  message: string | null
  location: string | null
  occurred_at: string
  source: string
  created_at: string
}

function locationAddress(location: LocationRow): AddressFields {
  return {
    name: location.contact_name ?? location.name,
    company: location.company,
    email: location.email,
    phone: location.phone,
    street1: location.street1,
    street2: location.street2,
    city: location.city,
    state: location.state,
    zip: location.zip,
    country: location.country,
  }
}

function trackingUrlFor(carrier: string | null, tracking: string | null) {
  if (!tracking) return null
  const c = (carrier ?? '').toUpperCase()
  if (c === 'UPS') return `https://www.ups.com/track?tracknum=${tracking}`
  if (c === 'FEDEX')
    return `https://www.fedex.com/fedextrack/?trknbr=${tracking}`
  return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${tracking}`
}

async function bundle(shipmentId: string) {
  const shipment = await first<ShipmentRecord>(
    `SELECT s.*, c.name AS contact_name, c.email AS contact_email,
            c.city AS contact_city, c.state AS contact_state,
            u.name AS creator_name, u.email AS creator_email
       FROM shipments s
       JOIN users u ON u.id = s.created_by
       LEFT JOIN contacts c ON c.id = s.contact_id
      WHERE s.id = ?`,
    shipmentId,
  )
  if (!shipment) return null
  const contact = shipment.contact_id
    ? await first<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, shipment.contact_id)
    : null
  const location = shipment.from_location_id
    ? await first<LocationRow>(`SELECT * FROM locations WHERE id = ?`, shipment.from_location_id)
    : null
  const packages = await all<PackageRow>(
    `SELECT * FROM shipment_packages WHERE shipment_id = ? ORDER BY created_at ASC`,
    shipmentId,
  )
  const events = await all<TrackingEventRow>(
    `SELECT * FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at ASC`,
    shipmentId,
  )
  return { shipment, contact, location, packages, events }
}

export const listShipments = createServerFn({ method: 'GET' })
  .validator(
    z
      .object({
        query: z.string().trim().max(100).optional().default(''),
        status: z.string().trim().max(40).optional().default(''),
        limit: z.number().int().min(1).max(200).optional().default(100),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    await requireUser()
    const query = data?.query ?? ''
    const status = data?.status ?? ''
    const limit = data?.limit ?? 100
    const like = `%${query}%`
    return all<ShipmentListRow>(
      `SELECT s.id, s.status, s.mode, s.is_return, s.carrier, s.service, s.amount_cents, s.currency,
              s.tracking_number, s.created_at, s.purchased_at, s.delivered_at, s.parent_shipment_id,
              c.name AS contact_name, c.city AS contact_city, c.state AS contact_state,
              u.name AS creator_name,
              CASE WHEN s.label_key IS NOT NULL THEN 1 ELSE 0 END AS has_label,
              (SELECT COUNT(*) FROM shipment_packages p WHERE p.shipment_id = s.id) AS package_count
         FROM shipments s
         JOIN users u ON u.id = s.created_by
         LEFT JOIN contacts c ON c.id = s.contact_id
        WHERE (? = '' OR s.status = ?)
          AND (? = '' OR c.name LIKE ? OR c.email LIKE ? OR s.tracking_number LIKE ? OR s.id LIKE ?)
        ORDER BY s.created_at DESC
        LIMIT ?`,
      status,
      status,
      query,
      like,
      like,
      like,
      like,
      limit,
    )
  },
)

export const getShipment = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireUser()
    const result = await bundle(data.id)
    if (!result) throw new Error('Shipment not found.')
    const outbox = await all<{
      id: string
      event_key: string
      recipient: string
      recipient_type: string
      status: string
      sent_at: string | null
      error: string | null
    }>(
      `SELECT id, event_key, recipient, recipient_type, status, sent_at, error
         FROM notification_outbox WHERE shipment_id = ? ORDER BY created_at DESC`,
      data.id,
    )
    return { ...result, outbox, publicUrl: await publicTrackingUrl(data.id) }
  },
)

export const createRates = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      draftId: z.string().min(1).optional(),
      locationId: z.string().min(1),
      contactId: z.string().optional(),
      contact: addressSchema.optional(),
      package: z.object({
        presetId: z.string().optional(),
        lengthIn: z.number().positive().max(200),
        widthIn: z.number().positive().max(200),
        heightIn: z.number().positive().max(200),
        weightOz: z.number().positive().max(1800),
      }),
      signatureRequired: z.boolean().default(false),
      insured: z.boolean().default(false),
      declaredValueCents: z.number().int().min(0).max(10000000).optional(),
      contents: z.string().trim().max(200).optional(),
      notes: z.string().trim().max(1000).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    const location = await first<LocationRow>(
      `SELECT * FROM locations WHERE id = ?`,
      data.locationId,
    )
    if (!location) throw new Error('Ship-from location not found.')

    let contact: ContactRow | null = null
    let contactId = data.contactId

    if (data.contact) {
      const upserted = await upsertContactAddress(data.contact, user.id)
      contactId = upserted.id
      contact = await first<ContactRow>(
        `SELECT * FROM contacts WHERE id = ?`,
        upserted.id,
      )
    } else if (contactId) {
      contact = await first<ContactRow>(
        `SELECT * FROM contacts WHERE id = ?`,
        contactId,
      )
    }

    if (!contact) throw new Error('Choose or create a recipient first.')

    const validation = await (await import('~/lib/shippo')).validateAddress(
      addressFromRow(contact),
    )
    if (!validation.isValid) {
      return {
        blocked: true as const,
        validation,
        shipmentId: null,
        rates: [] as Array<RateQuote>,
        messages: [] as Array<string>,
        mock: isMockMode(),
      }
    }

    const settings = await getSettings()
    const carriers = await enabledCarriers()
    const quote = await createShipmentQuote({
      from: locationAddress(location),
      to: addressFromRow(contact),
      parcel: data.package,
      signatureRequired: data.signatureRequired,
      insured: data.insured,
      declaredValueCents: data.declaredValueCents ?? null,
      enabledCarriers: carriers,
    })

    if (!quote.rates.length) {
      throw new Error('No rates were returned for this shipment. Check the address and package details.')
    }

    const now = nowIso()
    const labelFormat = settings.default_label_format === 'pdf_4x6' ? 'pdf_4x6' : 'pdf_letter'
    const draftId = data.draftId
    const shipmentId = draftId ?? crypto.randomUUID()

    if (draftId) {
      const draft = await first<{
        status: string
        mode: string
        is_return: number
      }>(
        `SELECT status, mode, is_return FROM shipments WHERE id = ?`,
        draftId,
      )
      if (!draft) throw new Error('Draft not found.')
      if (
        draft.status !== 'draft' ||
        draft.mode !== 'label' ||
        draft.is_return === 1
      ) {
        throw new Error('This shipment is no longer an editable draft.')
      }
      await run(
        `UPDATE shipments SET from_location_id = ?, contact_id = ?, address_snapshot = ?,
            shippo_shipment_id = ?, signature_required = ?, insured = ?, declared_value_cents = ?,
            contents = ?, notes = ?, label_format = ?, updated_at = ?
          WHERE id = ?`,
        location.id,
        contact.id,
        JSON.stringify({
          from: locationAddress(location),
          to: addressFromRow(contact),
        }),
        quote.shippoShipmentId,
        data.signatureRequired ? 1 : 0,
        data.insured ? 1 : 0,
        data.declaredValueCents ?? null,
        data.contents ?? null,
        data.notes ?? null,
        labelFormat,
        now,
        draftId,
      )
      await run(`DELETE FROM shipment_packages WHERE shipment_id = ?`, draftId)
    } else {
      const tokenHash = await publicTokenHash(shipmentId)
      await run(
        `INSERT INTO shipments (id, public_token_hash, status, mode, created_by, from_location_id, contact_id,
          address_snapshot, shippo_shipment_id, signature_required, insured, declared_value_cents, contents, notes,
          label_format, created_at, updated_at)
       VALUES (?, ?, 'draft', 'label', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        shipmentId,
        tokenHash,
        user.id,
        location.id,
        contact.id,
        JSON.stringify({
          from: locationAddress(location),
          to: addressFromRow(contact),
        }),
        quote.shippoShipmentId,
        data.signatureRequired ? 1 : 0,
        data.insured ? 1 : 0,
        data.declaredValueCents ?? null,
        data.contents ?? null,
        data.notes ?? null,
        labelFormat,
        now,
        now,
      )
    }

    await run(
      `INSERT INTO shipment_packages (id, shipment_id, preset_id, length_in, width_in, height_in, weight_oz, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      shipmentId,
      data.package.presetId ?? null,
      data.package.lengthIn,
      data.package.widthIn,
      data.package.heightIn,
      data.package.weightOz,
      now,
    )

    const presetId = await savePackagePreset(data.package)
    await run(
      `UPDATE shipment_packages SET preset_id = ? WHERE shipment_id = ?`,
      presetId,
      shipmentId,
    )

    await audit(user.id, 'shipment.rated', 'shipment', shipmentId, {
      rates: quote.rates.length,
      mock: quote.mock,
      resumed: Boolean(draftId),
    })

    return {
      blocked: false as const,
      validation,
      shipmentId,
      rates: quote.rates,
      messages: quote.messages,
      mock: quote.mock,
    }
  },
)

async function purchaseShipment(
  shipmentId: string,
  rate: RateQuote,
  event: 'label_created' | 'return_created',
) {
  const result = await bundle(shipmentId)
  if (!result) throw new Error('Shipment not found.')
  const { shipment, contact, location, packages } = result
  if (shipment.status !== 'draft') throw new Error('This shipment was already purchased.')
  if (!contact || !location) throw new Error('Shipment is missing an address.')

  const format =
    shipment.label_format === 'pdf_4x6' ? 'pdf_4x6' : 'pdf_letter'
  const bought = await buyLabel(rate.id, format)
  const tracking =
    bought.trackingNumber || mockTrackingNumber(rate.carrier)

  let bytes: Uint8Array
  if (bought.labelUrl) {
    bytes = await fetchRemoteLabel(bought.labelUrl)
  } else {
    const pkg = packages[0]
    bytes = await makeLabelPdf(
      {
        trackingNumber: tracking,
        carrier: rate.carrier,
        service: rate.service,
        fromLines: [
          location.name,
          location.street1,
          `${location.city}, ${location.state} ${location.zip}`,
        ],
        toLines: [
          contact.name,
          contact.street1,
          `${contact.city}, ${contact.state} ${contact.zip}`,
        ],
        weightOz: pkg?.weight_oz ?? 16,
        test: bought.mock,
        returnLabel: shipment.is_return === 1,
      },
      format,
    )
  }

  const labelKey = `labels/${shipmentId}/${crypto.randomUUID()}.pdf`
  await env.LABELS.put(labelKey, bytes, {
    httpMetadata: { contentType: 'application/pdf' },
  })

  let invoiceKey: string | null = null
  if (bought.commercialInvoiceUrl) {
    try {
      const invoiceBytes = await fetchRemoteLabel(bought.commercialInvoiceUrl)
      invoiceKey = `commercial-invoices/${shipmentId}.pdf`
      await env.LABELS.put(invoiceKey, invoiceBytes, {
        httpMetadata: { contentType: 'application/pdf' },
      })
    } catch (error) {
      console.error('Could not store commercial invoice', error)
    }
  }

  const now = nowIso()
  const trackingUrl = trackingUrlFor(rate.carrier, tracking)
  await run(
    `UPDATE shipments SET
        status = 'purchased', carrier = ?, service = ?, amount_cents = ?, currency = ?,
        tracking_number = ?, tracking_url = ?, label_key = ?, commercial_invoice_key = ?,
        shippo_transaction_id = ?, shippo_rate_id = ?, rate_snapshot = ?,
        purchased_at = ?, updated_at = ?
      WHERE id = ?`,
    rate.carrier,
    rate.service,
    rate.amountCents,
    rate.currency,
    tracking,
    trackingUrl,
    labelKey,
    invoiceKey,
    bought.transactionId,
    rate.id,
    JSON.stringify(rate),
    now,
    now,
    shipmentId,
  )

  if (!bought.mock) {
    try {
      await registerTracking({
        carrier: rate.carrier,
        trackingNumber: tracking,
        shipmentId,
      })
    } catch (error) {
      console.error('Could not register tracking with Shippo', error)
    }
  }

  await notifyShipment(shipmentId, event)
  return { tracking, labelKey, publicUrl: await publicTrackingUrl(shipmentId) }
}

export const buyShipment = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      shipmentId: z.string().min(1),
      rate: rateSchema,
      format: formatSchema.optional(),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    if (data.format) {
      await run(
        `UPDATE shipments SET label_format = ?, updated_at = ?
          WHERE id = ? AND status = 'draft'`,
        data.format,
        nowIso(),
        data.shipmentId,
      )
    }
    const purchase = await purchaseShipment(
      data.shipmentId,
      data.rate as RateQuote,
      'label_created',
    )
    await audit(user.id, 'shipment.purchased', 'shipment', data.shipmentId, {
      carrier: data.rate.carrier,
      service: data.rate.service,
      amountCents: data.rate.amountCents,
      format: data.format ?? 'default',
    })
    return {
      ok: true,
      shipmentId: data.shipmentId,
      trackingNumber: purchase.tracking,
      publicUrl: purchase.publicUrl,
    }
  },
)

export const deleteDrafts = createServerFn({ method: 'POST' })
  .validator(z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const placeholders = data.ids.map(() => '?').join(',')
    const drafts = await all<{ id: string }>(
      `SELECT id FROM shipments
        WHERE id IN (${placeholders}) AND status = 'draft'`,
      ...data.ids,
    )
    if (!drafts.length) throw new Error('No drafts were selected.')
    for (const draft of drafts) {
      await run(`DELETE FROM shipments WHERE id = ? AND status = 'draft'`, draft.id)
      await audit(user.id, 'shipment.draft_deleted', 'shipment', draft.id)
    }
    return { deleted: drafts.length }
  },
)

export const createReturn = createServerFn({ method: 'POST' })
  .validator(z.object({ shipmentId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const source = await bundle(data.shipmentId)
    if (!source) throw new Error('Shipment not found.')
    if (!source.contact || !source.location) throw new Error('Shipment is missing an address.')
    if (source.shipment.status === 'draft') throw new Error('Buy the original label first.')

    const carriers = await enabledCarriers()
    const pkg = source.packages[0]
    const quote = await createShipmentQuote({
      from: addressFromRow(source.contact),
      to: locationAddress(source.location),
      parcel: {
        lengthIn: pkg?.length_in ?? 10,
        widthIn: pkg?.width_in ?? 8,
        heightIn: pkg?.height_in ?? 4,
        weightOz: pkg?.weight_oz ?? 16,
      },
      enabledCarriers: carriers,
      isReturn: true,
    })
    const cheapest = quote.rates[0]
    if (!cheapest) throw new Error('No return rates available.')

    const settings = await getSettings()
    const returnId = crypto.randomUUID()
    const now = nowIso()
    await run(
      `INSERT INTO shipments (id, public_token_hash, status, mode, parent_shipment_id, is_return, created_by,
          from_location_id, contact_id, address_snapshot, shippo_shipment_id, label_format, notes, created_at, updated_at)
       VALUES (?, ?, 'draft', 'label', ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      returnId,
      await publicTokenHash(returnId),
      source.shipment.id,
      user.id,
      source.location.id,
      source.contact.id,
      JSON.stringify({
        from: addressFromRow(source.contact),
        to: locationAddress(source.location),
      }),
      quote.shippoShipmentId,
      settings.default_label_format === 'pdf_4x6' ? 'pdf_4x6' : 'pdf_letter',
      `Return for ${source.shipment.id}`,
      now,
      now,
    )
    await run(
      `INSERT INTO shipment_packages (id, shipment_id, preset_id, length_in, width_in, height_in, weight_oz, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      returnId,
      pkg?.preset_id ?? null,
      pkg?.length_in ?? 10,
      pkg?.width_in ?? 8,
      pkg?.height_in ?? 4,
      pkg?.weight_oz ?? 16,
      now,
    )

    const purchase = await purchaseShipment(returnId, cheapest, 'return_created')
    await audit(user.id, 'shipment.return_created', 'shipment', returnId, {
      parent: source.shipment.id,
    })
    return {
      ok: true,
      id: returnId,
      trackingNumber: purchase.tracking,
      publicUrl: purchase.publicUrl,
    }
  },
)

export const voidShipment = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const admin = await requireAdmin()
    const shipment = await first<ShipmentRecord>(
      `SELECT * FROM shipments WHERE id = ?`,
      data.id,
    )
    if (!shipment) throw new Error('Shipment not found.')
    if (shipment.status === 'voided') throw new Error('This label is already voided.')
    if (shipment.status === 'delivered') throw new Error('Delivered shipments cannot be voided.')

    if (shipment.shippo_transaction_id) {
      await voidLabel(shipment.shippo_transaction_id)
    }
    await run(
      `UPDATE shipments SET status = 'voided', canceled_at = ?, status_detail = 'Label voided', updated_at = ? WHERE id = ?`,
      nowIso(),
      nowIso(),
      data.id,
    )
    await audit(admin.id, 'shipment.voided', 'shipment', data.id)
    return { ok: true }
  },
)

export const addExternalTracking = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      locationId: z.string().min(1),
      contactId: z.string().optional(),
      contact: addressSchema.optional(),
      carrier: z.enum(['USPS', 'UPS', 'FEDEX']),
      trackingNumber: z.string().trim().min(4).max(60),
      notes: z.string().trim().max(1000).optional(),
      contents: z.string().trim().max(200).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    const location = await first<LocationRow>(
      `SELECT * FROM locations WHERE id = ?`,
      data.locationId,
    )
    if (!location) throw new Error('Ship-from location not found.')

    let contact: ContactRow | null = null
    if (data.contact) {
      const upserted = await upsertContactAddress(data.contact, user.id)
      contact = await first<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, upserted.id)
    } else if (data.contactId) {
      contact = await first<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, data.contactId)
    }
    if (!contact) throw new Error('Choose or create a recipient first.')

    const id = crypto.randomUUID()
    const now = nowIso()
    await run(
      `INSERT INTO shipments (id, public_token_hash, status, mode, created_by, from_location_id, contact_id,
          address_snapshot, carrier, tracking_number, tracking_url, external_carrier, contents, notes, created_at, updated_at)
       VALUES (?, ?, 'purchased', 'external', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      await publicTokenHash(id),
      user.id,
      location.id,
      contact.id,
      JSON.stringify({ from: locationAddress(location), to: addressFromRow(contact) }),
      data.carrier,
      data.trackingNumber,
      trackingUrlFor(data.carrier, data.trackingNumber),
      data.carrier,
      data.contents ?? null,
      data.notes ?? null,
      now,
      now,
    )

    try {
      await registerTracking({
        carrier: data.carrier.toLowerCase(),
        trackingNumber: data.trackingNumber,
        shipmentId: id,
      })
    } catch (error) {
      console.error('Could not register external tracking', error)
    }

    await notifyShipment(id, 'label_created')
    await audit(user.id, 'shipment.external_added', 'shipment', id, {
      carrier: data.carrier,
    })
    return { ok: true, id, publicUrl: await publicTrackingUrl(id) }
  },
)

export const addNote = createServerFn({ method: 'POST' })
  .validator(
    z.object({ id: z.string().min(1), notes: z.string().trim().max(2000) }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    await run(
      `UPDATE shipments SET notes = ?, updated_at = ? WHERE id = ?`,
      data.notes,
      nowIso(),
      data.id,
    )
    await audit(user.id, 'shipment.note', 'shipment', data.id)
    return { ok: true }
  },
)

export const resendNotification = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().min(1),
      event: z.enum([
        'label_created',
        'in_transit',
        'out_for_delivery',
        'delivered',
        'exception',
        'returned',
        'return_created',
      ]),
      audience: z.enum(['both', 'recipient', 'shipper']).default('both'),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    await notifyShipment(data.id, data.event, {
      dedupeKey: `manual:${Date.now()}`,
      audience: data.audience,
    })
    await audit(user.id, 'shipment.notification_resent', 'shipment', data.id, {
      event: data.event,
      audience: data.audience,
    })
    return { ok: true }
  },
)

export const batchPrint = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      ids: z.array(z.string().min(1)).min(1).max(100),
      format: formatSchema.default('pdf_letter'),
    }),
  )
  .handler(async ({ data }) => {
    await requireUser()
    const files: Array<Uint8Array> = []
    for (const id of data.ids) {
      const shipment = await first<{ label_key: string | null }>(
        `SELECT label_key FROM shipments WHERE id = ?`,
        id,
      )
      if (!shipment?.label_key) continue
      const object = await env.LABELS.get(shipment.label_key)
      if (!object) continue
      files.push(new Uint8Array(await object.arrayBuffer()))
    }
    if (!files.length) throw new Error('None of the selected shipments have a printable label.')

    const merged = await mergePdfs(files)
    const key = `batches/${crypto.randomUUID()}.pdf`
    await env.LABELS.put(key, merged, {
      httpMetadata: { contentType: 'application/pdf' },
    })
    return { key, count: files.length, url: `/api/files/${key}` }
  },
)

function chicagoDayStart(date: string) {
  // Find the UTC instant whose America/Chicago wall clock is midnight on `date`.
  const target = Date.parse(`${date}T00:00:00Z`)
  let instant = target
  for (let i = 0; i < 3; i += 1) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(instant))
    const read = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value ?? 0)
    const wallClock = Date.UTC(
      read('year'),
      read('month') - 1,
      read('day'),
      read('hour') % 24,
      read('minute'),
      read('second'),
    )
    if (wallClock === target) break
    instant += target - wallClock
  }
  return instant
}

export const createManifest = createServerFn({ method: 'POST' })
  .validator(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const start = new Date(chicagoDayStart(data.date)).toISOString()
    const nextDate = new Date(
      Date.parse(`${data.date}T00:00:00Z`) + 86400000,
    )
      .toISOString()
      .slice(0, 10)
    const end = new Date(chicagoDayStart(nextDate)).toISOString()

    const rows = await all<{
      id: string
      tracking_number: string
      contact_name: string | null
      contact_city: string | null
      contact_state: string | null
    }>(
      `SELECT s.id, s.tracking_number, c.name AS contact_name, c.city AS contact_city, c.state AS contact_state
         FROM shipments s LEFT JOIN contacts c ON c.id = s.contact_id
        WHERE s.carrier = 'USPS' AND s.status IN ('purchased', 'in_transit')
          AND s.manifested_at IS NULL AND s.tracking_number IS NOT NULL
          AND s.purchased_at >= ? AND s.purchased_at < ?
        ORDER BY s.purchased_at ASC`,
      start,
      end,
    )
    if (!rows.length) throw new Error('No unmanifested USPS shipments for that date.')

    const scan = await createScanForm(rows.map((row) => row.id))
    let bytes: Uint8Array
    if (scan.scanFormUrl) {
      bytes = await fetchRemoteLabel(scan.scanFormUrl)
    } else {
      bytes = await makeScanFormPdf(
        rows.map((row) => ({
          trackingNumber: row.tracking_number,
          carrier: 'USPS',
          name: row.contact_name ?? '',
          city: row.contact_city ?? '',
          state: row.contact_state ?? '',
        })),
        data.date,
      )
    }

    const manifestId = crypto.randomUUID()
    const key = `manifests/${data.date}-${manifestId}.pdf`
    await env.LABELS.put(key, bytes, {
      httpMetadata: { contentType: 'application/pdf' },
    })
    await run(
      `INSERT INTO manifests (id, manifest_date, carrier, r2_key, shipment_count, created_by, created_at)
       VALUES (?, ?, 'USPS', ?, ?, ?, ?)`,
      manifestId,
      data.date,
      key,
      rows.length,
      user.id,
      nowIso(),
    )
    await run(
      `UPDATE shipments SET manifest_id = ?, manifested_at = ?, updated_at = ?
        WHERE id IN (${rows.map(() => '?').join(',')})`,
      manifestId,
      nowIso(),
      nowIso(),
      ...rows.map((row) => row.id),
    )
    await audit(user.id, 'manifest.created', 'manifest', manifestId, {
      count: rows.length,
      date: data.date,
    })
    return { id: manifestId, count: rows.length, url: `/api/files/${key}` }
  },
)

export const listManifests = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireUser()
    return all<{
      id: string
      manifest_date: string
      carrier: string
      r2_key: string | null
      shipment_count: number
      created_at: string
    }>(
      `SELECT id, manifest_date, carrier, r2_key, shipment_count, created_at
         FROM manifests ORDER BY manifest_date DESC LIMIT 50`,
    )
  },
)

export const getPublicShipment = createServerFn({ method: 'GET' })
  .validator(z.object({ token: z.string().min(1) }))
  .handler(async ({ data }) => {
    const settings = await getSettings()
    if (settings.public_tracking !== '1') return null
    const shipment = await first<ShipmentRecord>(
      `SELECT * FROM shipments WHERE public_token_hash = ?`,
      await sha256Hex(data.token),
    )
    if (!shipment) return null
    const contact = shipment.contact_id
      ? await first<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, shipment.contact_id)
      : null
    const events = await all<TrackingEventRow>(
      `SELECT * FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at ASC`,
      shipment.id,
    )
    const firstName = (contact?.name ?? '').split(/\s+/)[0] ?? ''
    return {
      id: shipment.id,
      status: shipment.status,
      statusDetail: shipment.status_detail,
      carrier: shipment.carrier,
      service: shipment.service,
      trackingNumber: shipment.tracking_number,
      trackingUrl: shipment.tracking_url,
      purchasedAt: shipment.purchased_at,
      deliveredAt: shipment.delivered_at,
      isReturn: shipment.is_return === 1,
      labelAvailable: shipment.is_return === 1 && Boolean(shipment.label_key),
      companyName: settings.company_name,
      recipientFirstName: firstName,
      destination: contact ? `${contact.city}, ${contact.state}` : '',
      events: events.map((event) => ({
        status: event.status,
        detail: event.status_detail ?? event.message,
        location: event.location,
        occurredAt: event.occurred_at,
      })),
      publicToken: data.token,
    }
  },
)

export const getDashboard = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireUser()
    const counts = await all<{ status: string; count: number }>(
      `SELECT status, COUNT(*) AS count FROM shipments GROUP BY status`,
    )
    const map = Object.fromEntries(counts.map((row) => [row.status, row.count]))
    const recent = await all<ShipmentListRow>(
      `SELECT s.id, s.status, s.mode, s.is_return, s.carrier, s.service, s.amount_cents, s.currency,
              s.tracking_number, s.created_at, s.purchased_at, s.delivered_at, s.parent_shipment_id,
              c.name AS contact_name, c.city AS contact_city, c.state AS contact_state,
              u.name AS creator_name,
              CASE WHEN s.label_key IS NOT NULL THEN 1 ELSE 0 END AS has_label,
              (SELECT COUNT(*) FROM shipment_packages p WHERE p.shipment_id = s.id) AS package_count
         FROM shipments s
         JOIN users u ON u.id = s.created_by
         LEFT JOIN contacts c ON c.id = s.contact_id
        ORDER BY s.created_at DESC LIMIT 8`,
    )
    const attention = await all<ShipmentListRow>(
      `SELECT s.id, s.status, s.mode, s.is_return, s.carrier, s.service, s.amount_cents, s.currency,
              s.tracking_number, s.created_at, s.purchased_at, s.delivered_at, s.parent_shipment_id,
              c.name AS contact_name, c.city AS contact_city, c.state AS contact_state,
              u.name AS creator_name,
              CASE WHEN s.label_key IS NOT NULL THEN 1 ELSE 0 END AS has_label,
              (SELECT COUNT(*) FROM shipment_packages p WHERE p.shipment_id = s.id) AS package_count
         FROM shipments s
         JOIN users u ON u.id = s.created_by
         LEFT JOIN contacts c ON c.id = s.contact_id
        WHERE s.status IN ('exception', 'draft')
           OR (s.status = 'purchased' AND s.purchased_at < ?)
        ORDER BY s.updated_at DESC LIMIT 6`,
      new Date(Date.now() - 3 * 86400000).toISOString(),
    )
    return {
      counts: {
        needsAttention: (map.exception ?? 0) + (map.draft ?? 0),
        inTransit: (map.in_transit ?? 0) + (map.out_for_delivery ?? 0),
        purchased: map.purchased ?? 0,
        delivered: map.delivered ?? 0,
        total: counts.reduce((sum, row) => sum + row.count, 0),
      },
      recent,
      attention,
      mock: isMockMode(),
    }
  },
)
