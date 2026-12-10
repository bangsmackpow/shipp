import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  MapPin,
  Package,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { createRates, buyShipment, getShipment } from '~/api/shipments'
import { listLocations } from '~/api/locations'
import { listPresets } from '~/api/packages'
import { listContacts, type ContactRow } from '~/api/contacts'
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
} from '~/components/ui'
import { cn, formatDate, money } from '~/lib/utils'

type Rate = {
  id: string
  carrier: string
  service: string
  amountCents: number
  currency: string
  estimatedDays: number | null
  durationTerms: string | null
}

type RateResult = {
  blocked: boolean
  validation: { isValid: boolean; messages: Array<string> }
  shipmentId: string | null
  rates: Array<Rate>
  messages: Array<string>
  mock: boolean
}

type NewContact = {
  name: string
  company: string
  email: string
  phone: string
  street1: string
  street2: string
  city: string
  state: string
  zip: string
}

function emptyContact(): NewContact {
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
  }
}

export const Route = createFileRoute('/_app/ship/new')({
  validateSearch: (search: Record<string, unknown>): { draft?: string } => {
    const draft =
      typeof search.draft === 'string' && search.draft ? search.draft : undefined
    return draft ? { draft } : {}
  },
  loaderDeps: ({ search }) => ({ draft: search.draft }),
  loader: async ({ deps }) => {
    const [locations, presets, contacts] = await Promise.all([
      listLocations(),
      listPresets(),
      listContacts({ data: { query: '', limit: 100 } }),
    ])
    let draft: Awaited<ReturnType<typeof getShipment>> | null = null
    if (deps.draft) {
      try {
        const loaded = await getShipment({ data: { id: deps.draft } })
        if (
          loaded.shipment.status === 'draft' &&
          loaded.shipment.is_return === 0
        ) {
          draft = loaded
        }
      } catch {
        draft = null
      }
    }
    return { locations, presets, contacts, draft }
  },
  component: NewShipmentPage,
})

