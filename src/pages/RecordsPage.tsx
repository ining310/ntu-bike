import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClipboardList } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { formatDateTime, formatDuration, hoursBetween } from '../lib/format'
import { EmptyState, ErrorState, Pill, Segmented, Skeleton } from '../components/ui'

export default function RecordsPage() {
  const nav = useNavigate()
  const [as, setAs] = useState<'borrower' | 'owner'>('borrower')
  const { data, error, reload } = useAsync(() => api.listMyRentals(as), [as])

  return (
    <div>
      <header className="px-5 pb-3 pt-[max(20px,env(safe-area-inset-top))]">
        <h1 className="text-[26px] font-bold">紀錄</h1>
      </header>
      <div className="px-4">
        <Segmented
          value={as}
          onChange={setAs}
          options={[
            { value: 'borrower', label: '我借用的' },
            { value: 'owner', label: '借用我的' },
          ]}
        />
      </div>
      <div className="px-4 py-4">
        {error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[88px] w-full" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <EmptyState icon={<ClipboardList size={26} />} title="尚無紀錄" hint={as === 'borrower' ? '借用單車後，紀錄將顯示於此。' : '同學借用你的單車後，紀錄將顯示於此。'} />
        ) : (
          <ul className="fade-in space-y-3">
            {data.map((v) => {
              const mine = as === 'borrower' ? v.borrowerRating : v.ownerRating
              const needRate = v.rental.status === 'Returned' && !mine
              return (
                <li key={v.rental.rentalId}>
                  <button onClick={() => nav(`/rental/${v.rental.rentalId}`)} className="block w-full rounded-card border border-line p-4 text-left hover:bg-soft/60">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <b className="block truncate text-[16px]">{api.bikeTitle(v.bike)}</b>
                        <span className="text-[13px] text-muted">
                          {as === 'borrower' ? `車主 ${v.owner.userName}` : `借車者 ${v.borrower.userName}`} · {v.landmark.landmarkName}
                        </span>
                      </div>
                      <Pill tone={v.rental.status === 'Returned' ? 'good' : v.rental.status === 'Overdue' ? 'bad' : 'dark'}>
                        {v.rental.status === 'Returned' ? '已歸還' : v.rental.status === 'Overdue' ? '逾期' : '借用中'}
                      </Pill>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[13px] text-muted">
                      <span>
                        {formatDateTime(v.rental.startAt)}
                        {v.rental.actualReturnAt ? ` · ${formatDuration(hoursBetween(v.rental.startAt, v.rental.actualReturnAt))}` : ''}
                      </span>
                      {needRate && <span className="font-semibold text-ink">待評價</span>}
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
