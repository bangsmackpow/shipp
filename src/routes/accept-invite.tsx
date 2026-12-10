import * as React from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { acceptInvite, getInvite } from '~/api/auth'
import { AuthShell } from '~/components/auth-shell'
import { Alert, Button, Field, Input } from '~/components/ui'

export const Route = createFileRoute('/accept-invite')({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ deps }) => {
    if (!deps.token) return null
    return getInvite({ data: { token: deps.token } })
  },
  component: AcceptInvitePage,
})

function AcceptInvitePage() {
  const { token } = Route.useSearch()
  const invite = Route.useLoaderData()
  const router = useRouter()
  const [name, setName] = React.useState(invite?.name || '')
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(false)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      await acceptInvite({ data: { token, name, password } })
      await router.navigate({ to: '/' })
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not accept the invite.')
    } finally {
      setLoading(false)
    }
  }

  if (!invite) {
    return (
      <AuthShell
        title="Invite not valid"
        subtitle="This invite may have expired or already been used."
        footer={
          <p className="text-center text-[12.5px] text-slate-400">
            <Link to="/login" className="font-medium text-teal-700 hover:underline">
              Back to sign in
            </Link>
          </p>
        }
      >
        <Alert tone="warning">
          Ask an admin to send a new invite from Settings → Users.
        </Alert>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Set up your account"
      subtitle={`You were invited as ${invite.email}.`}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Your name" htmlFor="name">
          <Input
            id="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 10 characters.">
          <Input
            id="password"
            type="password"
            required
            minLength={10}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input
            id="confirm"
            type="password"
            required
            minLength={10}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Finish setup
        </Button>
      </form>
    </AuthShell>
  )
}
