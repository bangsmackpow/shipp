import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: Array<ClassValue>) {
  return twMerge(clsx(inputs))
}

export function money(cents: number | null | undefined, currency = 'USD') {
  if (cents == null) return '—'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(cents / 100)
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Chicago',
  }).format(date)
}

export function formatDay(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/Chicago',
  }).format(date)
}

export function relativeTime(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value).getTime()
  if (Number.isNaN(date)) return '—'
  const diff = date - Date.now()
  const abs = Math.abs(diff)
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000000],
    ['month', 2592000000],
    ['week', 604800000],
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
  ]
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  for (const [unit, ms] of units) {
    if (abs >= ms) return rtf.format(Math.round(diff / ms), unit)
  }
  return 'just now'
}

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  purchased: 'Label created',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  exception: 'Exception',
  returned: 'Returned',
  voided: 'Voided',
  canceled: 'Canceled',
}

export function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status.replaceAll('_', ' ')
}

export function statusTone(status: string) {
  switch (status) {
    case 'draft':
      return 'bg-slate-100 text-slate-700 ring-slate-200'
    case 'purchased':
      return 'bg-sky-50 text-sky-700 ring-sky-200'
    case 'in_transit':
      return 'bg-indigo-50 text-indigo-700 ring-indigo-200'
    case 'out_for_delivery':
      return 'bg-amber-50 text-amber-800 ring-amber-200'
    case 'delivered':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    case 'exception':
      return 'bg-rose-50 text-rose-700 ring-rose-200'
    case 'returned':
      return 'bg-orange-50 text-orange-700 ring-orange-200'
    case 'voided':
      return 'bg-slate-100 text-slate-500 ring-slate-200'
    default:
      return 'bg-slate-100 text-slate-700 ring-slate-200'
  }
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

export function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

export function classForStatus(status: string) {
  return cn(
    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
    statusTone(status),
  )
}
