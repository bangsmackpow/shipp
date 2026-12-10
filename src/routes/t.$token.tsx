import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft, Download, Package } from 'lucide-react'
import { getPublicShipment } from '~/api/shipments'
import { StatusBadge, TrackingTimeline } from '~/components/shipment-bits'
import { Card } from '~/components/ui'
import { formatDate } from '~/lib/utils'

export const Route = createFileRoute('/t/$token')({
  loader: ({ params }) => getPublicShipment({ data: { token: params.token } }),
  head: () => ({
    meta: [{ title: 'Track your package — Shipp' }],
  }),
  component: PublicTrackingPage,
})

function PublicTrackingPage() {
  const data = Route.useLoaderData()

  if (!data) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-5">
        <Card className="max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-xl bg-slate-50 text-slate-400 ring-1 ring-slate-100">
            <Package className="size-5" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">Tracking unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            This tracking link is invalid or public tracking is turned off.
            Contact the sender if you need an update.
          </p>
        </Card>
      </div>
    )
  }

  const events = [...data.events].reverse()

  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Package className="size-[18px]" strokeWidth={2.2} />
            </span>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight">Shipp</div>
              <div className="text-[11px] text-slate-400">{data.companyName}</div>
            </div>
          </Link>
          <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
            Package tracking
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 py-10">
        <div className="mb-6">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700">
            {data.isReturn ? 'Return label' : 'Shipping status'}
          </p>
          <h1 className="text-[30px] font-semibold tracking-[-0.03em] text-slate-900">
            {data.recipientFirstName
              ? `Hey ${data.recipientFirstName}, here is your package`
              : 'Your package'}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {data.carrier ? `${data.carrier} ${data.service ?? ''}` : 'Shipment'}
            {data.destination ? ` · ${data.destination}` : ''}
          </p>
        </div>

        <Card className="mb-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <StatusBadge status={data.status} className="mb-3" />
              <p className="text-[13px] text-slate-500">
                {data.statusDetail ||
                  (data.status === 'purchased'
                    ? 'Label created. Tracking starts at the first carrier scan.'
                    : 'Live tracking from the carrier.')}
              </p>
            </div>
            {data.labelAvailable ? (
              <a
                href={`/api/public-label/${data.publicToken}`}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              >
                <Download className="size-4" />
                Return label
              </a>
            ) : null}
          </div>

          <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-400">
                Tracking number
              </p>
              <p className="mt-1 font-mono text-[13px] text-slate-800">
                {data.trackingNumber ?? 'Pending'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-400">
                {data.deliveredAt ? 'Delivered' : 'Label created'}
              </p>
              <p className="mt-1 text-[13px] text-slate-800">
                {formatDate(data.deliveredAt ?? data.purchasedAt)}
              </p>
            </div>
          </div>

          {data.trackingUrl ? (
            <a
              href={data.trackingUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-teal-700 hover:underline"
            >
              Track on the carrier site
              <ArrowLeft className="size-3.5 rotate-180" />
            </a>
          ) : null}
        </Card>

        <Card className="p-6">
          <h2 className="mb-5 text-sm font-semibold text-slate-900">Tracking history</h2>
          <TrackingTimeline events={events} />
        </Card>

        <p className="mt-8 text-center text-[11.5px] text-slate-400">
          Sent by {data.companyName}. Tracking updates are provided by the carrier.
        </p>
      </main>
    </div>
  )
}
