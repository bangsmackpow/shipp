import { cn, classForStatus, statusLabel, formatDate } from '~/lib/utils'

export function StatusBadge({
  status,
  className,
}: {
  status: string
  className?: string
}) {
  return <span className={cn(classForStatus(status), className)}>{statusLabel(status)}</span>
}

export type TimelineEvent = {
  status: string
  detail?: string | null
  location?: string | null
  occurredAt: string
}

export function TrackingTimeline({ events }: { events: Array<TimelineEvent> }) {
  if (!events.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-[13px] text-slate-500">
        No tracking scans yet. Updates appear here automatically.
      </div>
    )
  }

  return (
    <ol className="relative space-y-5">
      <div className="absolute bottom-2 left-[5px] top-2 w-px bg-slate-200" aria-hidden />
      {events.map((event, index) => {
        const isLatest = index === 0
        return (
          <li key={`${event.occurredAt}-${index}`} className="relative pl-6">
            <span
              className={cn(
                'absolute left-0 top-1.5 size-[11px] rounded-full border-2 bg-white',
                isLatest
                  ? 'border-teal-600 ring-4 ring-teal-600/10'
                  : 'border-slate-300',
              )}
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p
                className={cn(
                  'text-[13.5px] font-medium',
                  isLatest ? 'text-slate-900' : 'text-slate-700',
                )}
              >
                {statusLabel(event.status)}
              </p>
              <p className="text-[11.5px] text-slate-400">
                {formatDate(event.occurredAt)}
              </p>
            </div>
            {event.detail ? (
              <p className="mt-0.5 text-[13px] leading-5 text-slate-500">
                {event.detail}
              </p>
            ) : null}
            {event.location ? (
              <p className="mt-0.5 text-[12px] text-slate-400">{event.location}</p>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
