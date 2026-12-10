import * as React from 'react'
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { login, needsSetup, getSession } from '~/api/auth'
import { AuthShell } from '~/components/auth-shell'
import { Alert, Button, Field, Input } from '~/components/ui'

export const Route = createFileRoute('/login')({
  loader: async () => {
    if (await needsSetup()) throw redirect({ to: '/setup' })
    const user = await getSession()
    if (user) throw redirect({ to: '/' })
    return null
  },
  component: LoginPage,
})

function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(false)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await login({ data: { email, password } })
      await router.navigate({ to: '/' })
      await router.invalidate()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign in.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to rate, ship, and track."
      footer={
        <p className="text-center text-[12.5px] text-slate-400">
          Need an account? Ask an admin for an invite.
        </p>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
          />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••••"
          />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Sign in
        </Button>
        <div className="text-center">
          <Link
            to="/reset-password"
            search={{ token: '' }}
            className="text-[12.5px] font-medium text-teal-700 hover:underline"
          >
            Forgot your password?
          </Link>
        </div>
      </form>
    </AuthShell>
  )
}
