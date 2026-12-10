import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { first } from '~/lib/db'
import { getCurrentUser } from '~/lib/auth'

export const Route = createFileRoute('/api/labels/$id')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const user = await getCurrentUser()
        if (!user) return new Response('Unauthorized', { status: 401 })

        const shipment = await first<{
          label_key: string | null
          tracking_number: string | null
        }>(
          `SELECT label_key, tracking_number FROM shipments WHERE id = ?`,
          params.id,
        )
        if (!shipment?.label_key) {
          return new Response('Label not found', { status: 404 })
        }

        const object = await env.LABELS.get(shipment.label_key)
        if (!object) return new Response('Label file missing', { status: 404 })

        return new Response(object.body, {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': `inline; filename="label-${shipment.tracking_number ?? params.id}.pdf"`,
            'cache-control': 'private, max-age=0, must-revalidate',
            'x-content-type-options': 'nosniff',
          },
        })
      },
    },
  },
})
