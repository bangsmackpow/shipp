import * as React from 'react'
import { CheckCircle2, Wand2 } from 'lucide-react'
import { checkAddress, saveContact, type ContactRow } from '~/api/contacts'
import { Alert, Button, Field, Input, Textarea } from './ui'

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
  notes: string
}

function initialFrom(contact?: ContactRow | null): FormState {
  return {
    name: contact?.name ?? '',
    company: contact?.company ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    street1: contact?.street1 ?? '',
    street2: contact?.street2 ?? '',
    city: contact?.city ?? '',
    state: contact?.state ?? '',
    zip: contact?.zip ?? '',
    notes: contact?.notes ?? '',
  }
}

export function ContactForm({
  contact,
  onSaved,
  onCancel,
}: {
  contact?: ContactRow | null
  onSaved: (id: string) => void
  onCancel: () => void
}) {
  const [form, setForm] = React.useState<FormState>(() => initialFrom(contact))
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [validating, setValidating] = React.useState(false)
  const [validation, setValidation] = React.useState<{
    isValid: boolean
    messages: Array<string>
    address: Record<string, unknown> | null
  } | null>(null)

  function set<K extends keyof FormState>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function validate() {
    setError(null)
    setValidating(true)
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
      setValidation({
        isValid: result.isValid,
        messages: result.messages,
        address: result.address as Record<string, unknown> | null,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not validate the address.')
    } finally {
      setValidating(false)
    }
  }

  function applySuggestion() {
    const suggestion = validation?.address
    if (!suggestion) return
    setForm((current) => ({
      ...current,
      name: String(suggestion.name ?? current.name),
      company: String(suggestion.company ?? current.company),
      street1: String(suggestion.street1 ?? current.street1),
      street2: String(suggestion.street2 ?? current.street2 ?? ''),
      city: String(suggestion.city ?? current.city),
      state: String(suggestion.state ?? current.state),
      zip: String(suggestion.zip ?? current.zip),
    }))
    setValidation(null)
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const result = await saveContact({
        data: {
          id: contact?.id,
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
          notes: form.notes || null,
        },
      })
      onSaved(result.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the contact.')
    } finally {
      setSaving(false)
    }
  }

  const suggestionDiffers =
    validation?.address &&
    (String(validation.address.street1 ?? '') !== form.street1 ||
      String(validation.address.city ?? '') !== form.city ||
      String(validation.address.state ?? '') !== form.state ||
      String(validation.address.zip ?? '') !== form.zip)

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="contact-name">
          <Input
            id="contact-name"
            required
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field label="Company" htmlFor="contact-company">
          <Input
            id="contact-company"
            value={form.company}
            onChange={(event) => set('company', event.target.value)}
            autoComplete="organization"
          />
        </Field>
        <Field label="Email" htmlFor="contact-email" hint="Used for tracking updates.">
          <Input
            id="contact-email"
            type="email"
            value={form.email}
            onChange={(event) => set('email', event.target.value)}
            autoComplete="email"
          />
        </Field>
        <Field label="Phone" htmlFor="contact-phone">
          <Input
            id="contact-phone"
            value={form.phone}
            onChange={(event) => set('phone', event.target.value)}
            autoComplete="tel"
          />
        </Field>
      </div>

      <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">
            Address
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={validating}
            onClick={validate}
          >
            <Wand2 className="size-3.5" />
            Validate
          </Button>
        </div>

        {validation ? (
          <div className="mb-3">
            {validation.isValid && !suggestionDiffers ? (
              <Alert tone="success">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5" />
                 Address looks valid.
                </span>
              </Alert>
            ) : (
              <Alert tone={validation.isValid ? 'warning' : 'error'}>
                <div className="space-y-2">
                  <p>
                    {validation.messages.length
                      ? validation.messages.join(' ')
                      : 'The carrier suggests a slightly different address.'}
                  </p>
                  {suggestionDiffers ? (
                    <button
                      type="button"
                      onClick={applySuggestion}
                      className="text-[12.5px] font-semibold text-teal-800 underline underline-offset-2"
                    >
                      Use suggested address
                    </button>
                  ) : null}
                </div>
              </Alert>
            )}
          </div>
        ) : null}

        <div className="space-y-3">
          <Field label="Street address" htmlFor="contact-street1">
            <Input
              id="contact-street1"
              required
              value={form.street1}
              onChange={(event) => set('street1', event.target.value)}
              autoComplete="address-line1"
            />
          </Field>
          <Field label="Apt, suite, unit" htmlFor="contact-street2">
            <Input
              id="contact-street2"
              value={form.street2}
              onChange={(event) => set('street2', event.target.value)}
              autoComplete="address-line2"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-[1.6fr_0.7fr_0.9fr]">
            <Field label="City" htmlFor="contact-city">
              <Input
                id="contact-city"
                required
                value={form.city}
                onChange={(event) => set('city', event.target.value)}
                autoComplete="address-level2"
              />
            </Field>
            <Field label="State" htmlFor="contact-state">
              <Input
                id="contact-state"
                required
                maxLength={2}
                value={form.state}
                onChange={(event) => set('state', event.target.value.toUpperCase())}
                autoComplete="address-level1"
                placeholder="IL"
              />
            </Field>
            <Field label="ZIP" htmlFor="contact-zip">
              <Input
                id="contact-zip"
                required
                value={form.zip}
                onChange={(event) => set('zip', event.target.value)}
                autoComplete="postal-code"
                placeholder="60601"
              />
            </Field>
          </div>
        </div>
      </div>

      <Field label="Notes" htmlFor="contact-notes">
        <Textarea
          id="contact-notes"
          rows={2}
          value={form.notes}
          onChange={(event) => set('notes', event.target.value)}
          placeholder="Gate code, delivery preference, etc."
        />
      </Field>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {contact ? 'Save changes' : 'Save contact'}
        </Button>
      </div>
    </form>
  )
}
