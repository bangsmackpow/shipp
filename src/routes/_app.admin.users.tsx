import * as React from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { Copy, Mail, Plus, UserX } from 'lucide-react'
import { createInvite, listUsers, updateUser } from '~/api/auth'
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
} from '~/components/ui'
import { formatDay, formatDate } from '~/lib/utils'

export const Route = createFileRoute('/_app/admin/users')({
  loader: () => listUsers(),
  component: UsersPage,
})

function UsersPage() {
  const data = Route.useLoaderData()
  const router = useRouter()
  const [inviting, setInviting] = React.useState(false)
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [role, setRole] = React.useState<'admin' | 'operator'>('operator')
  const [error, setError] = React.useState<string | null>(null)
  const [working, setWorking] = React.useState(false)
  const [inviteLink, setInviteLink] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)

  async function invite(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setInviteLink(null)
    setWorking(true)
    try {
      const result = await createInvite({ data: { name, email, role } })
      setInviteLink(result.inviteUrl)
      setName('')
      setEmail('')
      setRole('operator')
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the invite.')
    } finally {
      setWorking(false)
    }
  }

  async function changeRole(id: string, next: 'admin' | 'operator') {
    try {
      await updateUser({ data: { id, role: next } })
      await router.invalidate()
    } catch (cause) {
      window.alert(cause instanceof Error ? cause.message : 'Could not update the user.')
    }
  }

  async function toggleStatus(id: string, status: 'active' | 'disabled') {
    try {
      await updateUser({ data: { id, status } })
      await router.invalidate()
    } catch (cause) {
      window.alert(cause instanceof Error ? cause.message : 'Could not update the user.')
    }
  }

  async function copyLink() {
    if (!inviteLink) return
    await navigator.clipboard.writeText(inviteLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Users"
        description="Invite-only accounts. Admins manage users, settings, and label voids."
        actions={
          <Button
            onClick={() => {
              setInviting(true)
              setInviteLink(null)
              setError(null)
            }}
          >
            <Plus className="size-4" />
            Invite user
          </Button>
        }
      />

      <Card className="mb-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Team</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] uppercase tracking-[0.08em] text-slate-400">
                <th className="px-5 py-2.5 font-medium">User</th>
                <th className="px-5 py-2.5 font-medium">Role</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 font-medium">Last login</th>
                <th className="px-5 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((user) => (
                <tr key={user.id} className="border-b border-slate-50 last:border-0">
                  <td className="px-5 py-3.5">
                    <p className="text-[13.5px] font-medium text-slate-900">{user.name}</p>
                    <p className="text-[11.5px] text-slate-400">{user.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <Select
                      value={user.role}
                      onChange={(event) => changeRole(user.id, event.target.value as 'admin' | 'operator')}
                      className="h-8 w-28 text-[12.5px]"
                    >
                      <option value="operator">Operator</option>
                      <option value="admin">Admin</option>
                    </Select>
                  </td>
                  <td className="px-5 py-3.5">
                    <Badge
                      className={
                        user.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                          : 'bg-slate-100 text-slate-500 ring-slate-200'
                      }
                    >
                      {user.status === 'active' ? 'Active' : 'Disabled'}
                    </Badge>
                  </td>
                  <td className="px-5 py-3.5 text-[12px] text-slate-500">
                    {user.last_login_at ? formatDate(user.last_login_at) : 'Never'}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          toggleStatus(user.id, user.status === 'active' ? 'disabled' : 'active')
                        }
                      >
                        <UserX className="size-3.5" />
                        {user.status === 'active' ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Pending invites</h2>
          <p className="mt-0.5 text-[12px] text-slate-400">
            Invites expire after 7 days. The email is sent through Cloudflare Email Sending.
          </p>
        </div>
        {data.invites.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-slate-500">No pending invites.</p>
        ) : (
          <ul className="divide-y divide-slate-50">
            {data.invites.map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div>
                  <p className="text-[13px] font-medium text-slate-800">{invite.email}</p>
                  <p className="text-[11.5px] text-slate-400">
                    {invite.role === 'admin' ? 'Admin' : 'Operator'} · expires {formatDay(invite.expires_at)}
                  </p>
                </div>
                <Mail className="size-4 text-slate-300" />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={inviting}
        onClose={() => setInviting(false)}
        title="Invite a user"
        description="They receive a link to choose a password and join the desk."
      >
        <form onSubmit={invite} className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}
          {inviteLink ? (
            <Alert tone="success">
              <p className="font-medium">Invite created.</p>
              <p className="mt-1 text-[12px]">
                The email is queued. You can also copy the link:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-white/70 px-2 py-1.5 font-mono text-[11px]">
                  {inviteLink}
                </code>
                <Button type="button" variant="secondary" size="sm" onClick={copyLink}>
                  <Copy className="size-3.5" />
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </Alert>
          ) : null}
          <Field label="Name">
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field label="Role">
            <Select value={role} onChange={(event) => setRole(event.target.value as 'admin' | 'operator')}>
              <option value="operator">Operator — ship and track</option>
              <option value="admin">Admin — full access</option>
            </Select>
          </Field>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setInviting(false)}>
              Close
            </Button>
            <Button type="submit" loading={working}>
              Send invite
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
