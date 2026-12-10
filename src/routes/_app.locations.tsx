import * as React from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import { deleteLocation, listLocations, saveLocation, type LocationRow } from '~/api/locations'
import { checkAddress } from '~/api/contacts'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
} from '~/components/ui'

export const Route = createFileRoute('/_app/locations')({
  loader: () => listLocations(),
  component: LocationsPage,
})

type FormState = {
  name: string
  company: string
  email: string
  phone: string
  street1: string
  street2: string
  city: string
  state: string
  zip: string
  isDefault: boolean
}

function emptyForm(): FormState {
  return {
    name: '',
    company: '',
    email: '',
    phone: '',
    street1: '',
    street2: '',
    city: '',
    state: '',
    zip: '',
    isDefault: false,
  }
}

function formFrom(location: LocationRow): FormState {
  return {
    name: location.name,
    company: location.company ?? '',
    email: location.email ?? '',
    phone: location.phone ?? '',
    street1: location.street1,
    street2: location.street2 ?? '',
    city: location.city,
    state: location.state,
    zip: location.zip,
    isDefault: location.is_default === 1,
  }
}

function LocationsPage() {
  const locations = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const [editing, setEditing] = React.useState<LocationRow | 'new' | null>(null)
  const [form, setForm] = React.useState<FormState>(emptyForm)
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [validation, setValidation] = React.useState<{
    isValid: boolean
    messages: Array<string>
  } | null>(null)

  const isAdmin = user.role === 'admin'

  function openNew() {
    setForm({ ...emptyForm(), isDefault: locations.length === 0 })
    setEditing('new')
    setError(null)
    setValidation(null)
  }

  function openEdit(location: LocationRow) {
    setForm(formFrom(location))
    setEditing(location)
    setError(null)
    setValidation(null)
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function validate() {
    setValidation(null)
    try {
      const result = await checkAddress({
        data: {
          name: form.name,
          company: form.company || null,
          email: form.email || null,
          phone: form.phone || null,
          street1: form.street1,
          street2: form.street2 || null,
          city: form.city,
          state: form.state,
          zip: form.zip,
          country: 'US',
        },
      })
      setValidation({ isValid: result.isValid, messages: result.messages })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not validate.')
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await saveLocation({
        data: {
          id: editing === 'new' ? undefined : editing?.id,
          name: form.name,
          company: form.company || null,
          email: form.email || null,
          phone: form.phone || null,
          street1: form.street1,
          street2: form.street2 || null,
          city: form.city,
          state: form.state,
          zip: form.zip,
          country: 'US',
          isDefault: form.isDefault,
        },
      })
      setEditing(null)
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the location.')
    } finally {
      setSaving(false)
    }
  }

  async function remove(location: LocationRow) {
    if (!window.confirm(`Delete ${location.name}?`)) return
    try {
      await deleteLocation({ data: { id: location.id } })
      await router.invalidate()
    } catch (cause) {
      window.alert(cause instanceof Error ? cause.message : 'Could not delete.')
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Setup"
        title="Ship-from locations"
        description="Warehouses and offices used as the origin. The default address is picked automatically when you ship."
        actions={
          isAdmin ? (
            <Button onClick={openNew}>
              <Plus className="size-4" />
              Add location
            </Button>
          ) : null
        }
      />

      {!isAdmin ? (
        <Alert tone="info" className="mb-5">
          Only admins can add or edit locations.
        </Alert>
      ) : null}

      {locations.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="No ship-from locations"
            description="Add the address your labels ship from. You can keep 2–5 locations and set one as default."
            action={isAdmin ? <Button onClick={openNew}>Add the first location</Button> : null}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {locations.map((location) => (
            <Card key={location.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-slate-50 text-slate-500 ring-1 ring-slate-100">
                    <MapPin className="size-[18px]" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-slate-900">{location.name}</h3>
                      {location.is_default === 1 ? (
                        <Badge className="bg-teal-50 text-teal-700 ring-teal-200">Default</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] text-slate-400">{location.company ?? ''}</p>
                  </div>
                </div>
                {isAdmin ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(location)}
                      className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Edit"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(location)}
                      className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4 text-[13px] leading-6 text-slate-600">
                <p>{location.street1}</p>
                {location.street2 ? <p>{location.street2}</p> : null}
                <p>
                  {location.city}, {location.state} {location.zip}
                </p>
                {location.email ? <p className="mt-1 text-[12px] text-slate-400">{location.email}</p> : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add ship-from location' : 'Edit location'}
        size="lg"
      >
        <form onSubmit={save} className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}
          {validation ? (
            <Alert tone={validation.isValid ? 'success' : 'error'}>
              {validation.messages.length
                ? validation.messages.join(' ')
                : 'Address looks valid.'}
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Location name">
              <Input
                required
                value={form.name}
                onChange={(event) => set('name', event.target.value)}
                placeholder="Main warehouse"
              />
            </Field>
            <Field label="Company">
              <Input
                value={form.company}
                onChange={(event) => set('company', event.target.value)}
              />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={form.email}
                onChange={(event) => set('email', event.target.value)}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(event) => set('phone', event.target.value)}
              />
            </Field>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
            <Field label="Street address">
              <Input
                required
                value={form.street1}
                onChange={(event) => set('street1', event.target.value)}
              />
            </Field>
            <Field label="Apt, suite, unit">
              <Input
                value={form.street2}
                onChange={(event) => set('street2', event.target.value)}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-[1.6fr_0.7fr_0.9fr]">
              <Field label="City">
                <Input
                  required
                  value={form.city}
                  onChange={(event) => set('city', event.target.value)}
                />
              </Field>
              <Field label="State">
                <Input
                  required
                  maxLength={2}
                  value={form.state}
                  onChange={(event) => set('state', event.target.value.toUpperCase())}
                />
              </Field>
              <Field label="ZIP">
                <Input
                  required
                  value={form.zip}
                  onChange={(event) => set('zip', event.target.value)}
                />
              </Field>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={validate}>
              Validate address
            </Button>
          </div>

          <label className="flex items-center gap-2.5 text-[13px] text-slate-600">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(event) => set('isDefault', event.target.checked)}
              className="size-4 rounded border-slate-300 accent-teal-700"
            />
            Use as the default ship-from location
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save location
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
