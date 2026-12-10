import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import Papa from 'papaparse'
import { ArrowLeft, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { importContacts } from '~/api/contacts'
import {
  Alert,
  Button,
  Card,
  PageHeader,
  buttonVariants,
} from '~/components/ui'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/_app/contacts/import')({
  component: ImportContactsPage,
})

type CanonicalField =
  | 'name'
  | 'company'
  | 'email'
  | 'phone'
  | 'street1'
  | 'street2'
  | 'city'
  | 'state'
  | 'zip'
  | 'country'

const FIELD_LABELS: Record<CanonicalField, string> = {
  name: 'Name',
  company: 'Company',
  email: 'Email',
  phone: 'Phone',
  street1: 'Street 1',
  street2: 'Street 2',
  city: 'City',
  state: 'State',
  zip: 'ZIP',
  country: 'Country',
}

const REQUIRED: Array<CanonicalField> = ['name', 'street1', 'city', 'state', 'zip']

const ALIASES: Record<CanonicalField, Array<string>> = {
  name: ['name', 'full name', 'fullname', 'recipient', 'customer', 'customer name', 'contact'],
  company: ['company', 'organization', 'business', 'company name'],
  email: ['email', 'e-mail', 'email address', 'e mail'],
  phone: ['phone', 'telephone', 'tel', 'phone number', 'mobile'],
  street1: ['street1', 'street 1', 'address', 'address1', 'address 1', 'street', 'address line 1'],
  street2: ['street2', 'street 2', 'address2', 'address 2', 'apt', 'suite', 'unit', 'address line 2'],
  city: ['city', 'town'],
  state: ['state', 'province', 'region', 'state code'],
  zip: ['zip', 'zipcode', 'zip code', 'postal code', 'postalcode', 'postal'],
  country: ['country', 'country code'],
}

type MappedRow = {
  name: string
  company: string
  email: string
  phone: string
  street1: string
  street2: string
  city: string
  state: string
  zip: string
  country: string
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
}

function buildMapping(headers: Array<string>) {
  const mapping: Partial<Record<CanonicalField, string>> = {}
  for (const field of Object.keys(ALIASES) as Array<CanonicalField>) {
    const match = headers.find((header) =>
      ALIASES[field].includes(normalizeHeader(header)),
    )
    if (match) mapping[field] = match
  }
  return mapping
}

function mapRow(
  row: Record<string, string>,
  mapping: Partial<Record<CanonicalField, string>>,
): MappedRow {
  const get = (field: CanonicalField) => {
    const header = mapping[field]
    return header ? String(row[header] ?? '').trim() : ''
  }
  return {
    name: get('name'),
    company: get('company'),
    email: get('email').toLowerCase(),
    phone: get('phone'),
    street1: get('street1'),
    street2: get('street2'),
    city: get('city'),
    state: get('state').toUpperCase().slice(0, 2),
    zip: get('zip'),
    country: get('country').toUpperCase() || 'US',
  }
}

function missingFields(mapping: Partial<Record<CanonicalField, string>>) {
  return REQUIRED.filter((field) => !mapping[field])
}

