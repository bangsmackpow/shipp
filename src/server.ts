import handler from '@tanstack/react-start/server-entry'
import { flushOutbox, processEmailQueue } from './lib/email/outbox'
import { purgeOldLabels } from './lib/retention'
import { reconcileTracking } from './lib/tracking'

export default {
  fetch(request: Request) {
    return handler.fetch(request)
  },

  async queue(batch: MessageBatch) {
    await processEmailQueue(batch as unknown as MessageBatch<{ outboxId: string }>)
  },

  async scheduled(event: ScheduledController, _env: Env, ctx: ExecutionContext) {
    if (event.cron === '0 4 * * *') {
      ctx.waitUntil(purgeOldLabels())
      return
    }
    ctx.waitUntil(reconcileTracking())
    ctx.waitUntil(flushOutbox())
  },
} satisfies ExportedHandler<Env>