function NewShipmentPage() {
  const { locations, presets, contacts, draft } = Route.useLoaderData()
  const router = useRouter()

  const draftShipment = draft?.shipment ?? null
  const draftContact = draft?.contact ?? null
  const availableContacts = React.useMemo(() => {
    if (!draftContact) return contacts
    return contacts.some((contact) => contact.id === draftContact.id)
      ? contacts
      : [draftContact, ...contacts]
  }, [contacts, draftContact])

  const defaultLocation =
    locations.find((location) => location.is_default === 1) ?? locations[0]

  const [locationId, setLocationId] = React.useState(
    draftShipment?.from_location_id ?? defaultLocation?.id ?? '',
  )

  React.useEffect(() => {
    if (locationId && locations.some((location) => location.id === locationId)) {
      return
    }
    const next =
      locations.find((location) => location.is_default === 1) ?? locations[0]
    if (next) setLocationId(next.id)
  }, [locationId, locations])
  const [recipientMode, setRecipientMode] = React.useState<'existing' | 'new'>(
    draftContact || availableContacts.length ? 'existing' : 'new',
  )
  const [contactId, setContactId] = React.useState(
    draftShipment?.contact_id ?? '',
  )
  const [contactQuery, setContactQuery] = React.useState(
    draftContact?.name ?? '',
  )
  const [contactOpen, setContactOpen] = React.useState(false)
  const [newContact, setNewContact] = React.useState<NewContact>(emptyContact)

  const initialPackage = draft?.packages[0] ?? presets[0]
  const [presetId, setPresetId] = React.useState(
    draft?.packages[0]?.preset_id ?? presets[0]?.id ?? '',
  )
  const [lengthIn, setLengthIn] = React.useState(
    initialPackage ? String(initialPackage.length_in) : '10',
  )
  const [widthIn, setWidthIn] = React.useState(
    initialPackage ? String(initialPackage.width_in) : '8',
  )
  const [heightIn, setHeightIn] = React.useState(
    initialPackage ? String(initialPackage.height_in) : '4',
  )
  const [weightOz, setWeightOz] = React.useState(
    initialPackage ? String(initialPackage.weight_oz) : '16',
  )

  const [signatureRequired, setSignatureRequired] = React.useState(
    draftShipment?.signature_required === 1,
  )
  const [insured, setInsured] = React.useState(draftShipment?.insured === 1)
  const [declaredValue, setDeclaredValue] = React.useState(
    draftShipment?.declared_value_cents
      ? (draftShipment.declared_value_cents / 100).toFixed(2)
      : '',
  )
  const [contents, setContents] = React.useState(draftShipment?.contents ?? '')
  const [notes, setNotes] = React.useState(draftShipment?.notes ?? '')

  const [result, setResult] = React.useState<RateResult | null>(null)
  const [selectedRateId, setSelectedRateId] = React.useState('')
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [labelFormat, setLabelFormat] = React.useState<'pdf_letter' | 'pdf_4x6'>(
    draftShipment?.label_format === 'pdf_4x6' ? 'pdf_4x6' : 'pdf_letter',
  )
  const [error, setError] = React.useState<string | null>(null)
  const [gettingRates, setGettingRates] = React.useState(false)
  const [buying, setBuying] = React.useState(false)

  const selectedContact = availableContacts.find(
    (contact) => contact.id === contactId,
  )

  const filteredContacts = React.useMemo(() => {
    const needle = contactQuery.trim().toLowerCase()
    if (!needle) return availableContacts.slice(0, 8)
    return availableContacts
      .filter((contact) =>
        [contact.name, contact.company, contact.email, contact.city, contact.zip]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(needle)),
      )
      .slice(0, 8)
  }, [availableContacts, contactQuery])

  const selectedRate = result?.rates.find((rate) => rate.id === selectedRateId)
  const cheapestRate = result?.rates[0]

  function choosePreset(id: string) {
    setPresetId(id)
    const preset = presets.find((item) => item.id === id)
    if (preset) {
      setLengthIn(String(preset.length_in))
      setWidthIn(String(preset.width_in))
      setHeightIn(String(preset.height_in))
      setWeightOz(String(preset.weight_oz))
    }
  }

  function setContactField<K extends keyof NewContact>(key: K, value: string) {
    setNewContact((current) => ({ ...current, [key]: value }))
  }

  function chooseContact(contact: ContactRow) {
    setContactId(contact.id)
    setContactQuery(contact.name)
    setContactOpen(false)
  }

  function buildContactPayload() {
    return {
      name: newContact.name,
      company: newContact.company || null,
      email: newContact.email || null,
      phone: newContact.phone || null,
      street1: newContact.street1,
      street2: newContact.street2 || null,
      city: newContact.city,
      state: newContact.state,
      zip: newContact.zip,
      country: 'US',
    }
  }

  async function getRates(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setResult(null)
    setSelectedRateId('')

    if (!locationId) {
      setError('Choose a ship-from location.')
      return
    }
    if (recipientMode === 'existing' && !contactId) {
      setError('Choose a recipient or add a new one.')
      return
    }
    if (recipientMode === 'new') {
      const missing =
        !newContact.name ||
        !newContact.street1 ||
        !newContact.city ||
        !newContact.state ||
        !newContact.zip
      if (missing) {
        setError('Fill in the recipient name, street, city, state, and ZIP.')
        return
      }
    }

    const dims = {
      lengthIn: Number(lengthIn),
      widthIn: Number(widthIn),
      heightIn: Number(heightIn),
      weightOz: Number(weightOz),
    }
    if (
      !dims.lengthIn ||
      !dims.widthIn ||
      !dims.heightIn ||
      !dims.weightOz ||
      [dims.lengthIn, dims.widthIn, dims.heightIn, dims.weightOz].some(
        (value) => value <= 0,
      )
    ) {
      setError('Enter positive package dimensions and weight.')
      return
    }

    setGettingRates(true)
    try {
      const response = (await createRates({
        data: {
          draftId: draftShipment?.id,
          locationId,
          contactId: recipientMode === 'existing' ? contactId : undefined,
          contact:
            recipientMode === 'new' ? buildContactPayload() : undefined,
          package: {
            presetId: presetId || undefined,
            ...dims,
          },
          signatureRequired,
          insured,
          declaredValueCents:
            insured && declaredValue
              ? Math.round(Number(declaredValue) * 100)
              : undefined,
          contents: contents || undefined,
          notes: notes || undefined,
        },
      })) as RateResult

      setResult(response)
      if (!response.blocked && response.rates[0]) {
        setSelectedRateId(response.rates[0].id)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not get rates.')
    } finally {
      setGettingRates(false)
    }
  }

  async function confirmBuy() {
    if (!result?.shipmentId || !selectedRate) return
    setBuying(true)
    setError(null)
    try {
      await buyShipment({
        data: {
          shipmentId: result.shipmentId,
          rate: {
            id: selectedRate.id,
            carrier: selectedRate.carrier,
            service: selectedRate.service || 'Shipping',
            amountCents: selectedRate.amountCents,
            currency: selectedRate.currency,
            estimatedDays: selectedRate.estimatedDays ?? null,
            durationTerms: selectedRate.durationTerms ?? null,
          },
          format: labelFormat,
        },
      })
      setConfirmOpen(false)
      await router.navigate({
        to: '/shipments/$id',
        params: { id: result.shipmentId },
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not buy the label.')
      setConfirmOpen(false)
    } finally {
      setBuying(false)
    }
  }

  if (!locations.length) {
    return (
      <div>
        <PageHeader eyebrow="New shipment" title="Ship a package" />
        <Card>
          <div className="px-6 py-12 text-center">
            <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-xl bg-slate-50 text-slate-400 ring-1 ring-slate-100">
              <MapPin className="size-5" />
            </div>
            <h2 className="text-sm font-semibold text-slate-900">
              Add a ship-from location first
            </h2>
            <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-5 text-slate-500">
              Labels need an origin address. Add a warehouse or office, then come
              back to ship.
            </p>
            <Link
              to="/locations"
              className="mt-5 inline-flex h-10 items-center rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800"
            >
              <Plus className="size-4" />
              Add location
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div>
      <Link
        to="/shipments"
        className="mb-5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="size-3.5" />
        Back to shipments
      </Link>

      <PageHeader
        eyebrow="New shipment"
        title="Ship a package"
        description="Pick the recipient and package, rate every carrier at once, then confirm the cheapest label."
      />

      {draftShipment ? (
        <Alert tone="info" className="mb-5">
          Resuming draft from {formatDate(draftShipment.created_at)}. Get fresh
          rates, then confirm the label.
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error" className="mb-5">
          {error}
        </Alert>
      ) : null}

      <form onSubmit={getRates} className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                <MapPin className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-slate-900">Ship from</h2>
                <p className="text-[12px] text-slate-400">
                  Origin for this label.
                </p>
                <div className="mt-3">
                  <Select
                    value={locationId}
                    onChange={(event) => setLocationId(event.target.value)}
                  >
                    <option value="" disabled>
                      Select a location…
                    </option>
                    {locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name} — {location.city}, {location.state}
                        {location.is_default === 1 ? ' (default)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-8 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-slate-100">
                  <Package className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Recipient</h2>
                  <p className="text-[12px] text-slate-400">
                    Saved once and reused. Duplicates are merged by email or
                    address.
                  </p>
                </div>
              </div>
              <div className="flex rounded-lg border border-slate-200 p-0.5">
                <button
                  type="button"
                  onClick={() => setRecipientMode('existing')}
                  disabled={!availableContacts.length}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
                    recipientMode === 'existing'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-500 hover:text-slate-800',
                  )}
                >
                  Saved
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode('new')}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
                    recipientMode === 'new'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-500 hover:text-slate-800',
                  )}
                >
                  New
                </button>
              </div>
            </div>

            {recipientMode === 'existing' ? (
              <div className="mt-4">
                {selectedContact ? (
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/50 px-4 py-3">
                    <div>
                      <p className="text-[13.5px] font-semibold text-slate-900">
                        {selectedContact.name}
                      </p>
                      <p className="text-[12px] leading-5 text-slate-600">
                        {selectedContact.street1}
                        {selectedContact.street2
                          ? `, ${selectedContact.street2}`
                          : ''}
                        <br />
                        {selectedContact.city}, {selectedContact.state}{' '}
                        {selectedContact.zip}
                      </p>
                      {selectedContact.email ? (
                        <p className="mt-0.5 text-[11.5px] text-slate-400">
                          {selectedContact.email}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setContactId('')
                        setContactQuery('')
                        setContactOpen(true)
                      }}
                      className="flex size-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700"
                      aria-label="Change recipient"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={contactQuery}
                      onChange={(event) => {
                        setContactQuery(event.target.value)
                        setContactOpen(true)
                      }}
                      onFocus={() => setContactOpen(true)}
                      placeholder="Search name, email, city, or ZIP"
                      className="pl-9"
                      autoComplete="off"
                    />
                    {contactOpen ? (
                      <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                        {filteredContacts.length === 0 ? (
                          <p className="px-3.5 py-3 text-[12.5px] text-slate-500">
                            No matches. Switch to “New” to add this recipient.
                          </p>
                        ) : (
                          filteredContacts.map((contact) => (
                            <button
                              key={contact.id}
                              type="button"
                              onClick={() => chooseContact(contact)}
                              className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-[13px] font-medium text-slate-800">
                                  {contact.name}
                                </span>
                                <span className="block truncate text-[11.5px] text-slate-400">
                                  {contact.street1}, {contact.city}, {contact.state}
                                </span>
                              </span>
                              <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-slate-300" />
                            </button>
                          ))
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Full name">
                    <Input
                      required
                      value={newContact.name}
                      onChange={(event) => setContactField('name', event.target.value)}
                      autoComplete="name"
                    />
                  </Field>
                  <Field label="Company">
                    <Input
                      value={newContact.company}
                      onChange={(event) =>
                        setContactField('company', event.target.value)
                      }
                    />
                  </Field>
                  <Field label="Email" hint="For tracking updates.">
                    <Input
                      type="email"
                      value={newContact.email}
                      onChange={(event) =>
                        setContactField('email', event.target.value)
                      }
                      autoComplete="email"
                    />
                  </Field>
                  <Field label="Phone">
                    <Input
                      value={newContact.phone}
                      onChange={(event) =>
                        setContactField('phone', event.target.value)
                      }
                      autoComplete="tel"
                    />
                  </Field>
                </div>
                <Field label="Street address">
                  <Input
                    required
                    value={newContact.street1}
                    onChange={(event) =>
                      setContactField('street1', event.target.value)
                    }
                    autoComplete="address-line1"
                  />
                </Field>
                <Field label="Apt, suite, unit">
                  <Input
                    value={newContact.street2}
                    onChange={(event) =>
                      setContactField('street2', event.target.value)
                    }
                    autoComplete="address-line2"
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-[1.6fr_0.7fr_0.9fr]">
                  <Field label="City">
                    <Input
                      required
                      value={newContact.city}
                      onChange={(event) =>
                        setContactField('city', event.target.value)
                      }
                      autoComplete="address-level2"
                    />
                  </Field>
                  <Field label="State">
                    <Input
                      required
                      maxLength={2}
                      value={newContact.state}
                      onChange={(event) =>
                        setContactField('state', event.target.value.toUpperCase())
                      }
                      placeholder="IL"
                    />
                  </Field>
                  <Field label="ZIP">
                    <Input
                      required
                      value={newContact.zip}
                      onChange={(event) =>
                        setContactField('zip', event.target.value)
                      }
                      placeholder="60601"
                    />
                  </Field>
                </div>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-8 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-slate-100">
                <Package className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-slate-900">Package</h2>
                <p className="text-[12px] text-slate-400">
                  Presets are saved automatically as you ship.
                </p>

                <div className="mt-3 space-y-3">
                  <Field label="Preset">
                    <Select
                      value={presetId}
                      onChange={(event) => choosePreset(event.target.value)}
                    >
                      <option value="">Custom size</option>
                      {presets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name} · {preset.weight_oz} oz
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field label="Length (in)">
                      <Input
                        type="number"
                        min="0.1"
                        step="0.1"
                        required
                        value={lengthIn}
                        onChange={(event) => {
                          setPresetId('')
                          setLengthIn(event.target.value)
                        }}
                      />
                    </Field>
                    <Field label="Width (in)">
                      <Input
                        type="number"
                        min="0.1"
                        step="0.1"
                        required
                        value={widthIn}
                        onChange={(event) => {
                          setPresetId('')
                          setWidthIn(event.target.value)
                        }}
                      />
                    </Field>
                    <Field label="Height (in)">
                      <Input
                        type="number"
                        min="0.1"
                        step="0.1"
                        required
                        value={heightIn}
                        onChange={(event) => {
                          setPresetId('')
                          setHeightIn(event.target.value)
                        }}
                      />
                    </Field>
                    <Field label="Weight (oz)">
                      <Input
                        type="number"
                        min="0.1"
                        step="0.1"
                        required
                        value={weightOz}
                        onChange={(event) => {
                          setPresetId('')
                          setWeightOz(event.target.value)
                        }}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Options</h2>
            <div className="mt-3 space-y-3">
              <label className="flex items-center gap-2.5 text-[13px] text-slate-600">
                <input
                  type="checkbox"
                  checked={signatureRequired}
                  onChange={(event) => setSignatureRequired(event.target.checked)}
                  className="size-4 rounded border-slate-300 accent-teal-700"
                />
                Require signature on delivery
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2.5 text-[13px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={insured}
                    onChange={(event) => setInsured(event.target.checked)}
                    className="size-4 rounded border-slate-300 accent-teal-700"
                  />
                  Insure this shipment
                </label>
                {insured ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] text-slate-500">Value</span>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-400">
                        $
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={declaredValue}
                        onChange={(event) => setDeclaredValue(event.target.value)}
                        placeholder="100.00"
                        className="h-9 w-32 pl-7"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contents">
                  <Input
                    value={contents}
                    onChange={(event) => setContents(event.target.value)}
                    placeholder="Merchandise"
                  />
                </Field>
                <Field label="Reference / notes">
                  <Input
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Order #1024"
                  />
                </Field>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-5 xl:sticky xl:top-6 xl:self-start">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Rates</h2>
              {result?.mock ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-amber-700 ring-1 ring-amber-100">
                  Test mode
                </span>
              ) : null}
            </div>

            {!result ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-3.5 py-6 text-center text-[12.5px] leading-5 text-slate-500">
                Fill in the recipient and package, then get rates. The cheapest
                option is selected automatically.
              </p>
            ) : result.blocked ? (
              <div className="mt-3 space-y-3">
                <Alert tone="error">
                  <p className="font-medium">The address needs attention.</p>
                  {result.validation.messages.length ? (
                    <ul className="mt-1 list-disc pl-4">
                      {result.validation.messages.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  ) : null}
                </Alert>
                <p className="text-[12px] text-slate-500">
                  Fix the address above and try again.
                </p>
              </div>
            ) : result.rates.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-3.5 py-6 text-center text-[12.5px] text-slate-500">
                No rates came back. Double-check the package and addresses.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {result.rates.map((rate, index) => {
                  const isCheapest = index === 0
                  const isSelected = rate.id === selectedRateId
                  return (
                    <button
                      key={rate.id}
                      type="button"
                      onClick={() => setSelectedRateId(rate.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors',
                        isSelected
                          ? 'border-teal-300 bg-teal-50/50 ring-2 ring-teal-600/10'
                          : 'border-slate-150 border-slate-200 bg-white hover:bg-slate-50',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            'flex size-4 shrink-0 items-center justify-center rounded-full border',
                            isSelected
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-slate-300 bg-white',
                          )}
                        >
                          {isSelected ? <Check className="size-2.5" strokeWidth={3} /> : null}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-800">
                            {rate.carrier}
                            {isCheapest ? (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-emerald-700">
                                Best
                              </span>
                            ) : null}
                          </span>
                          <span className="block truncate text-[11.5px] text-slate-400">
                            {rate.service}
                            {rate.durationTerms ? ` · ${rate.durationTerms}` : ''}
                          </span>
                        </span>
                      </span>
                      <span className="text-[13.5px] font-semibold tabular text-slate-900">
                        {money(rate.amountCents, rate.currency)}
                      </span>
                    </button>
                  )
                })}

                {result.messages.length ? (
                  <p className="pt-1 text-[11.5px] text-slate-400">
                    {result.messages.join(' ')}
                  </p>
                ) : null}
              </div>
            )}

            <div className="mt-4 space-y-2">
              <Button
                type="submit"
                variant={result && !result.blocked ? 'secondary' : 'primary'}
                className="w-full"
                loading={gettingRates}
              >
                {result ? 'Refresh rates' : 'Get rates'}
                {!gettingRates ? <ArrowRight className="size-4" /> : null}
              </Button>
              {result && !result.blocked && result.rates.length ? (
                <Button
                  type="button"
                  className="w-full"
                  disabled={!selectedRate}
                  onClick={() => setConfirmOpen(true)}
                >
                  Buy {selectedRate ? money(selectedRate.amountCents, selectedRate.currency) : 'label'}
                </Button>
              ) : null}
            </div>
          </Card>

          <div className="rounded-xl border border-slate-200/80 bg-white/60 px-4 py-3 text-[11.5px] leading-5 text-slate-500">
            <p className="font-medium text-slate-600">Nothing is bought until you confirm.</p>
            <p>You will see the exact carrier, service, and price first.</p>
          </div>
        </div>
      </form>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Buy this label?"
        description="The label is purchased immediately and cannot be un-bought, though admins can void it."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={confirmBuy} loading={buying}>
              Buy label
            </Button>
          </>
        }
      >
        {selectedRate ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <div>
                <p className="text-[13.5px] font-semibold text-slate-900">
                  {selectedRate.carrier} · {selectedRate.service}
                </p>
                <p className="text-[11.5px] text-slate-500">
                  {selectedRate.durationTerms ?? 'Transit time varies'}
                </p>
              </div>
              <p className="text-[18px] font-semibold tabular text-slate-900">
                {money(selectedRate.amountCents, selectedRate.currency)}
              </p>
            </div>
            <Field label="Label size" htmlFor="label-format">
              <Select
                id="label-format"
                value={labelFormat}
                onChange={(event) =>
                  setLabelFormat(
                    event.target.value === 'pdf_4x6' ? 'pdf_4x6' : 'pdf_letter',
                  )
                }
              >
                <option value="pdf_letter">8.5 × 11 sheet</option>
                <option value="pdf_4x6">4 × 6 thermal label</option>
              </Select>
            </Field>
            <dl className="space-y-1.5 text-[12.5px]">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Ship to</dt>
                <dd className="text-right font-medium text-slate-800">
                  {selectedContact?.name ?? newContact.name}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Destination</dt>
                <dd className="text-right text-slate-700">
                  {selectedContact
                    ? `${selectedContact.city}, ${selectedContact.state} ${selectedContact.zip}`
                    : `${newContact.city}, ${newContact.state} ${newContact.zip}`}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Package</dt>
                <dd className="text-right text-slate-700">
                  {lengthIn}×{widthIn}×{heightIn} in · {weightOz} oz
                </dd>
              </div>
              {selectedRate.id !== cheapestRate?.id ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Difference</dt>
                  <dd className="text-right font-medium text-amber-700">
                    +{money(selectedRate.amountCents - (cheapestRate?.amountCents ?? 0))}{' '}
                    vs cheapest
                  </dd>
                </div>
              ) : null}
            </dl>
            <Label>This charges the connected Shippo account.</Label>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
