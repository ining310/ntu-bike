import { useNavigate } from 'react-router-dom'
import { Flag, Plus } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { REPORT_TYPE_LABEL } from '../lib/config'
import { formatDateTime } from '../lib/format'
import { Button, EmptyState, ErrorState, PageHeader, Pill, Skeleton } from '../components/ui'

const STATUS = { Pending: { t: '處理中', tone: 'warn' }, Upheld: { t: '成立', tone: 'good' }, Rejected: { t: '不成立', tone: 'neutral' } } as const

export default function ReportsPage() {
  const nav = useNavigate()
  const { data, error, reload } = useAsync(() => api.listMyReports(), [])
  return (
    <div>
      <PageHeader title="檢舉" right={<Button size="sm" onClick={() => nav('/reports/new')}><Plus size={16} />新增</Button>} />
      <div className="px-4 py-4">
        {error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <EmptyState icon={<Flag size={26} />} title="尚無檢舉紀錄" hint="遇到亂停遭拖吊、惡意破壞或密碼外流時，可提出檢舉。" />
        ) : (
          <ul className="fade-in space-y-3">
            {data.map((r) => (
              <li key={r.reportId} className="rounded-card border border-line p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <b className="block">{REPORT_TYPE_LABEL[r.reportType]}</b>
                    <span className="text-[13px] text-muted">被檢舉者 {r.targetName}</span>
                  </div>
                  <Pill tone={STATUS[r.status].tone}>{STATUS[r.status].t}</Pill>
                </div>
                <p className="mt-2 text-[13px] text-muted">
                  {formatDateTime(r.createdAt)} 提出{r.resolvedAt ? ` · ${formatDateTime(r.resolvedAt)} 結案` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
