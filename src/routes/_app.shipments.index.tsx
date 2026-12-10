import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ArrowRight, Printer, Search, Trash2, Waypoints } from 'lucide-react'
import {
  batchPrint,
  deleteDrafts,
  listShipments,
  type ShipmentListRow,
} from '~/api/shipments'
import { StatusBadge } from '~/components/shipment-bits'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  buttonVariants,
} from '~/components/ui'
import { cn, formatDay, money } from '~/lib/utils'

export const Route = createFileRoute('/_app/shipments/')({
  loader: () => listShipments({ data: { query: '', status: '', limit: 200 } }),
  component: ShipmentsPage,
})

const STATUSES = [
  ['', 'All statuses'],
  ['draft', 'Draft'],
  ['purchased', 'Label created'],
  ['in_transit', 'In transit'],
  ['out_for_delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['exception', 'Exception'],
  ['returned', 'Returned'],
  ['voided', 'Voided'],
] as const

function ShipmentsPage() {
  const shipments = Route.useLoaderData()
  const router = useRouter()
  const [query, setQuery] = React.useState('')
  const [status, setStatus] = React.useState('')
  const [selected, setSelected] = React.useState<Array<string>>([])
  const [printing, setPrinting] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    return shipments.filter((shipment) => {
      const matchesStatus = !status || shipment.status === status
      if (!matchesStatus) return false
      if (!needle) return true
      return [
        shipment.contact_name,
        shipment.tracking_number,
        shipment.contact_city,
        shipment.contact_state,
        shipment.carrier,
        shipment.service,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(needle))
    })
  }, [shipments, query, status])

  const selectable = filtered.filter(
    (shipment) => shipment.has_label === 1 || shipment.status === 'draft',
  )
  const allSelected =
    selectable.length > 0 &&
    selectable.every((shipment) => selected.includes(shipment.id))
  const selectedRows = shipments.filter((shipment) =>
    selected.includes(shipment.id),
  )
  const selectedPrintable = selectedRows.filter(
    (shipment) => shipment.has_label === 1,
  )
  const selectedDrafts = selectedRows.filter(
    (shipment) => shipment.status === 'draft',
  )

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    )
  }

  function toggleAll() {
    setSelected(
      allSelected ? [] : selectable.map((shipment) => shipment.id),
    )
  }

  async function print() {
    if (!selectedPrintable.length) return
    setError(null)
    setNotice(null)
    setPrinting(true)
    try {
      const result = await batchPrint({
        data: {
          ids: selectedPrintable.map((shipment) => shipment.id),
          format: 'pdf_letter',
        },
      })
      window.open(result.url, '_blank', 'noopener')
      setSelected((current) =>
        current.filter(
          (id) => !selectedPrintable.some((shipment) => shipment.id === id),
        ),
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not build the batch.')
    } finally {
      setPrinting(false)
    }
  }

  async function removeDrafts() {
    if (!selectedDrafts.length) return
    if (
      !window.confirm(
        `Delete ${selectedDrafts.length} draft${
          selectedDrafts.length === 1 ? '' : 's'
        }? This cannot be undone.`,
      )
    ) {
      return
    }
    setError(null)
    setNotice(null)
    setDeleting(true)
    try {
      const result = await deleteDrafts({
        data: { ids: selectedDrafts.map((shipment) => shipment.id) },
      })
      setSelected((current) =>
        current.filter(
          (id) => !selectedDrafts.some((shipment) => shipment.id === id),
        ),
      )
      setNotice(
        `Deleted ${result.deleted} draft${result.deleted === 1 ? '' : 's'}.`,
      )
      await router.invalidate()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not delete the drafts.',
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Shipments"
        description="Every label, return, and externally tracked package in one list."
        actions={
          <>
            <Link
              to="/manifests"
              className={cn(buttonVariants({ variant: 'secondary' }))}
            >
              Manifests
            </Link>
            <Link to="/ship/new" className={cn(buttonVariants())}>
              New shipment
            </Link>
          </>
        }
      />

      {error ? (
        <Alert tone="error" className="mb-5">
          {error}
        </Alert>
      ) : null}
      {notice ? (
        <Alert tone="success" className="mb-5">
          {notice}
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search recipient, tracking, city"
                className="pl-9"
              />
            </div>
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="w-44"
            >
              {STATUSES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-slate-400">
              {selected.length ? `${selected.length} selected` : `${filtered.length} shipments`}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={print}
              loading={printing}
              disabled={!selectedPrintable.length}
            >
              <Printer className="size-3.5" />
              Batch print
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={removeDrafts}
              loading={deleting}
              disabled={!selectedDrafts.length}
            >
              <Trash2 className="size-3.5" />
              Delete drafts
            </Button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Waypoints className="size-5" />}
            title={shipments.length ? 'No matching shipments' : 'No shipments yet'}
            description={
              shipments.length
                ? 'Adjust the search or status filter.'
                : 'Buy your first label and it will appear here with tracking.'
            }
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
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      disabled={!selectable.length}
                      className="size-3.5 rounded border-slate-300 accent-teal-700 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label="Select all drafts and printable labels"
                      title={
                        selectable.length
                          ? 'Select all drafts and printable labels'
                          : 'No drafts or printable labels'
                      }
                    />
                  </th>
                  <th className="px-2 py-2.5 font-medium">Recipient</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Carrier</th>
                  <th className="px-4 py-2.5 font-medium">Tracking</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((shipment) => (
                  <ShipmentRow
                    key={shipment.id}
                    shipment={shipment}
                    checked={selected.includes(shipment.id)}
                    onToggle={() => toggle(shipment.id)}
                    onOpen={() =>
                      router.navigate({
                        to: '/shipments/$id',
                        params: { id: shipment.id },
                      })
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}

function ShipmentRow({
  shipment,
  checked,
  onToggle,
  onOpen,
}: {
  shipment: ShipmentListRow
  checked: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  return (
    <tr
      className="cursor-pointer border-b border-slate-50 last:border-0 hover:bg-slate-50/60"
      onClick={onOpen}
    >
      <td className="px-4 py-3.5" onClick={(event) => event.stopPropagation()}>
        {shipment.has_label === 1 || shipment.status === 'draft' ? (
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            className="size-3.5 rounded border-slate-300 accent-teal-700"
            aria-label={`Select ${shipment.contact_name ?? shipment.id}`}
          />
        ) : (
          <span className="block size-3.5" />
        )}
      </td>
      <td className="px-2 py-3.5">
        <p className="text-[13.5px] font-medium text-slate-900">
          {shipment.contact_name ?? 'Unknown recipient'}
          {shipment.is_return ? (
            <span className="ml-2 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700">
              Return
            </span>
          ) : null}
        </p>
        <p className="text-[11.5px] text-slate-400">
          {shipment.contact_city
            ? `${shipment.contact_city}, ${shipment.contact_state}`
            : 'No destination'}
        </p>
      </td>
      <td className="px-4 py-3.5">
        <StatusBadge status={shipment.status} />
      </td>
      <td className="px-4 py-3.5">
        <p className="text-[12.5px] text-slate-600">{shipment.carrier ?? '—'}</p>
        <p className="text-[11px] text-slate-400">{shipment.service ?? ''}</p>
      </td>
      <td className="px-4 py-3.5">
        {shipment.tracking_number ? (
          <p className="font-mono text-[11.5px] text-slate-600">
            {shipment.tracking_number}
          </p>
        ) : (
          <span className="text-[11.5px] text-slate-300">—</span>
        )}
      </td>
      <td className="px-4 py-3.5 text-[12px] text-slate-500">
        {formatDay(shipment.purchased_at ?? shipment.created_at)}
      </td>
      <td className="px-4 py-3.5 text-right text-[12.5px] tabular text-slate-700">
        {shipment.status === 'draft' && !shipment.is_return ? (
          <Link
            to="/ship/new"
            search={{ draft: shipment.id }}
            onClick={(event) => event.stopPropagation()}
            className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
          >
            Resume
            <ArrowRight className="size-3.5" />
          </Link>
        ) : (
          money(shipment.amount_cents, shipment.currency)
        )}
      </td>
    </tr>
  )
}
