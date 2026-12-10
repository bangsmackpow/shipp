import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  Archive,
  ArrowRightLeft,
  Contact as ContactIcon,
  Pencil,
  Plus,
  Search,
  Upload,
} from 'lucide-react'
import { archiveContact, listContacts, mergeContacts, type ContactRow } from '~/api/contacts'
import { ContactForm } from '~/components/contact-form'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  buttonVariants,
} from '~/components/ui'
import { cn, formatDay } from '~/lib/utils'

export const Route = createFileRoute('/_app/contacts/')({
  loader: () => listContacts({ data: { query: '', limit: 100 } }),
  component: ContactsPage,
})

function ContactsPage() {
  const contacts = Route.useLoaderData()
  const router = useRouter()
  const [query, setQuery] = React.useState('')
  const [editing, setEditing] = React.useState<ContactRow | 'new' | null>(null)
  const [merging, setMerging] = React.useState(false)
  const [primaryId, setPrimaryId] = React.useState('')
  const [duplicateId, setDuplicateId] = React.useState('')
  const [mergeError, setMergeError] = React.useState<string | null>(null)
  const [working, setWorking] = React.useState(false)

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return contacts
    return contacts.filter((contact) =>
      [
        contact.name,
        contact.company,
        contact.email,
        contact.city,
        contact.state,
        contact.zip,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(needle)),
    )
  }, [contacts, query])

  async function refresh() {
    setEditing(null)
    setMerging(false)
    await router.invalidate()
  }

  async function archive(contact: ContactRow) {
    if (!window.confirm(`Archive ${contact.name}? Existing shipments keep their records.`)) {
      return
    }
    await archiveContact({ data: { id: contact.id } })
    await router.invalidate()
  }

  async function merge() {
    setMergeError(null)
    if (!primaryId || !duplicateId) {
      setMergeError('Choose both contacts.')
      return
    }
    setWorking(true)
    try {
      await mergeContacts({ data: { primaryId, duplicateId } })
      setPrimaryId('')
      setDuplicateId('')
      await refresh()
    } catch (cause) {
      setMergeError(cause instanceof Error ? cause.message : 'Could not merge contacts.')
    } finally {
      setWorking(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Directory"
        title="Contacts"
        description="Recipients are saved once and reused. Addresses are matched by email, then by normalized address."
        actions={
          <>
            <Link to="/contacts/import" className={cn(buttonVariants({ variant: 'secondary' }))}>
              <Upload className="size-4" />
              Import CSV
            </Link>
            <Button variant="secondary" onClick={() => setMerging(true)} disabled={contacts.length < 2}>
              <ArrowRightLeft className="size-4" />
              Merge
            </Button>
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" />
              New contact
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email, city, ZIP"
              className="pl-9"
            />
          </div>
          <p className="text-[12px] text-slate-400">
            {filtered.length} of {contacts.length} contacts
          </p>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<ContactIcon className="size-5" />}
            title={contacts.length ? 'No matches' : 'No contacts yet'}
            description={
              contacts.length
                ? 'Try a different search, or create the recipient now.'
                : 'Add a recipient here or let the ship form save one automatically.'
            }
            action={
              <Button onClick={() => setEditing('new')}>
                <Plus className="size-4" />
                Add contact
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-[0.08em] text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Contact</th>
                  <th className="px-4 py-2.5 font-medium">Reach</th>
                  <th className="px-4 py-2.5 font-medium">Destination</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((contact) => (
                  <tr key={contact.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/50">
                    <td className="px-4 py-3.5">
                      <p className="text-[13.5px] font-medium text-slate-900">{contact.name}</p>
                      <p className="text-[11.5px] text-slate-400">{contact.company ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-[12.5px] text-slate-700">{contact.email ?? 'No email'}</p>
                      <p className="text-[11.5px] text-slate-400">{contact.phone ?? ''}</p>
                    </td>
                    <td className="px-4 py-3.5 text-[12.5px] text-slate-600">
                      {contact.city}, {contact.state} {contact.zip}
                    </td>
                    <td className="px-4 py-3.5 text-[12px] text-slate-400">
                      {formatDay(contact.updated_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(contact)}
                          className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Edit contact"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => archive(contact)}
                          className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Archive contact"
                        >
                          <Archive className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New contact' : 'Edit contact'}
        description="Saving an existing email or address updates that record instead of creating a duplicate."
        size="lg"
      >
        <ContactForm
          key={editing === 'new' ? 'new' : editing?.id ?? 'empty'}
          contact={editing === 'new' ? null : editing}
          onSaved={refresh}
          onCancel={() => setEditing(null)}
        />
      </Modal>

      <Modal
        open={merging}
        onClose={() => setMerging(false)}
        title="Merge contacts"
        description="Shipments move to the kept contact. The other record is archived."
        footer={
          <>
            <Button variant="ghost" onClick={() => setMerging(false)}>
              Cancel
            </Button>
            <Button onClick={merge} loading={working}>
              Merge contacts
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {mergeError ? <Alert tone="error">{mergeError}</Alert> : null}
          <Field label="Keep this contact">
            <Select value={primaryId} onChange={(event) => setPrimaryId(event.target.value)}>
              <option value="">Choose…</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name} · {contact.email ?? `${contact.city}, ${contact.state}`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Merge and archive this contact">
            <Select value={duplicateId} onChange={(event) => setDuplicateId(event.target.value)}>
              <option value="">Choose…</option>
              {contacts
                .filter((contact) => contact.id !== primaryId)
                .map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.name} · {contact.email ?? `${contact.city}, ${contact.state}`}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  )
}
