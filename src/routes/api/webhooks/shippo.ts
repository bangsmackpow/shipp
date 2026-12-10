import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { handleShippoWebhook } from '~/lib/tracking'

export const Route = createFileRoute('/api/webhooks/shippo')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url)
        const secret = env.WEBHOOK_SECRET
        if (!secret || url.searchParams.get('key') !== secret) {
          return new Response('Unauthorized', { status: 401 })
        }

        const rawBody = await request.text()
        let payload: unknown
        try {
          payload = JSON.parse(rawBody)
        } catch {
          return new Response('Invalid JSON', { status: 400 })
        }

        try {
          const result = await handleShippoWebhook(
            payload as Parameters<typeof handleShippoWebhook>[0],
            rawBody,
          )
          return Response.json({ ok: true, ...result })
        } catch (error) {
          console.error('Shippo webhook failed', error)
          // Return 200 so Shippo does not hammer us; the row is stored with an error.
          return Response.json({ ok: false }, { status: 200 })
        }
      },
      GET: async () => Response.json({ ok: true, endpoint: 'shippo-webhook' }),
    },
  },
})
