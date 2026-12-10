import * as React from 'react'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { needsSetup, setupAdmin } from '~/api/auth'
import { AuthShell } from '~/components/auth-shell'
import { Alert, Button, Field, Input } from '~/components/ui'

export const Route = createFileRoute('/setup')({
  loader: async () => {
    if (!(await needsSetup())) throw redirect({ to: '/login' })
    return null
  },
  component: SetupPage,
})

function SetupPage() {
  const router = useRouter()
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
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
      await setupAdmin({ data: { name, email, password } })
      await router.navigate({ to: '/' })
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the account.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Set up Shipp"
      subtitle="Create the first admin account. This screen disappears once an account exists."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Your name" htmlFor="name">
          <Input
            id="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Alex Morgan"
            autoComplete="name"
          />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
            autoComplete="email"
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint="At least 10 characters."
        >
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
          Create admin account
        </Button>
      </form>
    </AuthShell>
  )
}
