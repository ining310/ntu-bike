import { useState } from 'react'
import { maskName } from '../lib/format'
import { Trophy } from 'lucide-react'
import * as api from '../api'
import { useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '../components/ui'

export default function LeaderboardPage() {
  const { user } = useApp()
  const [kind, setKind] = useState<'dept' | 'user'>('dept')
  const { data, error, reload } = useAsync(() => api.getLeaderboard(kind), [kind])
  const mine = (id: string) => (kind === 'dept' ? id === user?.deptId : id === user?.userId)

  return (
    <div>
      <PageHeader title="榮譽榜" sub="依累計貢獻時數排序" />
      <div className="px-4 pt-4">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'dept', label: '系所' },
            { value: 'user', label: '個人' },
          ]}
        />
      </div>
      <div className="px-4 py-4">
        {error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <EmptyState icon={<Trophy size={26} />} title="尚無排行資料" />
        ) : (
          <ol className="fade-in space-y-2">
            {data.map((r, i) => (
              <li key={r.id} className={`flex items-center gap-4 rounded-card border p-3.5 ${mine(r.id) ? 'border-ink bg-soft' : 'border-line'}`}>
                <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums ${i < 3 ? 'bg-accent text-white' : 'bg-soft text-muted'}`}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <b className="block truncate font-semibold">
                    {kind === 'user' && !mine(r.id) ? maskName(r.name) : r.name}
                    {mine(r.id) && <span className="ml-2 text-xs font-medium text-muted">{kind === 'dept' ? '我的系所' : '我'}</span>}
                  </b>
                  {r.sub && <span className="text-[13px] text-muted">{r.sub}</span>}
                </div>
                <div className="text-right">
                  <b className="block tabular-nums">{r.hours} 小時</b>
                  <span className="text-xs text-muted">{r.times} 次</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}
