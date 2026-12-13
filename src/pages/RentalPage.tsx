import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Check, Copy, Eye, EyeOff, Flag, Timer } from 'lucide-react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { useNow } from '../lib/useNow'
import { distanceMeters } from '../lib/geo'
import { creditLabel } from '../lib/credit'
import { formatDateTime, formatDuration, formatRemaining, formatTime, hoursBetween, maskName } from '../lib/format'
import { MapView } from '../components/MapView'
import { RateSheet } from '../components/RateSheet'
import { Avatar, Button, ErrorState, InfoRow, PageHeader, PageSkeleton, Photo, Pill, Stars } from '../components/ui'

export default function RentalPage() {
  const { rentalId } = useParams()
  const id = Number(rentalId)
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const { user, toast } = useApp()
  const { data, error, reload } = useAsync(() => api.getRentalView(id), [id])
  useNow(30000)
  // 還車完成後以 ?rate=1 帶入：初始即開啟評價面板，並移除參數
  const [rateOpen, setRateOpen] = useState(() => sp.get('rate') === '1')
  useEffect(() => {
    if (sp.get('rate') === '1') setSp({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (!data) return <PageSkeleton rows={4} />

  const { rental: r, slot, bike, landmark, owner, borrower } = data
  const isBorrower = borrower.userId === user?.userId
  const active = r.status !== 'Returned'
  const remaining = formatRemaining(slot.returnDeadline)
  const myRole = isBorrower ? 'Borrower' : 'Owner'
  const myRating = isBorrower ? data.borrowerRating : data.ownerRating
  const theirRating = isBorrower ? data.ownerRating : data.borrowerRating
  const other = isBorrower ? owner : borrower
  const last = data.lastReturn

  return (
    <div className="pb-[calc(96px+env(safe-area-inset-bottom))]">
      <PageHeader title={api.bikeTitle(bike)} sub={isBorrower ? '我的借用' : `借車者 ${maskName(borrower.userName)}`} back="/records" />
      <div className="fade-in space-y-6 px-4 py-4">
        {/* 狀態 */}
        <div className={`rounded-card p-4 ${r.status === 'Overdue' ? 'bg-bad-bg' : active ? 'bg-soft' : 'bg-good-bg'}`}>
          <div className="flex items-center justify-between">
            <Pill tone={r.status === 'Overdue' ? 'bad' : active ? 'dark' : 'good'}>{r.status === 'Overdue' ? '逾期' : active ? '借用中' : '已歸還'}</Pill>
            <span className="text-sm text-muted">{formatDateTime(r.startAt)} 開始</span>
          </div>
          {active ? (
            <div className="mt-3 flex items-center gap-3">
              <Timer size={26} className={remaining.late ? 'text-bad' : ''} />
              <div>
                <b className={`block text-xl leading-tight ${remaining.late ? 'text-bad' : ''}`}>{remaining.text}</b>
                <span className="text-[13px] text-muted">歸還期限 {formatTime(slot.returnDeadline)}</span>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[15px]">
              {formatDateTime(r.actualReturnAt!)} 歸還 · 借用 {formatDuration(hoursBetween(r.startAt, r.actualReturnAt!))}
            </p>
          )}
        </div>

        {isBorrower && active && <LockCard rentalId={id} />}

        {/* 尋車 / 還車資訊 */}
        {isBorrower && active && last && (
          <section>
            <h2 className="mb-2 text-[17px] font-bold">尋車資訊</h2>
            <Photo src={last.photo} alt="上一棒還車照片" className="aspect-[4/3] w-full rounded-card" />
            <p className="mt-2 text-[13px] text-muted">
              {last.byInitial ? '車主初始停放照片' : '上一棒還車照片'} · {formatDateTime(last.at)} · {landmark.landmarkName}
            </p>
            <MapView className="mt-3 h-44 w-full overflow-hidden rounded-card" markers={[{ id: 'last', lat: last.lat, lng: last.lng, label: '單車位置', tone: 'landmark' }]} zoom={17} center={{ lat: last.lat, lng: last.lng }} />
          </section>
        )}

        {!active && r.returnPhoto && r.returnLat != null && r.returnLng != null && (
          <section>
            <h2 className="mb-2 text-[17px] font-bold">還車紀錄</h2>
            <Photo src={r.returnPhoto} alt="還車照片" className="aspect-[4/3] w-full rounded-card" />
            <p className="mt-2 text-[13px] text-muted">
              距停放點 {Math.round(distanceMeters(r.returnLat, r.returnLng, slot.initLat, slot.initLng))} 公尺（容許 {slot.allowedRadius} 公尺）
            </p>
          </section>
        )}

        {/* 對象與條件 */}
        <section>
          <InfoRow
            icon={<Avatar name={other.userName} dark />}
            title={`${isBorrower ? '車主' : '借車者'} ${maskName(other.userName)}`}
            sub={`${other.deptName} · ${isBorrower ? `車主信用 ${creditLabel(other.stats.avgOwnerScore).text}` : `借車者信用 ${creditLabel(other.stats.avgBorrowerScore).text}`}`}
            right={
              <Link to={`/users/${other.userId}/reviews`} className="flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
                評價
              </Link>
            }
          />
          <InfoRow title={`停放地標 ${landmark.landmarkName}`} sub={`容許還車範圍 ${slot.allowedRadius} 公尺`} />
        </section>

        {/* 評價 */}
        {!active && (
          <section className="space-y-3">
            <h2 className="text-[17px] font-bold">評價</h2>
            <div className="rounded-card border border-line p-4">
              <p className="mb-1 text-sm font-semibold">我的評價</p>
              {myRating ? (
                <>
                  <Stars value={myRating.score} size={14} />
                  <p className="mt-1 text-[15px]">{myRating.comment || '（未留下評語）'}</p>
                </>
              ) : (
                <Button size="sm" onClick={() => setRateOpen(true)}>
                  給予評價
                </Button>
              )}
            </div>
            <div className="rounded-card border border-line p-4">
              <p className="mb-1 text-sm font-semibold">{isBorrower ? '車主' : '借車者'}的評價</p>
              {theirRating ? (
                <>
                  <Stars value={theirRating.score} size={14} />
                  <p className="mt-1 text-[15px]">{theirRating.comment || '（未留下評語）'}</p>
                </>
              ) : (
                <p className="text-sm text-muted">尚無評價</p>
              )}
            </div>
          </section>
        )}

        <Link to={`/reports/new?targetId=${other.userId}&rentalId=${id}`} className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-muted underline underline-offset-4">
          <Flag size={16} />
          檢舉此筆租借的{isBorrower ? '車主' : '借車者'}
        </Link>
      </div>

      {isBorrower && active && (
        <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-line bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
          <Button block onClick={() => nav(`/rental/${id}/return`)}>
            還車
          </Button>
        </div>
      )}

      <RateSheet open={rateOpen} onClose={() => setRateOpen(false)} rentalId={id} targetName={maskName(other.userName)} role={myRole} onDone={() => { reload(); toast('感謝你的評價', 'good') }} />
    </div>
  )
}

function LockCard({ rentalId }: { rentalId: number }) {
  const [pw, setPw] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const [copied, setCopied] = useState(false)
  const { toast } = useApp()

  async function reveal() {
    if (show) return setShow(false)
    try {
      if (!pw) setPw(await api.getLockPassword(rentalId))
      setShow(true)
    } catch (e) {
      toast(errMsg(e), 'bad')
    }
  }
  async function copy() {
    if (!pw) return
    try {
      await navigator.clipboard.writeText(pw)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast('無法複製，請手動輸入', 'bad')
    }
  }
  return (
    <section className="rounded-card border border-line p-4">
      <p className="text-sm font-semibold">大鎖密碼</p>
      <div className="mt-2 flex items-center justify-between">
        <span className="h-10 font-mono text-[32px] font-bold leading-10 tracking-[0.3em]">{show && pw ? pw : '••••'}</span>
        <div className="flex gap-2">
          <button onClick={reveal} aria-label={show ? '隱藏密碼' : '顯示密碼'} className="grid size-11 place-items-center rounded-full bg-soft hover:bg-[#ebebed]">
            {show ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
          <button onClick={copy} disabled={!show} aria-label="複製密碼" className="grid size-11 place-items-center rounded-full bg-soft hover:bg-[#ebebed] disabled:opacity-40">
            {copied ? <Check size={20} /> : <Copy size={20} />}
          </button>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">請勿外流密碼，外流將可能遭檢舉。</p>
    </section>
  )
}
