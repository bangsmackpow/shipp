import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { all, audit, first, nowIso, run } from '~/lib/db'
import { requireUser } from '~/lib/auth'
import {
  addressHash,
  identityKey,
  normalizeAddress,
  type AddressFields,
} from '~/lib/address'
import { validateAddress } from '~/lib/shippo'

export type ContactRow = {
  id: string
  name: string
  company: string | null
  email: string | null
  phone: string | null
  street1: string
  street2: string | null
  city: string
  state: string
  zip: string
  country: string
  identity_key: string
  address_hash: string
  notes: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
}

const optionalText = z
  .string()
  .trim()
  .max(120)
  .optional()
  .nullable()
  .transform((value) => (value ? value : null))

export const addressSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(120),
  company: optionalText,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(160)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
  phone: optionalText,
  street1: z.string().trim().min(1, 'Street is required.').max(160),
  street2: optionalText,
  city: z.string().trim().min(1, 'City is required.').max(100),
  state: z
    .string()
    .trim()
    .length(2, 'Use a 2-letter state code.')
    .transform((value) => value.toUpperCase()),
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, 'Use a 5-digit ZIP or ZIP+4.'),
  country: z.string().trim().length(2).default('US').transform((value) => value.toUpperCase()),
  notes: optionalText,
})

export type ContactInput = z.infer<typeof addressSchema>

export const listContacts = createServerFn({ method: 'GET' })
  .validator(
    z
      .object({
        query: z.string().trim().max(100).optional().default(''),
        limit: z.number().int().min(1).max(100).optional().default(50),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    await requireUser()
    const query = data?.query ?? ''
    const limit = data?.limit ?? 50
    const like = `%${query}%`
    return all<ContactRow>(
      `SELECT * FROM contacts
        WHERE archived_at IS NULL
          AND (? = '' OR name LIKE ? OR email LIKE ? OR company LIKE ? OR city LIKE ? OR zip LIKE ?)
        ORDER BY updated_at DESC LIMIT ?`,
      query,
      like,
      like,
      like,
      like,
      like,
      limit,
    )
  },
)

export const getContact = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireUser()
    return first<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, data.id)
  },
)

export const saveContact = createServerFn({ method: 'POST' })
  .validator(addressSchema.extend({ id: z.string().optional() }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const { id, notes, ...rest } = data
    const address = normalizeAddress(rest as AddressFields)
    const key = await identityKey(address)
    const hash = await addressHash(address)
    const now = nowIso()

    if (id) {
      const conflict = await first<{ id: string }>(
        `SELECT id FROM contacts WHERE identity_key = ? AND id <> ?`,
        key,
        id,
      )
      if (conflict) {
        throw new Error('Another contact already uses this email or address. Merge them instead.')
      }
      await run(
        `UPDATE contacts SET name = ?, company = ?, email = ?, phone = ?, street1 = ?, street2 = ?,
            city = ?, state = ?, zip = ?, country = ?, notes = ?, identity_key = ?, address_hash = ?, updated_at = ?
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
        notes ?? null,
        key,
        hash,
        now,
        id,
      )
      await audit(user.id, 'contact.updated', 'contact', id)
      return { id, created: false }
    }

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
        notes ?? null,
        hash,
        now,
        existing.id,
      )
      await audit(user.id, 'contact.reused', 'contact', existing.id)
      return { id: existing.id, created: false }
    }

    const contactId = crypto.randomUUID()
    await run(
      `INSERT INTO contacts (id, name, company, email, phone, street1, street2, city, state, zip, country,
          identity_key, address_hash, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      contactId,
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
      notes ?? null,
      now,
      now,
    )
    await audit(user.id, 'contact.created', 'contact', contactId)
    return { id: contactId, created: true }
  },
)

export const archiveContact = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    await run(
      `UPDATE contacts SET archived_at = ?, updated_at = ? WHERE id = ?`,
      nowIso(),
      nowIso(),
      data.id,
    )
    await audit(user.id, 'contact.archived', 'contact', data.id)
    return { ok: true }
  },
)

export const mergeContacts = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      primaryId: z.string().min(1),
      duplicateId: z.string().min(1),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    if (data.primaryId === data.duplicateId) throw new Error('Choose two different contacts.')
    const primary = await first<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, data.primaryId)
    const duplicate = await first<ContactRow>(
      `SELECT * FROM contacts WHERE id = ?`,
      data.duplicateId,
    )
    if (!primary || !duplicate) throw new Error('Contact not found.')

    await run(
      `UPDATE shipments SET contact_id = ? WHERE contact_id = ?`,
      primary.id,
      duplicate.id,
    )
    await run(
      `UPDATE contacts SET archived_at = ?, updated_at = ? WHERE id = ?`,
      nowIso(),
      nowIso(),
      duplicate.id,
    )
    await run(
      `UPDATE contacts SET
          company = COALESCE(company, ?), email = COALESCE(email, ?), phone = COALESCE(phone, ?),
          notes = COALESCE(notes, ?), updated_at = ?
        WHERE id = ?`,
      duplicate.company,
      duplicate.email,
      duplicate.phone,
      duplicate.notes,
      nowIso(),
      primary.id,
    )
    await audit(user.id, 'contact.merged', 'contact', primary.id, {
      duplicateId: duplicate.id,
    })
    return { ok: true }
  },
)

export const checkAddress = createServerFn({ method: 'POST' })
  .validator(addressSchema.omit({ notes: true }))
  .handler(async ({ data }) => {
    await requireUser()
    return validateAddress(data as AddressFields)
  },
)

const importRowSchema = z.object({
  name: z.string().trim().min(1),
  company: z.string().trim().optional().default(''),
  email: z.string().trim().toLowerCase().optional().default(''),
  phone: z.string().trim().optional().default(''),
  street1: z.string().trim().min(1),
  street2: z.string().trim().optional().default(''),
  city: z.string().trim().min(1),
  state: z.string().trim().min(2).max(2),
  zip: z.string().trim().min(5).max(10),
  country: z.string().trim().optional().default('US'),
})

export const importContacts = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      rows: z.array(importRowSchema).min(1).max(2000),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    let created = 0
    let updated = 0
    const errors: Array<{ row: number; message: string }> = []
    const now = nowIso()

    for (const [index, row] of data.rows.entries()) {
      try {
        const address = normalizeAddress(row)
        const key = await identityKey(address)
        const hash = await addressHash(address)
        const existing = await first<{ id: string }>(
          `SELECT id FROM contacts WHERE identity_key = ?`,
          key,
        )
        if (existing) {
          await run(
            `UPDATE contacts SET name = ?, company = COALESCE(?, company), email = COALESCE(?, email),
                phone = COALESCE(?, phone), street1 = ?, street2 = ?, city = ?, state = ?, zip = ?, country = ?,
                address_hash = ?, updated_at = ?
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
            hash,
            now,
            existing.id,
          )
          updated += 1
        } else {
          await run(
            `INSERT INTO contacts (id, name, company, email, phone, street1, street2, city, state, zip, country,
                identity_key, address_hash, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            crypto.randomUUID(),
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
            now,
            now,
          )
          created += 1
        }
      } catch (error) {
        errors.push({
          row: index + 1,
          message: error instanceof Error ? error.message : 'Invalid row',
        })
      }
    }

    await audit(user.id, 'contact.imported', 'contact', null, {
      created,
      updated,
      errors: errors.length,
    })
    return { created, updated, errors }
  },
)
