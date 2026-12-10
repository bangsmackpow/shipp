import { sha256Hex } from './crypto'

export type AddressFields = {
  name: string
  company?: string | null
  email?: string | null
  phone?: string | null
  street1: string
  street2?: string | null
  city: string
  state: string
  zip: string
  country?: string | null
}

const clean = (value: string | null | undefined) =>
  (value ?? '').trim().replace(/\s+/g, ' ')

export function normalizeAddress(input: AddressFields) {
  const state = clean(input.state).toUpperCase()
  const country = (clean(input.country) || 'US').toUpperCase()
  return {
    name: clean(input.name),
    company: clean(input.company) || null,
    email: clean(input.email).toLowerCase() || null,
    phone: clean(input.phone) || null,
    street1: clean(input.street1),
    street2: clean(input.street2) || null,
    city: clean(input.city),
    state,
    zip: clean(input.zip).toUpperCase(),
    country,
  }
}

export async function addressHash(input: AddressFields) {
  const address = normalizeAddress(input)
  return sha256Hex(
    [
      address.street1,
      address.street2 ?? '',
      address.city,
      address.state,
      address.zip,
      address.country,
    ]
      .join('|')
      .toLowerCase(),
  )
}

/**
 * Identity is email when present, otherwise name + normalized address.
 * This is what keeps the contact book free of duplicates.
 */
export async function identityKey(input: AddressFields) {
  const address = normalizeAddress(input)
  if (address.email) return `email:${address.email}`
  const hash = await addressHash(address)
  return `name:${address.name.toLowerCase()}|addr:${hash}`
}

export function formatAddress(input: AddressFields) {
  return [
    input.name,
    input.company,
    input.street1,
    input.street2,
    `${input.city}, ${input.state} ${input.zip}`,
    input.country && input.country !== 'US' ? input.country : null,
  ]
    .filter(Boolean)
    .join('\n')
}

export function shortAddress(input: AddressFields) {
  return `${input.city}, ${input.state}`
}

export function shippoAddress(input: AddressFields) {
  const address = normalizeAddress(input)
  return {
    name: address.name,
    company: address.company ?? undefined,
    street1: address.street1,
    street2: address.street2 ?? undefined,
    city: address.city,
    state: address.state,
    zip: address.zip,
    country: address.country,
    phone: address.phone ?? undefined,
    email: address.email ?? undefined,
  }
}

export function addressFromRow(row: {
  name: string
  company?: string | null
  email?: string | null
  phone?: string | null
  street1: string
  street2?: string | null
  city: string
  state: string
  zip: string
  country?: string | null
}): AddressFields {
  return {
    name: row.name,
    company: row.company,
    email: row.email,
    phone: row.phone,
    street1: row.street1,
    street2: row.street2,
    city: row.city,
    state: row.state,
    zip: row.zip,
    country: row.country,
  }
}
