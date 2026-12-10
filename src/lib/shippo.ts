import { env } from 'cloudflare:workers'
import type { AddressFields } from './address'
import { shippoAddress } from './address'

const BASE = 'https://api.goshippo.com'

export type ParcelInput = {
  lengthIn: number
  widthIn: number
  heightIn: number
  weightOz: number
}

export type RateQuote = {
  id: string
  carrier: string
  service: string
  amountCents: number
  currency: string
  estimatedDays: number | null
  durationTerms: string | null
}

export type ShipmentQuote = {
  shippoShipmentId: string
  rates: Array<RateQuote>
  messages: Array<string>
  mock: boolean
}

export type BoughtLabel = {
  transactionId: string
  trackingNumber: string
  labelUrl: string | null
  commercialInvoiceUrl: string | null
  labelFormat: string
  mock: boolean
}

export class ShippoError extends Error {
  status: number
  details: unknown
  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ShippoError'
    this.status = status
    this.details = details
  }
}

export function isMockMode() {
  return !env.SHIPPO_TOKEN
}

export function mockTrackingNumber(carrier: string) {
  const prefix =
    carrier.toUpperCase() === 'UPS'
      ? '1Z'
      : carrier.toUpperCase() === 'FEDEX'
        ? 'FX'
        : '94'
  const digits = Array.from({ length: 18 }, () =>
    Math.floor(Math.random() * 10),
  ).join('')
  return `${prefix}${digits}`
}

