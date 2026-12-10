import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { Download, FileText, Printer } from 'lucide-react'
import { createManifest, listManifests } from '~/api/shipments'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  buttonVariants,
} from '~/components/ui'
import { cn, formatDate } from '~/lib/utils'

export const Route = createFileRoute('/_app/manifests')({
  loader: () => listManifests(),
  component: ManifestsPage,
})

function todayInChicago() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function ManifestsPage() {
  const manifests = Route.useLoaderData()
  const router = useRouter()
  const [date, setDate] = React.useState(todayInChicago)
  const [creating, setCreating] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{ count: number; url: string } | null>(
    null,
  )

  async function generate(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setResult(null)
    setCreating(true)
    try {
      const response = await createManifest({ data: { date } })
      setResult({ count: response.count, url: response.url })
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the manifest.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="USPS"
        title="Manifests"
        description="Scan forms for USPS handoffs. Built on demand from unmanifested labels on the chosen day."
        actions={
          <Link
            to="/shipments"
            className={cn(buttonVariants({ variant: 'secondary' }))}
          >
            Back to shipments
          </Link>
        }
      />

      {error ? <Alert tone="error" className="mb-5">{error}</Alert> : null}
      {result ? (
        <Alert tone="success" className="mb-5">
          <p className="font-medium">
            Manifest created with {result.count} shipment{result.count === 1 ? '' : 's'}.
          </p>
          <a
            href={result.url}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1.5 font-medium text-emerald-800 underline underline-offset-2"
          >
            <Download className="size-3.5" />
            Open the scan form
          </a>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[0.9fr_1.4fr]">
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Create a manifest</h2>
          <p className="mt-0.5 text-[12px] leading-5 text-slate-400">
            Includes USPS labels with no scan form yet, purchased on this date
            (America/Chicago).
          </p>
          <form onSubmit={generate} className="mt-4 space-y-3">
            <Field label="Ship date">
              <Input
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
            <Button type="submit" loading={creating} className="w-full">
              <Printer className="size-4" />
              Generate scan form
            </Button>
          </form>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Recent manifests</h2>
          </div>
          {manifests.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="No manifests yet"
              description="Generate one after a USPS pickup day to hand to the carrier."
            />
          ) : (
            <ul className="divide-y divide-slate-50">
              {manifests.map((manifest) => (
                <li
                  key={manifest.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div>
                    <p className="text-[13px] font-medium text-slate-800">
                      {manifest.manifest_date} · {manifest.carrier}
                    </p>
                    <p className="text-[11.5px] text-slate-400">
                      {manifest.shipment_count} shipment
                      {manifest.shipment_count === 1 ? '' : 's'} · created{' '}
                      {formatDate(manifest.created_at)}
                    </p>
                  </div>
                  {manifest.r2_key ? (
                    <a
                      href={`/api/files/${manifest.r2_key}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="size-3.5" />
                      PDF
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
