import { useState } from 'react'
import * as api from '../../api'
import { errMsg, useApp } from '../../context/App'
import { useAsync } from '../../lib/useAsync'
import { REPORT_TYPE_LABEL } from '../../lib/config'
import { formatDateTime } from '../../lib/format'
import { Button, EmptyState, ErrorState, Photo, Pill, Segmented, Sheet, Skeleton } from '../../components/ui'
import { Flag } from 'lucide-react'
import type { ReportView } from '../../types'

const STATUS = { Pending: { t: '待處理', tone: 'warn' }, Upheld: { t: '成立', tone: 'good' }, Rejected: { t: '不成立', tone: 'neutral' } } as const

export default function AdminReportsPage() {
  const { toast } = useApp()
  const { data, error, reload } = useAsync(() => api.adminListReports(), [])
  const [f, setF] = useState<'Pending' | 'All'>('Pending')
  const [target, setTarget] = useState<{ r: ReportView; result: 'Upheld' | 'Rejected' } | null>(null)
  const [busy, setBusy] = useState(false)

  const rows = (data ?? []).filter((r) => f === 'All' || r.status === 'Pending')

  async function resolve() {
    if (!target) return
    setBusy(true)
    try {
      await api.adminResolveReport(target.r.reportId, target.result)
      toast(target.result === 'Upheld' ? `已成立，${target.r.targetName} 已停權` : '已標示為不成立', 'good')
      setTarget(null)
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 px-4 py-4">
      <Segmented
        value={f}
        onChange={setF}
        options={[
          { value: 'Pending', label: `待處理${data ? `（${data.filter((r) => r.status === 'Pending').length}）` : ''}` },
          { value: 'All', label: '全部' },
        ]}
      />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Flag size={26} />} title="目前無待處理檢舉" />
      ) : (
        <ul className="fade-in space-y-3">
          {rows.map((r) => (
            <li key={r.reportId} className="overflow-hidden rounded-card border border-line">
              <div className="flex gap-3 p-4">
                {r.evidencePhoto && <Photo src={r.evidencePhoto} alt="佐證照片" className="size-20 shrink-0 rounded-xl" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <b>{REPORT_TYPE_LABEL[r.reportType]}</b>
                    <Pill tone={STATUS[r.status].tone}>{STATUS[r.status].t}</Pill>
                  </div>
                  <p className="mt-1 text-[13px] text-muted">
                    {r.reporterName} 檢舉 {r.targetName}
                  </p>
                  <p className="text-[13px] text-muted">
                    {formatDateTime(r.createdAt)}
                    {r.rentalId ? ` · 租借 #${r.rentalId}` : ' · 無關聯租借'}
                  </p>
                </div>
              </div>
              {r.status === 'Pending' && (
                <div className="grid grid-cols-2 gap-2 border-t border-line bg-soft/50 p-3">
                  <Button size="sm" variant="secondary" onClick={() => setTarget({ r, result: 'Rejected' })}>
                    不成立
                  </Button>
                  <Button size="sm" onClick={() => setTarget({ r, result: 'Upheld' })}>
                    成立並停權
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!target} onClose={() => setTarget(null)} title={target?.result === 'Upheld' ? '確認成立' : '確認不成立'}>
        <div className="space-y-4 pb-2">
          <p className="leading-relaxed text-muted">
            {target?.result === 'Upheld' ? `檢舉成立後，${target.r.targetName}（${target.r.targetId}）的帳號將停權，無法登入與借車；歷史紀錄會保留。` : '此檢舉將結案，不對被檢舉者採取處分。'}
          </p>
          <Button block variant={target?.result === 'Upheld' ? 'danger' : 'primary'} loading={busy} onClick={resolve}>
            確認
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
