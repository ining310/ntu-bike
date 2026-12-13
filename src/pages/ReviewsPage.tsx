import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { MessageSquare } from 'lucide-react'
import * as api from '../api'
import { useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { maskName, relativeTime, scoreText } from '../lib/format'
import { creditLabel } from '../lib/credit'
import { Avatar, EmptyState, ErrorState, PageHeader, PageSkeleton, Pill, Segmented, Skeleton, Stars } from '../components/ui'

export default function ReviewsPage() {
  const { userId = '' } = useParams()
  const { user } = useApp()
  const [as, setAs] = useState<'Owner' | 'Borrower'>('Owner')
  const profile = useAsync(() => api.getProfile(userId), [userId])
  const reviews = useAsync(() => api.listReviews(userId, as), [userId, as])

  const dist = useMemo(() => {
    const d = [0, 0, 0, 0, 0]
    reviews.data?.forEach((r) => d[r.rating.score - 1]++)
    return d
  }, [reviews.data])

  if (profile.error) return <ErrorState message={profile.error.message} onRetry={profile.reload} />
  if (!profile.data) return <PageSkeleton rows={3} />
  const p = profile.data
  const avg = as === 'Owner' ? p.stats.avgOwnerScore : p.stats.avgBorrowerScore
  const count = as === 'Owner' ? p.stats.ownerRatingCount : p.stats.borrowerRatingCount
  const c = creditLabel(avg)

  return (
    <div>
      <PageHeader title="評價" sub={`${p.userId === user?.userId ? p.userName : maskName(p.userName)} · ${p.deptName}`} />
      <div className="fade-in">
        <div className="px-4 pt-4">
          <Segmented
            value={as}
            onChange={setAs}
            options={[
              { value: 'Owner', label: '車主評價' },
              { value: 'Borrower', label: '借車者評價' },
            ]}
          />
        </div>
        <div className="px-4 py-6 text-center">
          <div className="text-[56px] font-bold leading-none tracking-tight">{scoreText(avg)}</div>
          <div className="mt-3 flex justify-center">
            <Pill tone={c.tone === 'neutral' ? 'neutral' : c.tone}>{as === 'Owner' ? '車主' : '借車者'}信用 {c.text}</Pill>
          </div>
          <p className="mt-2 text-sm text-muted">共 {count} 則評價</p>
        </div>
        <div className="mx-4 mb-4 space-y-1.5 rounded-card border border-line p-4">
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} className="flex items-center gap-3 text-xs text-muted">
              <span className="w-3 tabular-nums">{n}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <span className="block h-full rounded-full bg-ink transition-all" style={{ width: `${count ? (dist[n - 1] / count) * 100 : 0}%` }} />
              </span>
              <span className="w-6 text-right tabular-nums">{dist[n - 1]}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-line">
          {!reviews.data ? (
            <div className="space-y-4 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : reviews.data.length === 0 ? (
            <EmptyState icon={<MessageSquare size={24} />} title="尚無評價" />
          ) : (
            <ul className="fade-in divide-y divide-line">
              {reviews.data.map((r) => (
                <li key={r.rating.rentalId + r.rating.raterRole} className="px-4 py-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={r.raterName} />
                    <div className="min-w-0">
                      <p className="font-semibold leading-tight">{maskName(r.raterName)}</p>
                      <p className="text-[13px] text-muted">{r.raterDept}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 text-xs text-muted">
                    <Stars value={r.rating.score} />
                    <span>· {relativeTime(r.rating.ratedAt)} · {r.bikeTitle}</span>
                  </div>
                  {r.rating.comment && <p className="mt-1.5 leading-relaxed">{r.rating.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
