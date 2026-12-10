import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { env } from 'cloudflare:workers'
import { audit } from '~/lib/db'
import { requireAdmin, requireUser } from '~/lib/auth'
import { getSettings, saveSettings, type SettingsMap } from '~/lib/settings'
import { isMockMode } from '~/lib/shippo'

export const readSettings = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireUser()
    const settings = await getSettings()
    return {
      settings,
      integration: {
        shippoMock: isMockMode(),
        mailMode: env.MAIL_MODE,
        appUrl: env.APP_URL,
        timezone: env.TIMEZONE,
      },
    }
  },
)

export const updateSettings = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      company_name: z.string().trim().min(1).max(80),
      default_label_format: z.enum(['pdf_letter', 'pdf_4x6']),
      default_signature: z.enum(['0', '1']),
      default_insurance: z.enum(['0', '1']),
      carriers: z.string().trim().min(1).max(60),
      public_tracking: z.enum(['0', '1']),
      tracking_notifications: z.enum(['0', '1']),
      support_email: z.string().trim().max(160),
    }),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin()
    const values: SettingsMap = {
      company_name: data.company_name,
      default_label_format: data.default_label_format,
      default_signature: data.default_signature,
      default_insurance: data.default_insurance,
      carriers: data.carriers
        .split(',')
        .map((carrier) => carrier.trim().toUpperCase())
        .filter(Boolean)
        .join(','),
      public_tracking: data.public_tracking,
      tracking_notifications: data.tracking_notifications,
      support_email: data.support_email,
    }
    await saveSettings(values)
    await audit(admin.id, 'settings.updated', 'settings', null, values)
    return { ok: true }
  },
)