async function shippoFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = env.SHIPPO_TOKEN
  if (!token) throw new ShippoError('Shippo is not configured.', 0)
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `ShippoToken ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
  const text = await response.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!response.ok) {
    const detail =
      typeof data === 'object' && data && 'detail' in data
        ? String((data as { detail: unknown }).detail)
        : `Shippo request failed (${response.status})`
    throw new ShippoError(detail, response.status, data)
  }
  return data as T
}

function mockRates(parcel: ParcelInput, enabled: Array<string>): Array<RateQuote> {
  const weight = Math.max(parcel.weightOz, 1)
  const catalog: Array<[string, string, number, number, number]> = [
    ['USPS', 'Ground Advantage', 650, 0.38, 4],
    ['USPS', 'Priority Mail', 890, 0.46, 2],
    ['UPS', 'Ground', 1120, 0.31, 4],
    ['UPS', '2nd Day Air', 1880, 0.52, 2],
    ['FedEx', 'Ground', 1210, 0.29, 4],
    ['FedEx', 'Express Saver', 1940, 0.5, 3],
  ]
  return catalog
    .filter(([carrier]) => enabled.includes(carrier.toUpperCase()))
    .map(([carrier, service, base, perOz, days], index) => ({
      id: `mock_rate_${carrier.toLowerCase()}_${index}`,
      carrier,
      service,
      amountCents: Math.round(base + perOz * weight),
      currency: 'USD',
      estimatedDays: days,
      durationTerms: `${days} business day${days === 1 ? '' : 's'}`,
    }))
    .sort((a, b) => a.amountCents - b.amountCents)
}

export async function createShipmentQuote(input: {
  from: AddressFields
  to: AddressFields
  parcel: ParcelInput
  signatureRequired?: boolean
  insured?: boolean
  declaredValueCents?: number | null
  isReturn?: boolean
  enabledCarriers: Array<string>
}): Promise<ShipmentQuote> {
  if (isMockMode()) {
    return {
      shippoShipmentId: `mock_shp_${crypto.randomUUID().slice(0, 8)}`,
      rates: mockRates(input.parcel, input.enabledCarriers),
      messages: [],
      mock: true,
    }
  }

  const extra: Record<string, unknown> = {}
  if (input.signatureRequired) extra.signature_confirmation = 'STANDARD'
  if (input.insured && input.declaredValueCents) {
    extra.insurance = {
      amount: (input.declaredValueCents / 100).toFixed(2),
      currency: 'USD',
      content: 'Merchandise',
    }
  }

  const body = {
    address_from: shippoAddress(input.from),
    address_to: shippoAddress(input.to),
    parcels: [
      {
        length: input.parcel.lengthIn,
        width: input.parcel.widthIn,
        height: input.parcel.heightIn,
        distance_unit: 'in',
        weight: input.parcel.weightOz,
        mass_unit: 'oz',
      },
    ],
    async: false,
    ...(Object.keys(extra).length ? { extra } : {}),
    ...(input.isReturn ? { is_return: true } : {}),
  }

  const data = await shippoFetch<{
    object_id: string
    rates?: Array<{
      object_id: string
      amount: string
      currency: string
      provider: string
      servicelevel?:
        | string
        | {
            name?: string
            token?: string
          }
        | null
      servicelevel_name?: string
      estimated_days: number | null
      duration_terms: string | null
    }>
    messages?: Array<{ text?: string }>
  }>('/shipments', { method: 'POST', body: JSON.stringify(body) })

  const rates = (data.rates ?? [])
    .map((rate) => {
      const service =
        rate.servicelevel_name ??
        (typeof rate.servicelevel === 'string'
          ? rate.servicelevel
          : rate.servicelevel?.name ?? rate.servicelevel?.token) ??
        'Shipping'
      return {
        id: rate.object_id,
        carrier: rate.provider,
        service,
        amountCents: Math.round(Number(rate.amount) * 100),
        currency: rate.currency,
        estimatedDays: rate.estimated_days ?? null,
        durationTerms: rate.duration_terms ?? null,
      }
    })
    .filter((rate) =>
      input.enabledCarriers.includes(rate.carrier.toUpperCase()),
    )
    .sort((a, b) => a.amountCents - b.amountCents)

  return {
    shippoShipmentId: data.object_id,
    rates,
    messages: (data.messages ?? [])
      .map((message) => message.text ?? '')
      .filter(Boolean),
    mock: false,
  }
}

export async function buyLabel(
  rateId: string,
  format: 'pdf_letter' | 'pdf_4x6',
): Promise<BoughtLabel> {
  if (isMockMode()) {
    const transactionId = `mock_txn_${crypto.randomUUID().slice(0, 8)}`
    return {
      transactionId,
      trackingNumber: mockTrackingNumber('USPS'),
      labelUrl: null,
      commercialInvoiceUrl: null,
      labelFormat: format,
      mock: true,
    }
  }

  const data = await shippoFetch<{
    object_id: string
    status: string
    tracking_number?: string
    label_url?: string
    commercial_invoice_url?: string
    messages?: Array<{ text?: string }>
  }>('/transactions', {
    method: 'POST',
    body: JSON.stringify({
      rate: rateId,
      label_file_type: format === 'pdf_4x6' ? 'PDF_4x6' : 'PDF',
      async: false,
    }),
  })

  if (data.status !== 'SUCCESS' || !data.tracking_number) {
    const message =
      data.messages?.map((item) => item.text).filter(Boolean).join(' ') ||
      'Shippo could not buy this label.'
    throw new ShippoError(message, 422, data)
  }

  return {
    transactionId: data.object_id,
    trackingNumber: data.tracking_number,
    labelUrl: data.label_url ?? null,
    commercialInvoiceUrl: data.commercial_invoice_url ?? null,
    labelFormat: format,
    mock: false,
  }
}

export async function voidLabel(transactionId: string) {
  if (isMockMode() || transactionId.startsWith('mock_')) {
    return { status: 'SUCCESS', mock: true }
  }
  return shippoFetch<{ status: string }>('/refunds', {
    method: 'POST',
    body: JSON.stringify({ transaction: transactionId, async: false }),
  })
}

export async function registerTracking(input: {
  carrier: string
  trackingNumber: string
  shipmentId: string
}) {
  if (isMockMode()) return { mock: true }
  return shippoFetch('/tracks', {
    method: 'POST',
    body: JSON.stringify({
      carrier: input.carrier.toLowerCase(),
      tracking_number: input.trackingNumber,
      metadata: input.shipmentId,
    }),
  })
}

export async function getTrack(carrier: string, trackingNumber: string) {
  if (isMockMode()) return null
  return shippoFetch<{
    tracking_status?: {
      status?: string
      status_details?: string
      status_date?: string
      location?: { city?: string; state?: string; zip?: string }
    }
  }>(`/tracks/${carrier.toLowerCase()}/${encodeURIComponent(trackingNumber)}`)
}

export async function createScanForm(shipmentIds: Array<string>) {
  if (isMockMode()) return { scanFormUrl: null, mock: true }
  const data = await shippoFetch<{
    scan_form_url?: string
    url?: string
    status?: string
  }>('/scan_forms', {
    method: 'POST',
    body: JSON.stringify({ shipments: shipmentIds, async: false }),
  })
  return {
    scanFormUrl: data.scan_form_url ?? data.url ?? null,
    mock: false,
  }
}

export type AddressValidation = {
  isValid: boolean
  messages: Array<string>
  address: AddressFields | null
  mock: boolean
}

export async function validateAddress(
  address: AddressFields,
): Promise<AddressValidation> {
  if (isMockMode()) {
    const problems: Array<string> = []
    if (!address.street1.trim()) problems.push('Street address is required.')
    if (!address.city.trim()) problems.push('City is required.')
    if (!/^[A-Za-z]{2}$/.test(address.state.trim()))
      problems.push('State must be a 2-letter code.')
    if (!/^\d{5}(-\d{4})?$/.test(address.zip.trim()))
      problems.push('ZIP code should be 5 digits or ZIP+4.')
    return {
      isValid: problems.length === 0,
      messages: problems,
      address: null,
      mock: true,
    }
  }

  const data = await shippoFetch<{
    name?: string
    company?: string
    street1?: string
    street2?: string
    city?: string
    state?: string
    zip?: string
    country?: string
    validation_results?: {
      is_valid?: boolean
      messages?: Array<{ text?: string }>
    }
  }>('/addresses', {
    method: 'POST',
    body: JSON.stringify({ ...shippoAddress(address), validate: true }),
  })

  return {
    isValid: data.validation_results?.is_valid ?? true,
    messages: (data.validation_results?.messages ?? [])
      .map((message) => message.text ?? '')
      .filter(Boolean),
    address: {
      name: data.name ?? address.name,
      company: data.company ?? address.company,
      street1: data.street1 ?? address.street1,
      street2: data.street2 ?? address.street2,
      city: data.city ?? address.city,
      state: data.state ?? address.state,
      zip: data.zip ?? address.zip,
      country: data.country ?? address.country ?? 'US',
      email: address.email,
      phone: address.phone,
    },
    mock: false,
  }
}

export async function fetchRemoteLabel(url: string) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new ShippoError('Could not download the label PDF from Shippo.', response.status)
  }
  return new Uint8Array(await response.arrayBuffer())
}
