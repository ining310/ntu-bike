import { useNavigate } from 'react-router-dom'
import { nowDate } from '../lib/clock'
import { Bike, CalendarClock, Plus, TriangleAlert } from 'lucide-react'
import * as api from '../api'
import { useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { formatDate, formatTime, scoreText } from '../lib/format'
import { BikeArt } from '../components/BikeArt'
import { Button, EmptyState, ErrorState, Pill, Skeleton } from '../components/ui'
import type { BikeView } from '../types'

function slotLine(v: BikeView): { text: string; tone: 'good' | 'warn' | 'bad' | 'neutral' | 'dark' } {
  if (v.bike.status === 'Maintenance') return { text: '維修中', tone: 'warn' }
  if (!v.activeSlot) return { text: '未開放', tone: 'neutral' }
  if (v.activeSlot.status === 'Unreturned') return { text: '未歸還', tone: 'bad' }
  if (v.activeRental) return { text: '借用中', tone: 'dark' }
  if (new Date(v.activeSlot.openAt) > nowDate()) return { text: '尚未開始', tone: 'neutral' }
  return { text: '開放中', tone: 'good' }
}

export default function MyBikesPage() {
  const nav = useNavigate()
  const { user } = useApp()
  const bikes = useAsync(() => api.listMyBikes(), [])
  const alerts = useAsync(() => api.listMyClearanceAlerts(), [])
  const s = user?.stats

  return (
    <div>
      <header className="px-5 pb-2 pt-[max(20px,env(safe-area-inset-top))]">
        <h1 className="text-[26px] font-bold">我的單車</h1>
      </header>

      <div className="space-y-4 px-4 pb-4">
        <div className="grid grid-cols-3 divide-x divide-line rounded-card border border-line py-3 text-center">
          <div>
            <b className="block text-lg leading-tight">{scoreText(s?.avgOwnerScore)}</b>
            <span className="text-[11px] text-muted">車主評價</span>
          </div>
          <div>
            <b className="block text-lg leading-tight">{s?.contributionTimes ?? 0}</b>
            <span className="text-[11px] text-muted">貢獻次數</span>
          </div>
          <div>
            <b className="block text-lg leading-tight">{s?.contributionHours ?? 0}</b>
            <span className="text-[11px] text-muted">貢獻小時</span>
          </div>
        </div>

        {/* 淨空提醒：固定一個位置，內容隨狀態變化 */}
        <div className="min-h-[60px]">
          {!alerts.data ? (
            <Skeleton className="h-[60px] w-full" />
          ) : alerts.data.length ? (
            <div className="fade-in flex gap-3 rounded-card bg-warn-bg p-4 text-warn">
              <TriangleAlert size={22} className="mt-0.5 shrink-0" />
              <div className="text-sm">
                <b className="block">停放區淨空提醒</b>
                {alerts.data.map((a) => (
                  <p key={a.schedule.scheduleId}>
                    {a.landmarkName}：{formatDate(a.schedule.scheduledDate)} {a.schedule.startTime}–{a.schedule.endTime}，請提前收車
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <div className="fade-in flex items-center gap-3 rounded-card bg-soft p-4 text-sm text-muted">
              <CalendarClock size={22} className="shrink-0" />
              開放中的停放區近期無淨空排程
            </div>
          )}
        </div>

        {bikes.error ? (
          <ErrorState message={bikes.error.message} onRetry={bikes.reload} />
        ) : !bikes.data ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-[112px] w-full" />
            ))}
          </div>
        ) : bikes.data.length === 0 ? (
          <EmptyState icon={<Bike size={26} />} title="尚無單車" hint="新增單車後，即可在閒置時開放給同學借用。" action={<Button onClick={() => nav('/bikes/new')}>新增單車</Button>} />
        ) : (
          <ul className="fade-in space-y-3">
            {bikes.data.map((v) => {
              const st = slotLine(v)
              return (
                <li key={v.bike.bikeId}>
                  <div
                    role="link"
                    tabIndex={0}
                    onClick={() => nav(`/bikes/${v.bike.bikeId}`)}
                    onKeyDown={(e) => e.key === 'Enter' && nav(`/bikes/${v.bike.bikeId}`)}
                    className="flex w-full cursor-pointer overflow-hidden rounded-card border border-line text-left hover:bg-soft/60"
                  >
                    <div className="w-[112px] shrink-0 self-start p-2.5">
                      <div className="overflow-hidden rounded-[14px]">
                        <BikeArt features={v.bike.features} />
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 py-3 pr-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-[16px] font-semibold">{api.bikeTitle(v.bike)}</h3>
                        <Pill tone={st.tone}>{st.text}</Pill>
                      </div>
                      <p className="truncate text-[13px] text-muted">{v.bike.features.join('、')}</p>
                      <p className="text-[12.5px] text-muted">
                        被借 {v.borrowCount} 次 · 評價 {scoreText(v.avgScore)}
                      </p>
                      {v.bike.status === 'Available' && !v.activeSlot ? (
                        <div>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              nav(`/bikes/${v.bike.bikeId}/open`)
                            }}
                          >
                            開放借用
                          </Button>
                        </div>
                      ) : (
                        <p className="truncate text-[13px]">{v.activeSlot && v.activeLandmark ? `${v.activeLandmark.landmarkName} · ${formatTime(v.activeSlot.returnDeadline)} 前` : '維修中，暫不開放'}</p>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {bikes.data && bikes.data.length > 0 && (
          <button
            onClick={() => nav('/bikes/new')}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-card border border-dashed border-line text-[15px] font-semibold text-muted transition-colors hover:bg-soft/60"
          >
            <Plus size={18} />
            新增單車
          </button>
        )}
      </div>
    </div>
  )
}
