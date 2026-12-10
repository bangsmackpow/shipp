import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { all, audit, run } from '~/lib/db'
import { requireUser } from '~/lib/auth'

export type PresetRow = {
  id: string
  name: string
  length_in: number
  width_in: number
  height_in: number
  weight_oz: number
  last_used_at: string
  use_count: number
}

export const listPresets = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireUser()
    return all<PresetRow>(
      `SELECT * FROM package_presets ORDER BY last_used_at DESC LIMIT 30`,
    )
  },
)

export const deletePreset = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    await run(`UPDATE shipment_packages SET preset_id = NULL WHERE preset_id = ?`, data.id)
    await run(`DELETE FROM package_presets WHERE id = ?`, data.id)
    await audit(user.id, 'package.deleted', 'package_preset', data.id)
    return { ok: true }
  },
)
