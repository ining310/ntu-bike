import { useState } from 'react'
import { Search, Users } from 'lucide-react'
import * as api from '../../api'
import { errMsg, useApp } from '../../context/App'
import { useAsync } from '../../lib/useAsync'
import { scoreText } from '../../lib/format'
import { Avatar, Button, EmptyState, ErrorState, Pill, Sheet, Skeleton } from '../../components/ui'
import type { AdminUserView } from '../../types'

export default function AdminUsersPage() {
  const { toast } = useApp()
  const { data, error, reload } = useAsync(() => api.adminListUsers(), [])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<AdminUserView | null>(null)
  const [busy, setBusy] = useState(false)
  const rows = (data ?? []).filter((u) => !q.trim() || u.userId.toLowerCase().includes(q.trim().toLowerCase()) || u.userName.includes(q.trim()) || u.deptName.includes(q.trim()))

  async function suspend() {
    if (!sel) return
    setBusy(true)
    try {
      await api.adminSuspendUser(sel.userId)
      toast(`${sel.userName} 已停權`, 'good')
      setSel(null)
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 px-4 py-4">
      <div className="flex items-center gap-3 rounded-full border border-line px-4">
        <Search size={18} className="text-muted" />
        <input aria-label="搜尋使用者" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋學號、姓名或系所" className="min-w-0 flex-1 bg-transparent py-3 focus:outline-none" />
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[72px] w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Users size={26} />} title="查無符合的使用者" />
      ) : (
        <ul className="fade-in divide-y divide-line rounded-card border border-line">
          {rows.map((u) => (
            <li key={u.userId}>
              <button onClick={() => setSel(u)} className="flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft/60">
                <Avatar name={u.userName} />
                <div className="min-w-0 flex-1">
                  <b className="block truncate">{u.userName}</b>
                  <span className="text-[13px] text-muted">
                    {u.userId} · {u.deptName}
                  </span>
                </div>
                <div className="text-right text-[13px]">
                  {u.status === 'Deleted' ? <Pill tone="bad">已停權</Pill> : <span className="text-muted">借 {scoreText(u.stats.avgBorrowerScore)} / 車 {scoreText(u.stats.avgOwnerScore)}</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.userName}>
        {sel && (
          <div className="space-y-4 pb-2">
            <p className="text-sm text-muted">
              {sel.userId} · {sel.deptName}
            </p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[
                ['車主評價', `${scoreText(sel.stats.avgOwnerScore)}（${sel.stats.ownerRatingCount} 則）`],
                ['借車者評價', `${scoreText(sel.stats.avgBorrowerScore)}（${sel.stats.borrowerRatingCount} 則）`],
                ['借用次數', `${sel.borrowCount} 次`],
                ['出借次數', `${sel.lendCount} 次`],
                ['貢獻時數', `${sel.stats.contributionHours} 小時`],
                ['被檢舉', `${sel.reportedCount} 次`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-soft p-3">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <Button block variant="danger" loading={busy} disabled={sel.status === 'Deleted'} onClick={suspend}>
              {sel.status === 'Deleted' ? '已停權' : '停權此帳號'}
            </Button>
            <p className="text-xs text-muted">停權為軟刪除，帳號資料與歷史紀錄保留。</p>
          </div>
        )}
      </Sheet>
    </div>
  )
}
