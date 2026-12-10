import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { getCurrentUser } from '~/lib/auth'

export const Route = createFileRoute('/api/files/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const user = await getCurrentUser()
        if (!user) return new Response('Unauthorized', { status: 401 })

        const key = params._splat ?? ''
        if (!key.startsWith('batches/') && !key.startsWith('manifests/')) {
          return new Response('Not found', { status: 404 })
        }

        const object = await env.LABELS.get(key)
        if (!object) return new Response('Not found', { status: 404 })

        const filename = key.split('/').pop() ?? 'document.pdf'
        return new Response(object.body, {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': `inline; filename="${filename}"`,
            'cache-control': 'private, max-age=0, must-revalidate',
            'x-content-type-options': 'nosniff',
          },
        })
      },
    },
  },
})
