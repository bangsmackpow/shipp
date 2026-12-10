import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { getSession } from '~/api/auth'
import { AppShell } from '~/components/app-shell'

export const Route = createFileRoute('/_app')({
  beforeLoad: async () => {
    const user = await getSession()
    if (!user) throw redirect({ to: '/login' })
    return { user }
  },
  component: AppLayout,
})

function AppLayout() {
  const { user } = Route.useRouteContext()
  return (
    <AppShell user={user}>
      <Outlet />
    </AppShell>
  )
}
