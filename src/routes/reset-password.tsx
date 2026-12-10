import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { requestPasswordReset, resetPassword } from '~/api/auth'
import { AuthShell } from '~/components/auth-shell'
import { Alert, Button, Field, Input } from '~/components/ui'

export const Route = createFileRoute('/reset-password')({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const { token } = Route.useSearch()
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [sent, setSent] = React.useState(false)
  const [done, setDone] = React.useState(false)
  const [loading, setLoading] = React.useState(false)

  async function onRequest(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await requestPasswordReset({ data: { email } })
      setSent(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send the reset email.')
    } finally {
      setLoading(false)
    }
  }

  async function onReset(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      await resetPassword({ data: { token, password } })
      setDone(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reset the password.')
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <AuthShell
        title="Password updated"
        subtitle="You can now sign in with your new password."
        footer={
          <p className="text-center text-[12.5px] text-slate-400">
            <Link to="/login" className="font-medium text-teal-700 hover:underline">
              Back to sign in
            </Link>
          </p>
        }
      >
        <Alert tone="success">Your password has been changed.</Alert>
      </AuthShell>
    )
  }

  if (sent) {
    return (
      <AuthShell
        title="Check your email"
        subtitle="If that address has an account, a reset link is on its way."
        footer={
          <p className="text-center text-[12.5px] text-slate-400">
            <Link to="/login" className="font-medium text-teal-700 hover:underline">
              Back to sign in
            </Link>
          </p>
        }
      >
        <Alert tone="info">
          The link expires in 24 hours. Check spam if it does not arrive.
        </Alert>
      </AuthShell>
    )
  }

  if (token) {
    return (
      <AuthShell title="Choose a new password" subtitle="Use at least 10 characters.">
        <form onSubmit={onReset} className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Field label="New password" htmlFor="password">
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
            Update password
          </Button>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send a reset link."
      footer={
        <p className="text-center text-[12.5px] text-slate-400">
          <Link to="/login" className="font-medium text-teal-700 hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={onRequest} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Send reset link
        </Button>
      </form>
    </AuthShell>
  )
}
