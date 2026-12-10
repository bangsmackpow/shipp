import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  ExternalLink,
  Package,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react'
import {
  addNote,
  createReturn,
  deleteDrafts,
  getShipment,
  resendNotification,
  voidShipment,
} from '~/api/shipments'
import { StatusBadge, TrackingTimeline } from '~/components/shipment-bits'
import {
  Alert,
  Button,
  Card,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
  buttonVariants,
} from '~/components/ui'
import { formatDate, money, relativeTime } from '~/lib/utils'

export const Route = createFileRoute('/_app/shipments/$id')({
  loader: ({ params }) => getShipment({ data: { id: params.id } }),
  component: ShipmentDetailPage,
})

const EVENTS = [
  ['label_created', 'Label created'],
  ['in_transit', 'In transit'],
  ['out_for_delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['exception', 'Exception'],
  ['returned', 'Returned'],
] as const

function ShipmentDetailPage() {
  const data = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const { shipment, contact, location, packages, events, outbox, publicUrl } = data

  const isAdmin = user.role === 'admin'
  const canVoid =
    isAdmin &&
    shipment.status !== 'voided' &&
    shipment.status !== 'delivered' &&
    Boolean(shipment.shippo_transaction_id || shipment.mode === 'external')
  const canReturn =
    shipment.mode === 'label' &&
    !shipment.is_return &&
    shipment.status !== 'draft' &&
    shipment.status !== 'voided'

  const [note, setNote] = React.useState(shipment.notes ?? '')
  const [savingNote, setSavingNote] = React.useState(false)
  const [event, setEvent] = React.useState<string>('label_created')
  const [audience, setAudience] = React.useState<'both' | 'recipient' | 'shipper'>(
    'both',
  )
  const [resending, setResending] = React.useState(false)
  const [voiding, setVoiding] = React.useState(false)
  const [voidOpen, setVoidOpen] = React.useState(false)
  const [creatingReturn, setCreatingReturn] = React.useState(false)
  const [deletingDraft, setDeletingDraft] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)

  const orderedEvents = React.useMemo(() => [...events].reverse(), [events])
  const pkg = packages[0]
  const parentId = shipment.parent_shipment_id

  async function saveNote() {
    setSavingNote(true)
    setError(null)
    try {
      await addNote({ data: { id: shipment.id, notes: note } })
      await router.invalidate()
      setNotice('Note saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the note.')
    } finally {
      setSavingNote(false)
    }
  }

  async function resend() {
    setResending(true)
    setError(null)
    setNotice(null)
    try {
      await resendNotification({
        data: {
          id: shipment.id,
          event: event as (typeof EVENTS)[number][0],
          audience,
        },
      })
      await router.invalidate()
      setNotice('Notification queued.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not resend.')
    } finally {
      setResending(false)
    }
  }

  async function doVoid() {
    setVoiding(true)
    setError(null)
    try {
      await voidShipment({ data: { id: shipment.id } })
      setVoidOpen(false)
      await router.invalidate()
      setNotice('Label voided.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not void the label.')
    } finally {
      setVoiding(false)
    }
  }

  async function makeReturn() {
    setCreatingReturn(true)
    setError(null)
    try {
      const result = await createReturn({ data: { shipmentId: shipment.id } })
      await router.navigate({ to: '/shipments/$id', params: { id: result.id } })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the return.')
    } finally {
      setCreatingReturn(false)
    }
  }

  async function removeDraft() {
    if (!window.confirm('Delete this draft? This cannot be undone.')) return
    setDeletingDraft(true)
    setError(null)
    try {
      await deleteDrafts({ data: { ids: [shipment.id] } })
      await router.navigate({ to: '/shipments' })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the draft.')
    } finally {
      setDeletingDraft(false)
    }
  }

  async function copyTracking() {
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy to the clipboard.')
    }
  }

  return (
    <div>
      <Link
        to="/shipments"
        className="mb-5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="size-3.5" />
        All shipments
      </Link>

      <PageHeader
        eyebrow={
          shipment.is_return
            ? 'Return label'
            : shipment.mode === 'external'
              ? 'External tracking'
              : 'Shipment'
        }
        title={contact?.name ?? 'Shipment'}
        description={
          [contact?.company, contact ? `${contact.city}, ${contact.state}` : null]
            .filter(Boolean)
            .join(' · ') || undefined
        }
        actions={
          <>
            {shipment.status === 'draft' ? (
              <Button
                variant="danger"
                onClick={removeDraft}
                loading={deletingDraft}
              >
                <Trash2 className="size-4" />
                Delete draft
              </Button>
            ) : null}
            {shipment.status === 'draft' && shipment.is_return === 0 ? (
              <Link
                to="/ship/new"
                search={{ draft: shipment.id }}
                className={buttonVariants()}
              >
                <ArrowRight className="size-4" />
                Resume draft
              </Link>
            ) : null}
            {shipment.label_key ? (
              <a
                href={`/api/labels/${shipment.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              >
                <Download className="size-4" />
                Label PDF
              </a>
            ) : null}
            {canReturn ? (
              <Button
                variant="secondary"
                onClick={makeReturn}
                loading={creatingReturn}
              >
                <RotateCcw className="size-4" />
                Create return
              </Button>
            ) : null}
            {canVoid ? (
              <Button variant="danger" onClick={() => setVoidOpen(true)}>
                <Trash2 className="size-4" />
                Void label
              </Button>
            ) : null}
          </>
        }
      />

      {error ? <Alert tone="error" className="mb-5">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-5">{notice}</Alert> : null}

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3">
        <StatusBadge status={shipment.status} />
        <span className="text-[12.5px] text-slate-500">
          {shipment.status_detail ||
            (shipment.status === 'draft'
              ? 'Rates were quoted but no label was bought.'
              : 'Tracking updates automatically from the carrier.')}
        </span>
        {parentId ? (
          <Link
            to="/shipments/$id"
            params={{ id: parentId }}
            className="ml-auto text-[12px] font-medium text-teal-700 hover:underline"
          >
            View original shipment
          </Link>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Shipment</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <Detail label="Tracking number">
                <span className="font-mono text-[12.5px] text-slate-800">
                  {shipment.tracking_number ?? 'Not assigned'}
                </span>
              </Detail>
              <Detail label="Carrier / service">
                {shipment.carrier
                  ? `${shipment.carrier} · ${shipment.service ?? ''}`
                  : '—'}
              </Detail>
              <Detail label="Label cost">
                {money(shipment.amount_cents, shipment.currency)}
              </Detail>
              <Detail label="Purchased">
                {formatDate(shipment.purchased_at)}
              </Detail>
              <Detail label="Package">
                {pkg
                  ? `${pkg.length_in}×${pkg.width_in}×${pkg.height_in} in · ${pkg.weight_oz} oz`
                  : '—'}
              </Detail>
              <Detail label="Declared value">
                {shipment.declared_value_cents
                  ? money(shipment.declared_value_cents, shipment.currency)
                  : shipment.signature_required
                    ? 'Signature required'
                    : '—'}
              </Detail>
            </dl>

            {shipment.tracking_url ? (
              <a
                href={shipment.tracking_url}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-teal-700 hover:underline"
              >
                Open carrier tracking
                <ExternalLink className="size-3.5" />
              </a>
            ) : null}

            {shipment.contents ? (
              <p className="mt-4 border-t border-slate-100 pt-3 text-[12.5px] text-slate-500">
                Contents: {shipment.contents}
              </p>
            ) : null}
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Tracking history
              </h2>
              <span className="text-[11.5px] text-slate-400">
                {events.length} scan{events.length === 1 ? '' : 's'}
              </span>
            </div>
            <TrackingTimeline
              events={orderedEvents.map((item) => ({
                status: item.status,
                detail: item.status_detail ?? item.message,
                location: item.location,
                occurredAt: item.occurred_at,
              }))}
            />
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Internal note</h2>
            <p className="mt-0.5 text-[12px] text-slate-400">
              Visible to your team only.
            </p>
            <div className="mt-3">
              <Textarea
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Order reference, packing notes, follow-up…"
              />
            </div>
            <div className="mt-3 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={saveNote}
                loading={savingNote}
                disabled={note === (shipment.notes ?? '')}
              >
                Save note
              </Button>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Addresses</h2>
            <div className="mt-4 space-y-4">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Ship from
                </p>
                <p className="mt-1 text-[13px] font-medium text-slate-800">
                  {location?.name ?? '—'}
                </p>
                <p className="text-[12px] leading-5 text-slate-500">
                  {location
                    ? `${location.street1}${location.street2 ? `, ${location.street2}` : ''}, ${location.city}, ${location.state} ${location.zip}`
                    : ''}
                </p>
              </div>
              <div className="border-t border-slate-100 pt-4">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Ship to
                </p>
                <p className="mt-1 text-[13px] font-medium text-slate-800">
                  {contact?.name ?? '—'}
                </p>
                <p className="text-[12px] leading-5 text-slate-500">
                  {contact
                    ? `${contact.street1}${contact.street2 ? `, ${contact.street2}` : ''}, ${contact.city}, ${contact.state} ${contact.zip}`
                    : ''}
                </p>
                {contact?.email ? (
                  <p className="mt-1 text-[11.5px] text-slate-400">{contact.email}</p>
                ) : null}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Tracking link</h2>
            <p className="mt-0.5 text-[12px] text-slate-400">
              Safe to share. Shows first name, city, status, and carrier only.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <Input value={publicUrl} readOnly className="h-9 font-mono text-[11px]" />
              <Button variant="secondary" size="sm" onClick={copyTracking}>
                <Copy className="size-3.5" />
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-teal-700 hover:underline"
            >
              Preview public page
              <ExternalLink className="size-3.5" />
            </a>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <p className="mt-0.5 text-[12px] text-slate-400">
              Resend any milestone to the recipient, the shipper, or both.
            </p>

            <div className="mt-3 space-y-2">
              <Select value={event} onChange={(e) => setEvent(e.target.value)}>
                {EVENTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <div className="flex gap-2">
                <Select
                  value={audience}
                  onChange={(e) =>
                    setAudience(e.target.value as 'both' | 'recipient' | 'shipper')
                  }
                >
                  <option value="both">Both</option>
                  <option value="recipient">Recipient</option>
                  <option value="shipper">Shipper</option>
                </Select>
                <Button
                  variant="secondary"
                  onClick={resend}
                  loading={resending}
                  className="shrink-0"
                >
                  <Send className="size-3.5" />
                  Send
                </Button>
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3">
              {outbox.length === 0 ? (
                <p className="text-[12px] text-slate-400">
                  No emails queued for this shipment yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {outbox.slice(0, 6).map((row) => (
                    <li key={row.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-slate-700">
                          {row.recipient}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {row.event_key} · {row.recipient_type}
                        </p>
                      </div>
                      <span
                        className={
                          row.status === 'sent'
                            ? 'shrink-0 text-[10.5px] font-medium uppercase tracking-wide text-emerald-600'
                            : row.status === 'failed'
                              ? 'shrink-0 text-[10.5px] font-medium uppercase tracking-wide text-rose-600'
                              : 'shrink-0 text-[10.5px] font-medium uppercase tracking-wide text-amber-600'
                        }
                        title={row.error ?? undefined}
                      >
                        {row.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {outbox[0]?.sent_at ? (
                <p className="mt-3 text-[11px] text-slate-400">
                  Last sent {relativeTime(outbox[0].sent_at)}
                </p>
              ) : null}
            </div>
          </Card>

          {shipment.mode === 'external' ? (
            <div className="rounded-xl border border-slate-200/80 bg-white/60 px-4 py-3 text-[11.5px] leading-5 text-slate-500">
              This package was added with an external tracking number. Labels and
              rates are managed outside Shipp.
            </div>
          ) : null}
        </div>
      </div>

      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Void this label?"
        description="The carrier may refund part of the postage. Tracking stops and the label can no longer be used."
        footer={
          <>
            <Button variant="ghost" onClick={() => setVoidOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={doVoid} loading={voiding}>
              Void label
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 rounded-xl bg-slate-50 px-4 py-3">
          <Package className="mt-0.5 size-4 text-slate-400" />
          <p className="text-[12.5px] leading-5 text-slate-600">
            Voiding <span className="font-medium text-slate-800">{shipment.tracking_number}</span>{' '}
            for {contact?.name ?? 'this shipment'} cannot be undone.
          </p>
        </div>
      </Modal>
    </div>
  )
}

function Detail({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
        {label}
      </dt>
      <dd className="mt-1 text-[12.5px] text-slate-700">{children}</dd>
    </div>
  )
}