export function ImportContactsPage() {
  const [fileName, setFileName] = React.useState('')
  const [headers, setHeaders] = React.useState<Array<string>>([])
  const [rawRows, setRawRows] = React.useState<Array<Record<string, string>>>([])
  const [mapping, setMapping] = React.useState<Partial<Record<CanonicalField, string>>>({})
  const [result, setResult] = React.useState<{
    created: number
    updated: number
    errors: Array<{ row: number; message: string }>
  } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [importing, setImporting] = React.useState(false)

  const mapped = React.useMemo(
    () => rawRows.map((row) => mapRow(row, mapping)).filter((row) => row.name || row.street1),
    [rawRows, mapping],
  )
  const invalidRows = mapped.filter(
    (row) => !row.name || !row.street1 || !row.city || !row.state || !row.zip,
  )
  const missing = missingFields(mapping)

  function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setResult(null)
    setFileName(file.name)
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header) => header.trim(),
      complete: (results) => {
        const fields = results.meta.fields ?? []
        setHeaders(fields)
        setMapping(buildMapping(fields))
        setRawRows(results.data)
      },
      error: (cause) => {
        setError(cause.message)
      },
    })
  }

  async function runImport() {
    setError(null)
    setResult(null)
    const rows = mapped.filter(
      (row) => row.name && row.street1 && row.city && row.state && row.zip,
    )
    if (!rows.length) {
      setError('No valid rows found. Check the column mapping.')
      return
    }
    setImporting(true)
    try {
      const response = await importContacts({ data: { rows } })
      setResult(response)
      await new Promise((resolve) => setTimeout(resolve, 50))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Import failed.')
    } finally {
      setImporting(false)
    }
  }

  function downloadTemplate() {
    const csv =
      'name,company,email,phone,street1,street2,city,state,zip,country\n' +
      'Jane Doe,Acme, jane@example.com,555-0100,123 Main St,Apt 4,Chicago,IL,60601,US\n'
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'shipp-contacts-template.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <Link
        to="/contacts"
        className="mb-5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="size-3.5" />
        Back to contacts
      </Link>

      <PageHeader
        eyebrow="Directory"
        title="Import contacts"
        description="Upload a CSV. Rows are matched by email, then by normalized address, so repeat imports update instead of duplicating."
        actions={
          <Button variant="secondary" onClick={downloadTemplate}>
            <Download className="size-4" />
            CSV template
          </Button>
        }
      />

      {error ? <Alert tone="error" className="mb-5">{error}</Alert> : null}

      {result ? (
        <Alert tone={result.errors.length ? 'warning' : 'success'} className="mb-5">
          <p className="font-medium">
            Imported {result.created} new and updated {result.updated} existing contacts.
          </p>
          {result.errors.length ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-4">
              {result.errors.slice(0, 5).map((item) => (
                <li key={item.row}>
                  Row {item.row}: {item.message}
                </li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      <Card className="mb-5 p-5">
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-10 text-center">
          <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-white text-teal-700 ring-1 ring-slate-200">
            <FileSpreadsheet className="size-5" />
          </span>
          <p className="text-sm font-medium text-slate-800">
            {fileName || 'Choose a CSV file'}
          </p>
          <p className="mt-1 text-[12px] text-slate-400">
            Headers are detected automatically. Max 2,000 rows per import.
          </p>
          <label className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'mt-4 cursor-pointer')}>
            <Upload className="size-3.5" />
            Select file
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => onFile(event.target.files?.[0])}
            />
          </label>
        </div>

        {headers.length ? (
          <div className="mt-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">
              Detected columns
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(FIELD_LABELS) as Array<CanonicalField>).map((field) => {
                const source = mapping[field]
                const required = REQUIRED.includes(field)
                return (
                  <span
                    key={field}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px]',
                      source
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : required
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-white text-slate-400',
                    )}
                  >
                    <span className="font-medium">{FIELD_LABELS[field]}</span>
                    <span className="opacity-70">
                      {source ? `← ${source}` : required ? 'missing' : 'optional'}
                    </span>
                  </span>
                )
              })}
            </div>
            {missing.length ? (
              <p className="mt-3 text-[12px] text-rose-600">
                Required columns missing: {missing.map((field) => FIELD_LABELS[field]).join(', ')}.
              </p>
            ) : null}
          </div>
        ) : null}
      </Card>

      {mapped.length ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Preview</h2>
              <p className="mt-0.5 text-[12px] text-slate-400">
                {mapped.length} rows · {invalidRows.length} incomplete
              </p>
            </div>
            <Button onClick={runImport} loading={importing} disabled={missing.length > 0}>
              Import {mapped.length - invalidRows.length} contacts
            </Button>
          </div>
          <div className="max-h-[420px] overflow-auto" data-slot="scroll">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-[0.08em] text-slate-400">
                  <th className="px-5 py-2.5 font-medium">Name</th>
                  <th className="px-5 py-2.5 font-medium">Email</th>
                  <th className="px-5 py-2.5 font-medium">Address</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {mapped.slice(0, 50).map((row, index) => {
                  const invalid = !row.name || !row.street1 || !row.city || !row.state || !row.zip
                  return (
                    <tr key={index} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-2.5 text-[12.5px] text-slate-800">{row.name || '—'}</td>
                      <td className="px-5 py-2.5 text-[12.5px] text-slate-600">{row.email || '—'}</td>
                      <td className="px-5 py-2.5 text-[12.5px] text-slate-600">
                        {row.street1 ? `${row.street1}, ${row.city}, ${row.state} ${row.zip}` : '—'}
                      </td>
                      <td className="px-5 py-2.5">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px] font-medium',
                            invalid ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700',
                          )}
                        >
                          {invalid ? 'Incomplete' : 'Ready'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {mapped.length > 50 ? (
            <p className="border-t border-slate-100 px-5 py-3 text-[11.5px] text-slate-400">
              Showing the first 50 rows. All {mapped.length} will be imported.
            </p>
          ) : null}
        </Card>
      ) : null}
    </div>
  )
}
