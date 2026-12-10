import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { nowDate } from '../lib/clock'
import { Clock, KeyRound, MapPin, Pencil, TriangleAlert } from 'lucide-react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { formatDate, formatDateTime, formatTime } from '../lib/format'
import { Button, ErrorState, Field, InfoRow, Input, PageHeader, PageSkeleton, Photo, Pill, Sheet } from '../components/ui'

export default function BikeManagePage() {
  const { bikeId } = useParams()
  const id = Number(bikeId)
  const nav = useNavigate()
  const { toast } = useApp()
  const { data, error, reload } = useAsync(() => api.getBikeDetail(id), [id])
  const alerts = useAsync(() => (data?.view.activeLandmark ? api.getClearanceAlerts(data.view.activeLandmark.landmarkId) : Promise.resolve([])), [data?.view.activeLandmark?.landmarkId])
  const [pwOpen, setPwOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (!data) return <PageSkeleton rows={3} />
  const { view, history, slotHasRentals } = data
  const { bike, activeSlot, activeLandmark, activeRental } = view

  async function run(fn: () => Promise<unknown>, ok: string, after?: () => void) {
    setBusy(true)
    try {
      await fn()
      toast(ok, 'good')
      after?.()
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  const slotState = !activeSlot ? null : activeSlot.status === 'Unreturned' ? { t: '未歸還', tone: 'bad' as const } : activeRental ? { t: '借用中', tone: 'dark' as const } : new Date(activeSlot.openAt) > nowDate() ? { t: '尚未開始', tone: 'neutral' as const } : { t: '開放中', tone: 'good' as const }

  return (
    <div className="pb-10">
      <PageHeader title={api.bikeTitle(bike)} sub={bike.features.join('、')} back="/bikes" right={<Pill tone={bike.status === 'Available' ? 'good' : 'warn'}>{bike.status === 'Available' ? '可開放' : '維修中'}</Pill>} />
      <div className="fade-in space-y-6 px-4 py-4">
        {/* 目前開放時段：固定一個區塊，內容隨狀態變化 */}
        <section>
          <h2 className="mb-2 text-[17px] font-bold">目前開放時段</h2>
          {activeSlot && activeLandmark ? (
            <div className="overflow-hidden rounded-card border border-line">
              <Photo src={activeSlot.initPhoto} alt="停放實景照" className="aspect-[16/9] w-full" />
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <b className="text-base">{activeLandmark.landmarkName}</b>
                  {slotState && <Pill tone={slotState.tone}>{slotState.t}</Pill>}
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  {formatDateTime(activeSlot.openAt)} 起 · {formatTime(activeSlot.returnDeadline)} 前歸還 · 容許 {activeSlot.allowedRadius} 公尺
                </p>
                {alerts.data && alerts.data.length > 0 && (
                  <div className="mt-3 flex gap-2 rounded-xl bg-warn-bg p-3 text-[13px] text-warn">
                    <TriangleAlert size={18} className="mt-0.5 shrink-0" />
                    <span>
                      此地標 {formatDate(alerts.data[0].schedule.scheduledDate)} {alerts.data[0].schedule.startTime}–{alerts.data[0].schedule.endTime} 有淨空排程，請提前收車。
                    </span>
                  </div>
                )}
                {activeRental && (
                  <Link to={`/rental/${activeRental.rentalId}`} className="mt-3 flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
                    查看目前借用
                  </Link>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" size="sm" disabled={slotHasRentals || activeSlot.status !== 'Open'} onClick={() => nav(`/slots/${activeSlot.slotId}/edit`)}>
                    <Pencil size={16} />
                    修改時段
                  </Button>
                  <Button variant="secondary" size="sm" disabled={!!activeRental} onClick={() => setCloseOpen(true)}>
                    結束開放
                  </Button>
                </div>
                <p className="mt-2 min-h-5 text-xs text-muted">{slotHasRentals ? '時段已被借用，無法再修改。' : activeRental ? '需待借車者歸還後才能結束開放。' : ''}</p>
              </div>
            </div>
          ) : (
            <div className="rounded-card bg-soft p-5 text-center">
              <p className="font-semibold">目前未開放</p>
              <p className="mb-4 mt-1 text-sm text-muted">{bike.status === 'Available' ? '停放後，即可開放給同學接力借用。' : '單車維修中，修復後才能開放。'}</p>
              <Button disabled={bike.status !== 'Available'} onClick={() => nav(`/bikes/${id}/open`)}>
                開放借用
              </Button>
            </div>
          )}
        </section>

        <section>
          <InfoRow icon={<KeyRound size={20} />} title="大鎖密碼" sub={`更新於 ${formatDateTime(bike.lockPasswordUpdatedAt)}`} right={<Button size="sm" variant="ghost" onClick={() => { setPw(''); setPwOpen(true) }}>變更</Button>} />
          <InfoRow
            icon={<Clock size={20} />}
            title="單車狀態"
            sub={bike.status === 'Available' ? '可開放借用' : '維修中，暫不開放'}
            right={
              <Button size="sm" variant="ghost" disabled={!!activeSlot} onClick={() => run(() => api.updateBike(id, { status: bike.status === 'Available' ? 'Maintenance' : 'Available' }), '已更新狀態')}>
                {bike.status === 'Available' ? '標示維修' : '恢復可用'}
              </Button>
            }
          />
        </section>

        <section>
          <h2 className="mb-2 text-[17px] font-bold">借用紀錄</h2>
          {history.length === 0 ? (
            <p className="rounded-card bg-soft p-4 text-sm text-muted">尚無借用紀錄</p>
          ) : (
            <ul className="divide-y divide-line rounded-card border border-line">
              {history.slice(0, 8).map((h) => (
                <li key={h.rental.rentalId}>
                  <Link to={`/rental/${h.rental.rentalId}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-soft/60">
                    <div className="min-w-0 flex-1">
                      <b className="block truncate font-semibold">{h.borrower.userName}</b>
                      <span className="flex items-center gap-1 text-[13px] text-muted">
                        <MapPin size={12} />
                        {h.landmark.landmarkName} · {formatDateTime(h.rental.startAt)}
                      </span>
                    </div>
                    <Pill tone={h.rental.status === 'Returned' ? 'good' : h.rental.status === 'Overdue' ? 'bad' : 'dark'}>{h.rental.status === 'Returned' ? '已歸還' : h.rental.status === 'Overdue' ? '逾期' : '借用中'}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <button onClick={() => setRemoveOpen(true)} disabled={!!activeSlot} className="min-h-11 w-full text-sm font-semibold text-bad disabled:text-muted">
          下架此單車
        </button>
      </div>

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title="變更大鎖密碼">
        <div className="pb-2">
          <Field label="新密碼" hint="4 至 6 位數字，儲存後立即生效。">
            <Input id="new-pw" inputMode="numeric" maxLength={6} value={pw} onChange={(e) => setPw(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Button block loading={busy} disabled={pw.length < 4} onClick={() => run(() => api.updateBike(id, { lockPassword: pw }), '密碼已更新', () => setPwOpen(false))}>
            儲存
          </Button>
        </div>
      </Sheet>
      <Sheet open={closeOpen} onClose={() => setCloseOpen(false)} title="結束開放">
        <div className="space-y-4 pb-2">
          <p className="leading-relaxed text-muted">結束後，此單車將不再出現於借車者的搜尋結果。</p>
          <Button block loading={busy} onClick={() => run(() => api.closeSlot(activeSlot!.slotId), '已結束開放', () => setCloseOpen(false))}>
            確認結束
          </Button>
        </div>
      </Sheet>
      <Sheet open={removeOpen} onClose={() => setRemoveOpen(false)} title="下架單車">
        <div className="space-y-4 pb-2">
          <p className="leading-relaxed text-muted">下架後將不再顯示於「我的單車」，歷史借用紀錄會保留。</p>
          <Button block variant="danger" loading={busy} onClick={() => run(() => api.updateBike(id, { status: 'Removed' }), '已下架', () => nav('/bikes', { replace: true }))}>
            確認下架
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
