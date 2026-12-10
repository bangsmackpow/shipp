# Shipp

A focused shipping desk for a single company. Shipp quotes every carrier through
Shippo, lets a person confirm the best rate, buys the label, then keeps the shipper
and recipient informed by email.

Built with TanStack Start on Cloudflare Workers, D1, R2, KV, Queues, Cron, and
Cloudflare Email Sending.

## What it does

- **Ship** — pick a saved recipient, a ship-from location, and a package preset.
  Rates from every enabled carrier come back together; the cheapest is selected
  and nothing is bought until a person confirms.
- **Contacts** — saved recipients with search/autocomplete, duplicate detection,
  address validation, and contacts-only CSV import.
- **Locations and packages** — ship-from addresses and package presets are saved
  automatically as they are used.
- **Tracking** — Shippo webhooks and a polling reconciler keep shipment status
  current (`purchased`, `in_transit`, `out_for_delivery`, `delivered`,
  `exception`, `returned`, `voided`).
- **Notifications** — label created, in transit, out for delivery, delivered,
  exception, and returned emails to both shipper and recipient. Sends are
  deduplicated and retried through a queue plus a cron flush.
- **Printing** — 8.5×11 batch PDFs for many labels, or a 4×6 thermal label chosen
  at purchase. USPS scan forms (manifests) are generated on demand.
- **Public tracking** — a shareable `/t/:token` page shows only the recipient's
  first name and destination city/state. Return labels are downloadable from it.
- **Admin** — invite-only users, admin/operator roles, label voiding, settings,
  and an audit log.

All timestamps are displayed in `America/Chicago`.

## Local development

Requirements: Node 22+ and npm.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

Open the URL printed by `cf dev` (usually `http://localhost:3000`). On a fresh
database, `/setup` creates the first admin. Later users join through invites.

`SHIPPO_TOKEN` is empty by default, so the app runs in **mock mode**: deterministic
demo rates, locally generated PDF labels, and no calls to Shippo. Add a real token
to `.dev.vars` to use live rates.

`MAIL_MODE=log` prints emails to the console instead of sending them.

### Local database

Local data lives in `.cloudflare/state` next to `cloudflare.config.ts`. The D1
binding points at the production database ID, but `cf dev` simulates that database
locally, so local development never reads or writes the remote data.

Useful commands:

```sh
npm run db:migrate:local   # apply migrations to the local D1 database
npm run typecheck          # generate binding types, then run tsc
npm run build              # production build into .cloudflare/output
```

## Deploying

### Continuous deployment

This repository is connected to Cloudflare Workers Builds. Pushing to `main`
builds and deploys the Worker automatically.

Because the project uses the Cloudflare Vite plugin v2, the build settings must
use the `cf` CLI, not Wrangler:

- Build command: `npm run build`
- Deploy command: `npx cf deploy --prebuilt --mode production`

(`npx wrangler deploy` cannot deploy a Vite plugin v2 Build Output.)

Worker secrets are managed in Cloudflare and are preserved across builds. The
manual steps below are only needed for a fresh environment or an emergency
deploy.

1. Sign in. The existing deployment uses the `shipp-db` database already referenced
   in `cloudflare.config.ts`. For a different database, create one and set its ID:

   ```sh
   npx cf auth login
   npx cf d1 create --name shipp-db
   export SHIPP_D1_ID=<database-id>
   export SHIPP_APP_URL=https://shipp.example.com
   export SHIPP_EMAIL_FROM="Shipp <ship@example.com>"
   ```

2. Apply migrations to the remote database:

   ```sh
   npm run db:migrate
   ```

3. For a fresh deployment, create a production secrets file (never commit it):

   ```sh
   SHIPPO_TOKEN=shippo_live_...
   SESSION_PEPPER=<long random string>
   WEBHOOK_SECRET=<long random string>
   ```

   Deploy with it:

   ```sh
   npx cf deploy --secrets-file .prod.vars
   ```

   Secrets already set on the Worker are preserved by `cf deploy`. Never leave a
   secret blank in `.prod.vars`; omit the line instead so an existing value is not
   overwritten with an empty string.

   R2, KV, and the `shipp-emails` queue are provisioned automatically by the
   bindings in `cloudflare.config.ts`.

4. Production builds use `MAIL_MODE=send`; local development uses `log`. Override
   either with `SHIPP_MAIL_MODE=log|send`. Email Sending requires
   `shipping.builtnetworks.com` (or the domain in `EMAIL_FROM`) to be onboarded
   and its DNS records to be healthy.

5. Point the Shippo webhook at:

   ```text
   https://<your-domain>/api/webhooks/shippo?key=<WEBHOOK_SECRET>
   ```

   Enable the `track_updated` event. The 15-minute cron also reconciles tracking
   for active shipments, so webhooks are helpful but not required.

### Custom domain

Attach the domain in the Cloudflare dashboard (Workers → your Worker → Settings →
Domains & Routes), then update `APP_URL` through `SHIPP_APP_URL` so emailed
tracking links use the public hostname.

## Configuration

| Name | Where | Purpose |
| --- | --- | --- |
| `SHIPP_D1_ID` | environment | D1 database ID used by `cloudflare.config.ts` |
| `SHIPP_APP_URL` | environment | Public app URL used in emails and tracking links |
| `SHIPP_EMAIL_FROM` | environment | From address for Cloudflare Email Sending |
| `SHIPP_MAIL_MODE` | environment | `log` or `send` |
| `SHIPPO_TOKEN` | secret | Shippo API token; empty enables mock mode |
| `SESSION_PEPPER` | secret | Hashes sessions and public tracking tokens |
| `WEBHOOK_SECRET` | secret | Required `?key=` value on the Shippo webhook |

Operational settings (company name, default label format, enabled carriers,
public tracking, notification toggle, support email) live in the admin Settings
page.

## Project layout

```text
cloudflare.config.ts        Worker, bindings, queue, and cron triggers
src/server.ts               Worker entry (fetch, queue, scheduled)
src/api/                    Server functions grouped by domain
src/lib/                    Shippo, auth, tracking, email, PDF, retention
src/routes/                 TanStack Start routes, including public tracking
src/db/migrations/          D1 schema
```

## Operational notes

- Labels and manifests are kept in R2 for two years; a daily cron removes older
  objects.
- Labels can only be voided by an admin, and never after delivery.
- Shipments store immutable address and rate snapshots at purchase time. Contacts
  and locations can change later without rewriting history.
- Public tracking and return-label links are deterministic HMAC tokens derived
  from `SESSION_PEPPER`. Rotating that secret invalidates existing public links.
