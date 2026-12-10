import { bindings, defineConfig, triggers } from 'cf/config'
import * as entrypoint from './src/server.ts' with { type: 'cf-worker' }

const productionUrl = 'https://shipp.curtislamasters.workers.dev'

export default defineConfig((ctx) => ({
  worker: {
    name: 'shipp',
    compatibilityDate: '2026-12-10',
    compatibilityFlags: ['nodejs_compat'],
    observability: { enabled: true },
    entrypoint,
    env: {
      APP_NAME: bindings.text('Shipp'),
      APP_URL: bindings.text(
        process.env.SHIPP_APP_URL ??
          (ctx.mode === 'production' ? productionUrl : 'http://localhost:3000'),
      ),
      EMAIL_FROM: bindings.text(
        process.env.SHIPP_EMAIL_FROM ??
          'Shipp <shipp@shipping.builtnetworks.com>',
      ),
      MAIL_MODE: bindings.text(
        process.env.SHIPP_MAIL_MODE ??
          (ctx.mode === 'production' ? 'send' : 'log'),
      ),
      TIMEZONE: bindings.text('America/Chicago'),

      DB: bindings.d1({
        id:
          process.env.SHIPP_D1_ID ??
          '76725ba9-f7de-45c1-8a02-f723a2767313',
        name: 'shipp-db',
      }),
      LABELS: bindings.r2({ name: 'shipp-labels' }),
      CACHE: bindings.kv({ id: 'f905588e596a4fb1a014d43f96ef6742' }),
      EMAIL_QUEUE: bindings.queue({ name: 'shipp-emails' }),
      EMAIL: bindings.sendEmail({}),

      SHIPPO_TOKEN: bindings.secret(),
      SESSION_PEPPER: bindings.secret(),
      WEBHOOK_SECRET: bindings.secret(),
    },
    triggers: [
      triggers.queue({
        name: 'shipp-emails',
        maxBatchSize: 10,
        maxBatchTimeout: 5,
        maxRetries: 5,
      }),
      triggers.scheduled({ schedule: '*/15 * * * *' }),
      triggers.scheduled({ schedule: '0 4 * * *' }),
    ],
  },
}))
