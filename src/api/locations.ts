import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { all, audit, first, nowIso, run } from '~/lib/db'
import { requireAdmin, requireUser } from '~/lib/auth'
import { addressSchema } from './contacts'
import type { AddressFields } from '~/lib/address'

export type LocationRow = {
  id: string
  name: string
  company: string | null
  contact_name: string | null
  email: string | null
  phone: string | null
  street1: string
  street2: string | null
  city: string
  state: string
  zip: string
  country: string
  is_default: number
  validated_at: string | null
  created_at: string
  updated_at: string
}

export const listLocations = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireUser()
    return all<LocationRow>(
      `SELECT * FROM locations ORDER BY is_default DESC, name ASC`,
    )
  },
)

export const saveLocation = createServerFn({ method: 'POST' })
  .validator(addressSchema.extend({ id: z.string().optional(), isDefault: z.boolean().optional() }))
  .handler(async ({ data }) => {
    const admin = await requireAdmin()
    const { id, notes: _notes, isDefault, ...rest } = data
    const address = rest as AddressFields
    const now = nowIso()

    if (isDefault) {
      await run(`UPDATE locations SET is_default = 0`)
    }

    if (id) {
      await run(
        `UPDATE locations SET name = ?, company = ?, contact_name = ?, email = ?, phone = ?,
            street1 = ?, street2 = ?, city = ?, state = ?, zip = ?, country = ?, is_default = COALESCE(?, is_default), updated_at = ?
          WHERE id = ?`,
        address.name,
        address.company ?? null,
        address.name,
        address.email ?? null,
        address.phone ?? null,
        address.street1,
        address.street2 ?? null,
        address.city,
        address.state,
        address.zip,
        address.country ?? 'US',
        isDefault ? 1 : null,
        now,
        id,
      )
      await audit(admin.id, 'location.updated', 'location', id)
      return { id }
    }

    const locationId = crypto.randomUUID()
    await run(
      `INSERT INTO locations (id, name, company, contact_name, email, phone, street1, street2, city, state, zip, country,
          is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      locationId,
      address.name,
      address.company ?? null,
      address.name,
      address.email ?? null,
      address.phone ?? null,
      address.street1,
      address.street2 ?? null,
      address.city,
      address.state,
      address.zip,
      address.country ?? 'US',
      isDefault ? 1 : 0,
      now,
      now,
    )
    await audit(admin.id, 'location.created', 'location', locationId)
    return { id: locationId }
  },
)

export const deleteLocation = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const admin = await requireAdmin()
    const used = await first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM shipments WHERE from_location_id = ?`,
      data.id,
    )
    if ((used?.count ?? 0) > 0) {
      throw new Error('This location is used by existing shipments and cannot be deleted.')
    }
    await run(`DELETE FROM locations WHERE id = ?`, data.id)
    await audit(admin.id, 'location.deleted', 'location', data.id)
    return { ok: true }
  },
)
