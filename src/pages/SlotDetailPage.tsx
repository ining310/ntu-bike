import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, MapPin, Star } from 'lucide-react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { formatDistance } from '../lib/geo'
import { formatTime, maskName, relativeTime, scoreText } from '../lib/format'
import { creditLabel } from '../lib/credit'
import { CREDIT_THRESHOLD } from '../lib/config'
import { Avatar, Button, ErrorState, InfoRow, Photo, Pill, Sheet, Skeleton, Stars } from '../components/ui'

export default function SlotDetailPage() {
  const { slotId } = useParams()
  const nav = useNavigate()
  const loc = useLocation()
  const { user, toast } = useApp()
  const { pos } = usePosition()
  const { data, error, reload } = useAsync(() => api.getSlotView(Number(slotId), pos), [slotId])
  const reviews = useAsync(() => (data ? api.listReviews(data.owner.userId, 'Owner') : Promise.resolve([])), [data?.owner.userId])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failMsg, setFailMsg] = useState('') // 借用失敗（例如被同時借走）：停留在確認視窗顯示原因

  if (error) return <ErrorState message={error.message} onRetry={reload} />

  const myScore = user?.stats.avgBorrowerScore ?? null
  const blocked = data
    ? user && data.bike.ownerId === user.userId
      ? '這是你的單車'
      : myScore != null && myScore < CREDIT_THRESHOLD
        ? '信用評分未達借車門檻'
        : data.inUse
          ? '目前有同學使用中'
          : null
    : null

  async function borrow() {
    setBusy(true)
    setFailMsg('')
    try {
      const r = await api.borrowSlot(Number(slotId))
      toast('借用成功，請依指示取車', 'good')
      nav(`/rental/${r.rentalId}`, { replace: true })
    } catch (e) {
      setFailMsg(errMsg(e))
      reload()
    } finally {
      setBusy(false)
    }
  }
  function closeConfirm() {
    setConfirm(false)
    setFailMsg('')
  }

  const c = data ? creditLabel(data.owner.stats.avgOwnerScore) : null

  return (
    <div className="pb-[calc(88px+env(safe-area-inset-bottom))]">
      <div className="relative h-[200px] bg-[#e4e4e6]">
        {data ? <Photo src={data.slot.initPhoto} alt="車主停放實景照" className="size-full" caption="車主拍攝的車輛照片" captionClass="right-3 top-3 px-3 py-1 text-xs" /> : <Skeleton className="size-full rounded-none" />}
        <button aria-label="返回" onClick={() => nav(-1)} className="absolute left-3 top-[max(12px,env(safe-area-inset-top))] grid size-10 place-items-center rounded-full bg-white shadow-float">
          <ChevronLeft size={20} />
        </button>
      </div>

      <div className="relative -mt-5 rounded-t-[22px] bg-white px-5 pt-5">
        {!data ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : (
          <div className="fade-in">
            <h1 className="text-[22px] font-bold leading-snug">{api.bikeTitle(data.bike)}</h1>
            <p className="text-sm text-muted">
              {data.landmark.landmarkName} · 距離 {formatDistance(data.distanceM)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {data.bike.features.map((f) => (
                <Pill key={f}>{f}</Pill>
              ))}
            </div>

            <button onClick={() => nav(`/users/${data.owner.userId}/reviews`)} className="mt-4 flex w-full items-stretch rounded-card border border-line py-3 text-center hover:bg-soft/60">
              <div className="flex flex-1 flex-col items-center justify-center">
                <b className="text-lg leading-tight">{scoreText(data.owner.stats.avgOwnerScore)}</b>
                <Stars value={data.owner.stats.avgOwnerScore ?? 0} size={10} />
              </div>
              <div className="flex flex-1 flex-col items-center justify-center border-x border-line">
                <b className="text-lg leading-tight">{c?.text}</b>
                <span className="text-[11px] text-muted">車主信用</span>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center">
                <b className="text-lg leading-tight">{data.owner.stats.contributionTimes}</b>
                <span className="text-[11px] text-muted">次接力</span>
              </div>
            </button>

            <div className="mt-2">
              <InfoRow icon={<Avatar name={data.owner.userName} size={40} dark />} title={`車主 ${maskName(data.owner.userName)}`} sub={`${data.owner.deptName} · 累計貢獻 ${data.owner.stats.contributionHours} 小時`} />
              <InfoRow icon={<Clock size={20} />} title={`今天 ${formatTime(data.slot.returnDeadline)} 前歸還`} sub="逾期將記錄為未歸還" />
              <InfoRow icon={<MapPin size={20} />} title={`容許還車範圍 ${data.slot.allowedRadius} 公尺`} sub="還車需拍照，並通過定位驗證" />
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[17px] font-bold">車主評價</h2>
                <button onClick={() => nav(`/users/${data.owner.userId}/reviews`)} className="flex min-h-10 items-center text-sm font-semibold underline underline-offset-4">
                  查看全部 <ChevronRight size={16} />
                </button>
              </div>
              {!reviews.data ? (
                <Skeleton className="h-28 w-full" />
              ) : reviews.data.length === 0 ? (
                <p className="rounded-card bg-soft p-4 text-sm text-muted">尚無評價</p>
              ) : (
                <div className="fade-in space-y-3">
                  {reviews.data.slice(0, 2).map((r) => (
                    <div key={r.rating.rentalId} className="rounded-card border border-line p-4">
                      <div className="flex items-center gap-2 text-xs text-muted">
                        <Star size={12} className="fill-ink text-ink" />
                        <b className="text-ink">{r.rating.score}.0</b> · {maskName(r.raterName)} · {relativeTime(r.rating.ratedAt)}
                      </div>
                      <p className="mt-1.5 text-[15px] leading-relaxed">{r.rating.comment || '（未留下評語）'}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 固定底部列：版位固定，內容隨狀態變化 */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-line bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <b className="block text-base leading-tight">{data ? `${formatTime(data.slot.returnDeadline)} 前` : '—'}</b>
            <span className={`block truncate text-[13px] ${blocked ? 'font-medium text-bad' : 'text-muted'}`}>{blocked ?? '歸還期限'}</span>
          </div>
          <Button disabled={!data || !!blocked} onClick={() => (user ? setConfirm(true) : nav('/login', { state: { from: loc.pathname } }))} className="shrink-0">
            {user ? '立即借用' : '登入以借用'}
          </Button>
        </div>
      </div>

      <Sheet open={confirm} onClose={closeConfirm} title="確認借用">
        {data && (
          <div className="space-y-4 pb-2">
            <ul className="space-y-2 text-[15px] leading-relaxed">
              <li>請於 <b>{formatTime(data.slot.returnDeadline)}</b> 前歸還。</li>
              <li>還車時需拍照，且位於停放點 <b>{data.slot.allowedRadius} 公尺</b>內。</li>
              <li>逾期未還將影響信用評分。</li>
            </ul>
            {failMsg && <p className="rounded-xl bg-bad-bg px-3 py-2.5 text-sm font-semibold text-bad">{failMsg}</p>}
            <Button block loading={busy} disabled={!!failMsg || !!blocked} onClick={borrow}>
              {blocked ?? (failMsg ? '無法借用' : '確認借用')}
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
