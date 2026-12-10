import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { Mail, ShieldCheck, Truck } from 'lucide-react'
import { readSettings, updateSettings } from '~/api/settings'
import { sendTestEmail } from '~/api/auth'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  PageHeader,
  Select,
} from '~/components/ui'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/_app/settings')({
  loader: () => readSettings(),
  component: SettingsPage,
})

const ALL_CARRIERS = ['USPS', 'UPS', 'FEDEX'] as const

function SettingsPage() {
  const data = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const isAdmin = user.role === 'admin'

  const [form, setForm] = React.useState(() => ({
    company_name: data.settings.company_name ?? 'Shipp',
    support_email: data.settings.support_email ?? '',
    default_label_format: data.settings.default_label_format ?? 'pdf_letter',
    default_signature: data.settings.default_signature ?? '0',
    default_insurance: data.settings.default_insurance ?? '0',
    public_tracking: data.settings.public_tracking ?? '1',
    tracking_notifications: data.settings.tracking_notifications ?? '1',
    carriers: (data.settings.carriers ?? 'USPS,UPS,FEDEX')
      .split(',')
      .map((carrier) => carrier.trim().toUpperCase())
      .filter(Boolean),
  }))
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [testTo, setTestTo] = React.useState(user.email)
  const [testing, setTesting] = React.useState(false)
  const [testResult, setTestResult] = React.useState<string | null>(null)

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setSaved(false)
  }

  function toggleCarrier(carrier: string) {
    set(
      'carriers',
      form.carriers.includes(carrier)
        ? form.carriers.filter((item) => item !== carrier)
        : [...form.carriers, carrier],
    )
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setSaved(false)
    if (!form.carriers.length) {
      setError('Enable at least one carrier.')
      return
    }
    setSaving(true)
    try {
      await updateSettings({
        data: {
          company_name: form.company_name,
          support_email: form.support_email,
          default_label_format: form.default_label_format as 'pdf_letter' | 'pdf_4x6',
          default_signature: form.default_signature as '0' | '1',
          default_insurance: form.default_insurance as '0' | '1',
          public_tracking: form.public_tracking as '0' | '1',
          tracking_notifications: form.tracking_notifications as '0' | '1',
          carriers: form.carriers.join(','),
        },
      })
      setSaved(true)
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save settings.')
    } finally {
      setSaving(false)
    }
  }

  async function testEmail() {
    setTestResult(null)
    setTesting(true)
    try {
      const result = await sendTestEmail({ data: { to: testTo } })
      setTestResult(
        result.ok
          ? `Test queued in ${result.mode} mode. Check the destination inbox.`
          : 'The test could not be sent. Check the email configuration.',
      )
    } catch (cause) {
      setTestResult(cause instanceof Error ? cause.message : 'Test failed.')
    } finally {
      setTesting(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Setup"
        title="Settings"
        description="Defaults apply to new shipments. Existing shipments keep their original snapshot."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatusCard
          icon={<Truck className="size-[18px]" />}
          label="Shippo"
          value={data.integration.shippoMock ? 'Test mode' : 'Live'}
          hint={
            data.integration.shippoMock
              ? 'Add SHIPPO_TOKEN to buy real labels'
              : 'Real rates and labels'
          }
          tone={data.integration.shippoMock ? 'amber' : 'emerald'}
        />
        <StatusCard
          icon={<Mail className="size-[18px]" />}
          label="Email"
          value={data.integration.mailMode === 'log' ? 'Log mode' : 'Cloudflare'}
          hint={
            data.integration.mailMode === 'log'
              ? 'Messages print to the local log'
              : 'Sending through the EMAIL binding'
          }
          tone={data.integration.mailMode === 'log' ? 'amber' : 'emerald'}
        />
        <StatusCard
          icon={<ShieldCheck className="size-[18px]" />}
          label="App"
          value={data.integration.timezone.replace('America/', '')}
          hint={data.integration.appUrl}
          tone="slate"
        />
      </div>

      {!isAdmin ? (
        <Alert tone="info" className="mb-5">
          Settings are read-only for operators. Ask an admin to change them.
        </Alert>
      ) : null}

      <form onSubmit={save} className="space-y-5">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {saved ? <Alert tone="success">Settings saved.</Alert> : null}

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Company</h2>
          <p className="mt-0.5 text-[12px] text-slate-400">
            Shown on tracking pages and email headers.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Company name">
              <Input
                required
                disabled={!isAdmin}
                value={form.company_name}
                onChange={(event) => set('company_name', event.target.value)}
              />
            </Field>
            <Field label="Support email" hint="Optional reply-to for notifications.">
              <Input
                type="email"
                disabled={!isAdmin}
                value={form.support_email}
                onChange={(event) => set('support_email', event.target.value)}
                placeholder="help@company.com"
              />
            </Field>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Shipping defaults</h2>
          <p className="mt-0.5 text-[12px] text-slate-400">
            Applied to new shipments; each one can still be overridden.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Label format">
              <Select
                disabled={!isAdmin}
                value={form.default_label_format}
                onChange={(event) => set('default_label_format', event.target.value)}
              >
                <option value="pdf_letter">8.5×11 letter</option>
                <option value="pdf_4x6">4×6 thermal</option>
              </Select>
            </Field>
            <div className="flex flex-col justify-end gap-2.5 pb-1">
              <label className="flex items-center gap-2.5 text-[13px] text-slate-600">
                <Checkbox
                  disabled={!isAdmin}
                  checked={form.default_signature === '1'}
                  onChange={(event) => set('default_signature', event.target.checked ? '1' : '0')}
                />
                Require signature by default
              </label>
              <label className="flex items-center gap-2.5 text-[13px] text-slate-600">
                <Checkbox
                  disabled={!isAdmin}
                  checked={form.default_insurance === '1'}
                  onChange={(event) => set('default_insurance', event.target.checked ? '1' : '0')}
                />
                Insure by default
              </label>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-2 text-[13px] font-medium text-slate-700">Enabled carriers</p>
            <div className="flex flex-wrap gap-2">
              {ALL_CARRIERS.map((carrier) => (
                <label
                  key={carrier}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors',
                    form.carriers.includes(carrier)
                      ? 'border-teal-200 bg-teal-50/60 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600',
                    !isAdmin && 'cursor-not-allowed opacity-70',
                  )}
                >
                  <Checkbox
                    disabled={!isAdmin}
                    checked={form.carriers.includes(carrier)}
                    onChange={() => toggleCarrier(carrier)}
                  />
                  {carrier === 'FEDEX' ? 'FedEx' : carrier}
                </label>
              ))}
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Tracking & email</h2>
          <p className="mt-0.5 text-[12px] text-slate-400">
            Recipients receive a public tracking link on every milestone.
          </p>
          <div className="mt-4 space-y-3">
            <label className="flex items-start gap-3 rounded-xl border border-slate-100 px-3.5 py-3">
              <Checkbox
                className="mt-0.5"
                disabled={!isAdmin}
                checked={form.tracking_notifications === '1'}
                onChange={(event) => set('tracking_notifications', event.target.checked ? '1' : '0')}
              />
              <span>
                <span className="block text-[13px] font-medium text-slate-800">
                  Send tracking notifications
                </span>
                <span className="block text-[12px] text-slate-400">
                  In transit, out for delivery, delivered, and exceptions.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-xl border border-slate-100 px-3.5 py-3">
              <Checkbox
                className="mt-0.5"
                disabled={!isAdmin}
                checked={form.public_tracking === '1'}
                onChange={(event) => set('public_tracking', event.target.checked ? '1' : '0')}
              />
              <span>
                <span className="block text-[13px] font-medium text-slate-800">
                  Public tracking pages
                </span>
                <span className="block text-[12px] text-slate-400">
                  Unguessable links showing first name, city, status, and carrier.
                </span>
              </span>
            </label>
          </div>
        </Card>

        {isAdmin ? (
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              Save settings
            </Button>
          </div>
        ) : null}
      </form>

      <Card className="mt-6 p-5">
        <h2 className="text-sm font-semibold text-slate-900">Email test</h2>
        <p className="mt-0.5 text-[12px] text-slate-400">
          Verify the Cloudflare Email Sending binding and sender domain.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <Field label="Send to" className="min-w-[240px] flex-1">
            <Input
              type="email"
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              disabled={!isAdmin}
            />
          </Field>
          <Button
            type="button"
            variant="secondary"
            onClick={testEmail}
            loading={testing}
            disabled={!isAdmin}
          >
            Send test
          </Button>
        </div>
        {testResult ? (
          <Alert tone="info" className="mt-3">
            {testResult}
          </Alert>
        ) : null}
      </Card>

      <p className="mt-8 text-[11.5px] text-slate-400">
        Need to add users? <Link to="/admin/users" className="font-medium text-teal-700 hover:underline">Manage users</Link>.
      </p>
    </div>
  )
}

function StatusCard({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
  tone: 'amber' | 'emerald' | 'slate'
}) {
  const tones = {
    amber: 'bg-amber-50 text-amber-800 ring-amber-100',
    emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
    slate: 'bg-slate-50 text-slate-700 ring-slate-100',
  }
  return (
    <Card className="flex items-start gap-3 p-4">
      <span className={cn('flex size-9 items-center justify-center rounded-xl ring-1 ring-inset', tones[tone])}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-400">{label}</p>
        <p className="text-[13.5px] font-semibold text-slate-900">{value}</p>
        <p className="truncate text-[11.5px] text-slate-400">{hint}</p>
      </div>
    </Card>
  )
}
