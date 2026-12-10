import * as React from 'react'
import { Check, Package } from 'lucide-react'

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#0b1220] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-teal-500/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-sky-500/10 blur-3xl"
        />

        <div className="relative flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-teal-500/15 text-teal-300 ring-1 ring-teal-400/20">
            <Package className="size-[18px]" strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight">Shipp</div>
            <div className="text-[11px] text-slate-400">Shipping desk</div>
          </div>
        </div>

        <div className="relative max-w-md">
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-300">
            Rate · Ship · Track
          </p>
          <h1 className="text-[38px] font-semibold leading-[1.08] tracking-[-0.03em]">
            One place to ship it and keep everyone in the loop.
          </h1>
          <p className="mt-5 text-[15px] leading-6 text-slate-400">
            Compare USPS, UPS, and FedEx in one pass. Save the recipient and
            package once, then let tracking emails take over.
          </p>
          <ul className="mt-8 space-y-3">
            {[
              'Cheapest rate picked automatically',
              'Contacts and packages saved as you go',
              'Tracking updates for shipper and recipient',
            ].map((item) => (
              <li key={item} className="flex items-center gap-3 text-[13.5px] text-slate-300">
                <span className="flex size-5 items-center justify-center rounded-full bg-teal-500/15 text-teal-300">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[11px] text-slate-500">
          Built on Cloudflare · Labels by Shippo
        </p>
      </aside>

      <main className="flex min-h-dvh items-center justify-center px-5 py-10">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex size-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Package className="size-[18px]" strokeWidth={2.2} />
            </span>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight">Shipp</div>
              <div className="text-[11px] text-slate-400">Shipping desk</div>
            </div>
          </div>

          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-1.5 text-[13.5px] leading-5 text-slate-500">{subtitle}</p>
          ) : null}

          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-6">{footer}</div> : null}
        </div>
      </main>
    </div>
  )
}
