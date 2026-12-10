import * as React from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import {
  LayoutDashboard,
  PackagePlus,
  PackageSearch,
  ClipboardList,
  Contact as ContactIcon,
  MapPin,
  Settings,
  Users,
  ScrollText,
  LogOut,
  Menu,
  X,
  Package,
} from 'lucide-react'
import { cn } from '~/lib/utils'
import { Avatar } from './ui'
import { logout } from '~/api/auth'

type NavItem = {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  exact?: boolean
}

const workspace: Array<NavItem> = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { to: '/ship/new', label: 'New shipment', icon: PackagePlus },
  { to: '/shipments', label: 'Shipments', icon: PackageSearch },
  { to: '/manifests', label: 'Manifests', icon: ClipboardList },
  { to: '/contacts', label: 'Contacts', icon: ContactIcon },
]

const setup: Array<NavItem> = [
  { to: '/locations', label: 'Locations', icon: MapPin },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const admin: Array<NavItem> = [
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText },
]

export type ShellUser = {
  id: string
  email: string
  name: string
  role: 'admin' | 'operator'
}

export function AppShell({
  user,
  children,
}: {
  user: ShellUser
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const router = useRouter()
  const [signingOut, setSigningOut] = React.useState(false)

  async function signOut() {
    setSigningOut(true)
    try {
      await logout()
      await router.navigate({ to: '/login' })
      await router.invalidate()
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-[#f6f7f9]/90 px-4 backdrop-blur lg:hidden">
        <Link to="/" className="flex items-center gap-2">
          <BrandMark className="size-8" />
          <span className="text-[15px] font-semibold tracking-tight">Shipp</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex size-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/60"
          aria-label="Open navigation"
        >
          <Menu className="size-5" />
        </button>
      </header>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-slate-900/25 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white shadow-2xl">
            <div className="flex h-14 items-center justify-between px-4">
              <Link
                to="/"
                className="flex items-center gap-2"
                onClick={() => setOpen(false)}
              >
                <BrandMark className="size-8" />
                <span className="text-[15px] font-semibold tracking-tight">Shipp</span>
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close navigation"
              >
                <X className="size-5" />
              </button>
            </div>
            <SidebarNav
              role={user.role}
              onNavigate={() => setOpen(false)}
            />
            <SidebarUser
              user={user}
              signingOut={signingOut}
              onSignOut={signOut}
            />
          </div>
        </div>
      ) : null}

      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200/80 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <BrandMark />
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight">Shipp</div>
            <div className="text-[11px] text-slate-400">Shipping desk</div>
          </div>
        </div>
        <SidebarNav role={user.role} />
        <SidebarUser user={user} signingOut={signingOut} onSignOut={signOut} />
      </aside>

      <main className="lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
          {children}
        </div>
      </main>
    </div>
  )
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm',
        className,
      )}
    >
      <Package className="size-[18px]" strokeWidth={2.2} />
    </span>
  )
}

function SidebarNav({
  role,
  onNavigate,
}: {
  role: 'admin' | 'operator'
  onNavigate?: () => void
}) {
  return (
    <nav className="flex-1 overflow-y-auto px-3 pb-4" data-slot="scroll">
      <NavGroup label="Workspace" items={workspace} onNavigate={onNavigate} />
      <NavGroup label="Setup" items={setup} onNavigate={onNavigate} />
      {role === 'admin' ? (
        <NavGroup label="Admin" items={admin} onNavigate={onNavigate} />
      ) : null}
      <div className="mt-6 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-3">
        <p className="text-[11px] font-medium leading-4 text-slate-500">
          Every shipment saves its contact, package, and tracking automatically.
        </p>
      </div>
    </nav>
  )
}

function NavGroup({
  label,
  items,
  onNavigate,
}: {
  label: string
  items: Array<NavItem>
  onNavigate?: () => void
}) {
  return (
    <div className="mt-5 first:mt-1">
      <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
        {label}
      </p>
      <div className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              activeOptions={{ exact: item.exact }}
              className="group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              activeProps={{
                className:
                  'bg-slate-100 text-slate-900 [&_svg]:text-teal-700',
              }}
            >
              <Icon className="size-[17px] text-slate-400 transition-colors group-hover:text-slate-600" />
              {item.label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function SidebarUser({
  user,
  signingOut,
  onSignOut,
}: {
  user: ShellUser
  signingOut: boolean
  onSignOut: () => void
}) {
  return (
    <div className="border-t border-slate-200/80 p-3">
      <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5">
        <Avatar name={user.name} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-slate-900">
            {user.name}
          </div>
          <div className="truncate text-[11px] text-slate-400">
            {user.role === 'admin' ? 'Admin' : 'Operator'} · {user.email}
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          title="Sign out"
          className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
        >
          <LogOut className="size-4" />
          <span className="sr-only">Sign out</span>
        </button>
      </div>
    </div>
  )
}
