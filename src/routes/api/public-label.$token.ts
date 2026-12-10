import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { first } from '~/lib/db'
import { sha256Hex } from '~/lib/crypto'
import { getSettings } from '~/lib/settings'

export const Route = createFileRoute('/api/public-label/$token')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const settings = await getSettings()
        if (settings.public_tracking !== '1') {
          return new Response('Tracking is disabled', { status: 404 })
        }

        const shipment = await first<{
          label_key: string | null
          is_return: number
          tracking_number: string | null
        }>(
          `SELECT label_key, is_return, tracking_number FROM shipments WHERE public_token_hash = ?`,
          await sha256Hex(params.token),
        )

        if (!shipment?.label_key || shipment.is_return !== 1) {
          return new Response('Not found', { status: 404 })
        }

        const object = await env.LABELS.get(shipment.label_key)
        if (!object) return new Response('Not found', { status: 404 })

        return new Response(object.body, {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': `inline; filename="return-${shipment.tracking_number ?? 'label'}.pdf"`,
            'cache-control': 'private, max-age=0, must-revalidate',
            'x-content-type-options': 'nosniff',
          },
        })
      },
    },
  },
})
