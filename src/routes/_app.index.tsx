import { createFileRoute, Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  PackageCheck,
  PackagePlus,
  Truck,
  Upload,
  Waypoints,
} from 'lucide-react'
import { getDashboard } from '~/api/shipments'
import { StatusBadge } from '~/components/shipment-bits'
import {
  Alert,
  buttonVariants,
  Card,
  EmptyState,
  PageHeader,
} from '~/components/ui'
import { cn, formatDate, money } from '~/lib/utils'

export const Route = createFileRoute('/_app/')({
  loader: () => getDashboard(),
  component: DashboardPage,
})

function DashboardPage() {
  const data = Route.useLoaderData()

  const stats = [
    {
      label: 'In transit',
      value: data.counts.inTransit,
      hint: 'Moving with the carrier',
      icon: Truck,
      tone: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
    },
    {
      label: 'Labels created',
      value: data.counts.purchased,
      hint: 'Awaiting first scan',
      icon: PackageCheck,
      tone: 'bg-sky-50 text-sky-700 ring-sky-100',
    },
    {
      label: 'Delivered',
      value: data.counts.delivered,
      hint: 'All time',
      icon: CheckCircle2,
      tone: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    },
    {
      label: 'Needs attention',
      value: data.counts.needsAttention,
      hint: 'Drafts or exceptions',
      icon: AlertTriangle,
      tone: 'bg-amber-50 text-amber-800 ring-amber-100',
    },
  ]

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title="Shipping desk"
        description="Rate, buy, and track without re-entering the same address or box twice."
        actions={
          <>
            <Link
              to="/ship/new"
              className={cn(buttonVariants({ variant: 'primary' }))}
            >
              <PackagePlus className="size-4" />
              New shipment
            </Link>
            <Link
              to="/shipments"
              className={cn(buttonVariants({ variant: 'secondary' }))}
            >
              All shipments
            </Link>
          </>
        }
      />

      {data.mock ? (
        <Alert tone="info" className="mb-6">
          <strong className="font-semibold">Shippo test mode.</strong> Rates and
          labels are simulated until <code className="font-mono text-[12px]">SHIPPO_TOKEN</code>{' '}
          is added as a secret. Everything else works end to end.
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[12.5px] font-medium text-slate-500">{stat.label}</p>
                  <p className="mt-2 text-[28px] font-semibold tracking-[-0.03em] tabular text-slate-900">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-[11.5px] text-slate-400">{stat.hint}</p>
                </div>
                <span
                  className={cn(
                    'flex size-9 items-center justify-center rounded-xl ring-1 ring-inset',
                    stat.tone,
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>
              </div>
            </Card>
          )
        })}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent shipments</h2>
              <p className="mt-0.5 text-[12px] text-slate-400">Latest activity across the desk</p>
            </div>
            <Link
              to="/shipments"
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-teal-700 hover:underline"
            >
              View all <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {data.recent.length === 0 ? (
            <EmptyState
              icon={<Waypoints className="size-5" />}
              title="No shipments yet"
              description="Create your first label and it will show up here with live tracking."
              action={
                <Link to="/ship/new" className={cn(buttonVariants())}>
                  Create a shipment
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase tracking-[0.08em] text-slate-400">
                    <th className="px-5 py-2.5 font-medium">Recipient</th>
                    <th className="px-5 py-2.5 font-medium">Status</th>
                    <th className="px-5 py-2.5 font-medium">Carrier</th>
                    <th className="px-5 py-2.5 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60"
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          to="/shipments/$id"
                          params={{ id: row.id }}
                          className="block text-[13.5px] font-medium text-slate-900 hover:text-teal-700"
                        >
                          {row.contact_name ?? 'Unknown recipient'}
                        </Link>
                        <span className="text-[11.5px] text-slate-400">
                          {row.contact_city
                            ? `${row.contact_city}, ${row.contact_state}`
                            : 'No destination'}
                          {row.is_return ? ' · Return' : ''}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-5 py-3.5 text-[12.5px] text-slate-600">
                        {row.carrier ?? '—'}
                        <div className="text-[11px] text-slate-400">{row.service ?? ''}</div>
                      </td>
                      <td className="px-5 py-3.5 text-right text-[12.5px] tabular text-slate-700">
                        {money(row.amount_cents, row.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Needs attention</h2>
            <p className="mt-0.5 text-[12px] text-slate-400">Drafts, exceptions, and stale labels</p>
            <div className="mt-4 space-y-2">
              {data.attention.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3.5 py-4 text-[12.5px] text-slate-500">
                  Nothing is stuck. Nice.
                </p>
              ) : (
                data.attention.map((row) => (
                  <Link
                    key={row.id}
                    to="/shipments/$id"
                    params={{ id: row.id }}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3.5 py-3 transition-colors hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-slate-800">
                        {row.contact_name ?? 'Unknown recipient'}
                      </p>
                      <p className="text-[11.5px] text-slate-400">
                        {row.status === 'draft'
                          ? 'Rate quoted, not purchased'
                          : `Updated ${formatDate(row.purchased_at ?? row.created_at)}`}
                      </p>
                    </div>
                    <StatusBadge status={row.status} />
                  </Link>
                ))
              )}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Quick actions</h2>
            <div className="mt-3 grid gap-2">
              <QuickLink to="/ship/new" icon={<PackagePlus className="size-4" />} label="Ship a package" />
              <QuickLink to="/shipments" icon={<Waypoints className="size-4" />} label="Track a shipment" />
              <QuickLink to="/contacts/import" icon={<Upload className="size-4" />} label="Import contacts" />
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function QuickLink({
  to,
  icon,
  label,
}: {
  to: string
  icon: React.ReactNode
  label: string
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-2.5 rounded-lg border border-slate-100 px-3 py-2.5 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-200 hover:bg-slate-50"
    >
      <span className="text-teal-700">{icon}</span>
      {label}
    </Link>
  )
}
