import { createFileRoute } from '@tanstack/react-router'
import { ScrollText } from 'lucide-react'
import { getAuditLog } from '~/api/auth'
import { Card, EmptyState, PageHeader } from '~/components/ui'
import { formatDate } from '~/lib/utils'

export const Route = createFileRoute('/_app/admin/audit')({
  loader: () => getAuditLog(),
  component: AuditPage,
})

function AuditPage() {
  const rows = Route.useLoaderData()

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Audit log"
        description="Every purchase, void, settings change, and user action. Newest first, last 200 entries."
      />

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="size-5" />}
            title="Nothing logged yet"
            description="Actions appear here as soon as the team starts shipping."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-[0.08em] text-slate-400">
                  <th className="px-5 py-2.5 font-medium">When</th>
                  <th className="px-5 py-2.5 font-medium">User</th>
                  <th className="px-5 py-2.5 font-medium">Action</th>
                  <th className="px-5 py-2.5 font-medium">Entity</th>
                  <th className="px-5 py-2.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-slate-50 last:border-0 align-top"
                  >
                    <td className="whitespace-nowrap px-5 py-3 text-[12px] text-slate-500">
                      {formatDate(row.created_at)}
                    </td>
                    <td className="px-5 py-3 text-[12.5px] text-slate-700">
                      {row.user_name ?? 'System'}
                    </td>
                    <td className="px-5 py-3">
                      <span className="rounded-md bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-100">
                        {row.action}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-[12px] text-slate-500">
                      {row.entity}
                      {row.entity_id ? (
                        <span className="block truncate font-mono text-[10.5px] text-slate-400">
                          {row.entity_id}
                        </span>
                      ) : null}
                    </td>
                    <td className="max-w-[280px] px-5 py-3">
                      {row.meta ? (
                        <code className="line-clamp-3 break-all text-[10.5px] leading-4 text-slate-400">
                          {row.meta}
                        </code>
                      ) : (
                        <span className="text-[11.5px] text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
