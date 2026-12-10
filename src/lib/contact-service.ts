import { first, nowIso, run } from './db'
import {
  addressHash,
  identityKey,
  normalizeAddress,
  type AddressFields,
} from './address'

export async function upsertContactAddress(
  input: AddressFields & { notes?: string | null },
  actorId: string,
) {
  const address = normalizeAddress(input)
  const key = await identityKey(address)
  const hash = await addressHash(address)
  const now = nowIso()

  const existing = await first<{ id: string }>(
    `SELECT id FROM contacts WHERE identity_key = ?`,
    key,
  )

  if (existing) {
    await run(
      `UPDATE contacts SET name = ?, company = COALESCE(?, company), email = COALESCE(?, email),
          phone = COALESCE(?, phone), street1 = ?, street2 = ?, city = ?, state = ?, zip = ?, country = ?,
          notes = COALESCE(?, notes), address_hash = ?, updated_at = ?
        WHERE id = ?`,
      address.name,
      address.company,
      address.email,
      address.phone,
      address.street1,
      address.street2,
      address.city,
      address.state,
      address.zip,
      address.country,
      input.notes ?? null,
      hash,
      now,
      existing.id,
    )
    return { id: existing.id, created: false, actorId }
  }

  const id = crypto.randomUUID()
  await run(
    `INSERT INTO contacts (id, name, company, email, phone, street1, street2, city, state, zip, country,
        identity_key, address_hash, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    address.name,
    address.company,
    address.email,
    address.phone,
    address.street1,
    address.street2,
    address.city,
    address.state,
    address.zip,
    address.country,
    key,
    hash,
    input.notes ?? null,
    now,
    now,
  )
  return { id, created: true, actorId }
}

export async function savePackagePreset(input: {
  lengthIn: number
  widthIn: number
  heightIn: number
  weightOz: number
}) {
  const existing = await first<{ id: string }>(
    `SELECT id FROM package_presets
      WHERE length_in = ? AND width_in = ? AND height_in = ? AND weight_oz = ?`,
    input.lengthIn,
    input.widthIn,
    input.heightIn,
    input.weightOz,
  )
  if (existing) {
    await run(
      `UPDATE package_presets SET use_count = use_count + 1, last_used_at = ? WHERE id = ?`,
      nowIso(),
      existing.id,
    )
    return existing.id
  }
  const id = crypto.randomUUID()
  const name = `${input.lengthIn}×${input.widthIn}×${input.heightIn} in`
  await run(
    `INSERT INTO package_presets (id, name, length_in, width_in, height_in, weight_oz, last_used_at, use_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    id,
    name,
    input.lengthIn,
    input.widthIn,
    input.heightIn,
    input.weightOz,
    nowIso(),
    nowIso(),
  )
  return id
}
