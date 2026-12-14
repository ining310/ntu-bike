import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Check, ChevronDown, Layers, MapPin, Minus, Plus, TriangleAlert } from 'lucide-react'
import * as api from '../api'
import type { BikeView } from '../types'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { nowDate } from '../lib/clock'
import { DEFAULT_RADIUS, MAX_RADIUS, MIN_RADIUS } from '../lib/config'
import { BikeArt } from '../components/BikeArt'
import { MapView } from '../components/MapView'
import { ParkingPicker, type PickedSpot } from '../components/ParkingPicker'
import { PickerSheet } from '../components/PickerSheet'
import { Button, ErrorState, PageHeader, PageSkeleton, PhotoPicker, Pill, Segmented } from '../components/ui'
import { formatDateTime } from '../lib/format'

/** 地圖標記：只放圖示 */
const PIN_LABEL = '<span style="display:inline-flex;align-items:center;gap:6px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="停放位置"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></span>'

const OPEN_MIN = 7 * 60
const CLOSE_MIN = 22 * 60
const LAST_START = CLOSE_MIN - 30 // 最晚可指定的開始時間
const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const nowMin = () => {
  const d = nowDate()
  return d.getHours() * 60 + d.getMinutes()
}
const ceil30 = (m: number) => Math.ceil(m / 30) * 30
// 今天起算第 n 天是否為週一至週五（營運日）
const isWeekday = (n: number) => {
  const d = nowDate()
  d.setDate(d.getDate() + n)
  return d.getDay() >= 1 && d.getDay() <= 5
}
const relative = (m: number) => {
  const d = (m - nowMin()) / 60
  if (d <= 0.25) return '現在'
  const r = Math.round(d * 2) / 2
  return `約 ${r} 小時後`
}

function bikeState(v: BikeView): { text: string; ok: boolean } {
  if (v.bike.status === 'Maintenance') return { text: '維修中', ok: false }
  if (v.activeSlot) return { text: v.activeRental ? '借用中' : new Date(v.activeSlot.openAt) > nowDate() ? '尚未開始' : '開放中', ok: false }
  return { text: '可開放', ok: true }
}
const bikeLabel = (v: BikeView) => api.bikeTitle(v.bike)

/** 新增開放時段（/bikes/:bikeId/open）或修改尚未被借用的時段（/slots/:slotId/edit） */
export default function SlotFormPage() {
  const { bikeId, slotId } = useParams()
  const editing = !!slotId
  const nav = useNavigate()
  const { toast } = useApp()
  const landmarks = useAsync(() => api.listLandmarks(), [])
  const edit = useAsync(() => (editing ? api.getSlotForEdit(Number(slotId)) : Promise.resolve(null)), [slotId])
  const bikes = useAsync(() => api.listMyBikes(), [])

  // 開始時間：預設「立即」；非營運時間改為指定時間（今天或明天），最晚到明天
  const now0 = nowMin()
  const todayOk = isWeekday(0)
  const tomorrowOk = isWeekday(1)
  const canNow = todayOk && now0 >= OPEN_MIN && now0 < CLOSE_MIN
  const todayFirst = Math.max(OPEN_MIN, ceil30(now0 + 30))
  const canToday = todayOk && todayFirst <= LAST_START
  const closedDays = !canNow && !canToday && !tomorrowOk // 週末或平日晚上遇到隔天是週末：無法開放
  const [startMode, setStartMode] = useState<'now' | 'later'>(canNow ? 'now' : 'later')
  const [startDay, setStartDay] = useState<'0' | '1'>(canNow || canToday ? '0' : '1')
  const [startMin, setStartMin] = useState(canToday ? todayFirst : OPEN_MIN)
  const [startLocked, setStartLocked] = useState(false) // 編輯已開始的時段：開始時間不可改
  const startLo = startDay === '0' ? todayFirst : OPEN_MIN
  const immediate = startMode === 'now' || startLocked
  const dayOff = immediate ? 0 : Number(startDay)
  const baseM = immediate ? now0 : startMin

  const minM = Math.min(CLOSE_MIN, ceil30(baseM + 30))
  const maxM = CLOSE_MIN
  const clampM = (m: number) => Math.min(maxM, Math.max(minM, m))

  const [pickedBike, setPickedBike] = useState<number | null>(bikeId ? Number(bikeId) : null)
  const [landmarkId, setLandmarkId] = useState(0)
  const [minutes, setMinutes] = useState(() => Math.min(CLOSE_MIN, ceil30((canNow ? now0 : canToday ? todayFirst : OPEN_MIN) + 120)))
  const [radius, setRadius] = useState(DEFAULT_RADIUS)
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null)
  const [chosen, setChosen] = useState<PickedSpot | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [pickingLandmark, setPickingLandmark] = useState(false)
  const [moved, setMoved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const alerts = useAsync(() => (landmarkId ? api.getClearanceAlerts(landmarkId) : Promise.resolve([])), [landmarkId])

  // 編輯時帶入既有資料
  useEffect(() => {
    const e = edit.data
    if (!e) return
    const d = new Date(e.slot.returnDeadline)
    setLandmarkId(e.slot.landmarkId)
    setMinutes(d.getHours() * 60 + d.getMinutes())
    const open = new Date(e.slot.openAt)
    if (open <= nowDate()) setStartLocked(true)
    else {
      const days = Math.round((new Date(open).setHours(0, 0, 0, 0) - nowDate().setHours(0, 0, 0, 0)) / 86400000)
      setStartMode('later')
      setStartDay(days >= 1 ? '1' : '0')
      setStartMin(open.getHours() * 60 + open.getMinutes())
    }
    setRadius(e.slot.allowedRadius)
    setSpot({ lat: e.slot.initLat, lng: e.slot.initLng })
    setPhoto(e.slot.initPhoto)
    setMoved(true)
  }, [edit.data])

  // 新增時預設選第一個地標與第一台可開放的單車
  useEffect(() => {
    if (!editing && landmarks.data?.length && !landmarkId) setLandmarkId(landmarks.data[0].landmarkId)
  }, [editing, landmarks.data, landmarkId])
  useEffect(() => {
    if (editing || !bikes.data) return
    const ok = bikes.data.filter((v) => bikeState(v).ok)
    if (pickedBike == null || !ok.some((v) => v.bike.bikeId === pickedBike)) setPickedBike(ok[0]?.bike.bikeId ?? null)
  }, [editing, bikes.data, pickedBike])

  // 開始時間後移時，歸還時間不得早於最短間隔
  useEffect(() => setMinutes((m) => Math.min(maxM, Math.max(m, minM))), [minM, maxM])
  useEffect(() => setStartMin((m) => Math.min(LAST_START, Math.max(startLo, m))), [startLo])

  const landmark = landmarks.data?.find((l) => l.landmarkId === landmarkId)
  // 預設停放位置為地標中心；手動調整後不再跟隨
  useEffect(() => {
    if (landmark && !moved) setSpot({ lat: landmark.centerLat, lng: landmark.centerLng })
  }, [landmark, moved])

  const markers = useMemo(() => (spot ? [{ id: 'spot', lat: spot.lat, lng: spot.lng, label: PIN_LABEL, tone: 'spot' as const }] : []), [spot])

  if (landmarks.error) return <ErrorState message={landmarks.error.message} onRetry={landmarks.reload} />
  if (edit.error) return <ErrorState message={edit.error.message} onRetry={edit.reload} />
  if (bikes.error) return <ErrorState message={bikes.error.message} onRetry={bikes.reload} />
  if (!landmarks.data || !bikes.data || (editing && !edit.data)) return <PageSkeleton rows={4} />

  const myBikes = bikes.data
  const bid = editing ? edit.data?.bike.bikeId : pickedBike
  const picked = myBikes.find((v) => v.bike.bikeId === bid)
  const alert = alerts.data?.[0]
  const chips = [60, 120, 180].map((d) => ({ m: ceil30(baseM + d), label: `${d / 60} 小時` })).filter((c) => c.m >= minM && c.m <= maxM)
  const ready = !!photo && !!spot && !!bid && (editing || !closedDays)

  async function submit() {
    if (!spot || !bid) return
    setBusy(true)
    setErr('')
    const d = nowDate()
    d.setDate(d.getDate() + dayOff)
    const open = new Date(d)
    open.setHours(Math.floor(startMin / 60), startMin % 60, 0, 0)
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
    const input = {
      landmarkId, returnDeadline: d.toISOString(), initLat: spot.lat, initLng: spot.lng, initPhoto: photo, allowedRadius: radius,
      ...(startLocked ? {} : { openAt: startMode === 'now' ? null : open.toISOString() }),
    }
    try {
      if (editing) await api.updateSlot(Number(slotId), input)
      else await api.createSlot({ ...input, bikeId: bid })
      toast(editing ? '已更新開放時段' : '已開放借用', 'good')
      nav(`/bikes/${bid}`, { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const single = editing || myBikes.length === 1

  return (
    <div className="pb-[calc(96px+env(safe-area-inset-bottom))]">
      <PageHeader title={editing ? '修改開放時段' : '開放借用'} sub="限當日歸還 · 營運時間 週一至週五 07:00–22:00" />
      <div className="fade-in px-4 py-3.5">
        {/* 單車：只有一台就直接顯示；多台可選 */}
        <p className="mb-2 text-sm font-semibold">{single ? '開放的單車' : '選擇要開放的單車'}</p>
        {single ? (
          picked ? (
            <div className="flex items-center gap-3 rounded-2xl bg-soft p-2">
              <div className="h-[62px] w-[84px] shrink-0 overflow-hidden rounded-xl">
                <BikeArt features={picked.bike.features} />
              </div>
              <div className="min-w-0 flex-1">
                <b className="block truncate font-semibold">{bikeLabel(picked)}</b>
                <small className="block truncate text-[12.5px] text-muted">{picked.bike.features.join('、')}</small>
              </div>
              <Pill tone="good">{editing ? '開放中' : '可開放'}</Pill>
            </div>
          ) : (
            <div className="rounded-2xl bg-soft p-4 text-sm text-muted">目前沒有可開放的單車，請先到「我的單車」新增，或等待目前時段結束。</div>
          )
        ) : (
          <div role="radiogroup" aria-label="選擇要開放的單車" className="no-scrollbar -mx-0.5 flex gap-2.5 overflow-x-auto px-0.5 pb-1.5">
            {myBikes.map((v) => {
              const st = bikeState(v)
              const on = pickedBike === v.bike.bikeId
              return (
                <button
                  key={v.bike.bikeId}
                  role="radio"
                  aria-checked={on}
                  aria-disabled={!st.ok}
                  disabled={!st.ok}
                  onClick={() => setPickedBike(v.bike.bikeId)}
                  className={`w-[136px] shrink-0 overflow-hidden rounded-2xl border-[1.5px] bg-white text-left ${on ? 'border-ink shadow-[0_0_0_1px_var(--color-ink)]' : 'border-line'} ${st.ok ? '' : 'cursor-not-allowed opacity-50'}`}
                >
                  <div className="h-[76px]">
                    <BikeArt features={v.bike.features} />
                  </div>
                  <div className="px-2.5 pb-2 pt-1.5">
                    <b className="block truncate text-[13.5px] font-semibold">{bikeLabel(v)}</b>
                    <small className="block text-[11.5px] text-muted">{st.text}</small>
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* 開始時間 */}
        <div className="mt-2.5 rounded-2xl bg-soft px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">開始時間</p>
            {startLocked ? (
              <p className="text-sm font-semibold">已開始（{edit.data ? formatDateTime(edit.data.slot.openAt) : ''} 起）</p>
            ) : (
              <Segmented
                small
                className="w-[168px]"
                value={startMode}
                onChange={setStartMode}
                options={[{ value: 'now', label: '立即', disabled: !canNow }, { value: 'later', label: '指定時間' }]}
              />
            )}
          </div>
          {!startLocked && closedDays && !editing && (
            <p role="alert" className="mt-2 text-xs font-medium text-warn">
              週末不營運，請於週一至週五開放借用。
            </p>
          )}
          {!startLocked && startMode === 'later' && !closedDays && (
            <div className="mt-2 flex items-center gap-2.5">
              <Segmented
                small
                className="w-[128px]"
                value={startDay}
                onChange={(v) => {
                  setStartDay(v)
                  setStartMin(v === '1' ? OPEN_MIN : todayFirst)
                }}
                options={[{ value: '0', label: '今天', disabled: !canToday }, { value: '1', label: '明天', disabled: !tomorrowOk }]}
              />
              <p className="flex-1 text-right text-xl font-semibold tabular-nums">{fmt(startMin)}</p>
              <button aria-label="提早 30 分鐘開始" disabled={startMin <= startLo} onClick={() => setStartMin(Math.max(startLo, startMin - 30))} className="grid size-9 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.18)] disabled:opacity-35">
                <Minus size={16} strokeWidth={2} />
              </button>
              <button aria-label="延後 30 分鐘開始" disabled={startMin >= LAST_START} onClick={() => setStartMin(Math.min(LAST_START, startMin + 30))} className="grid size-9 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.18)] disabled:opacity-35">
                <Plus size={16} strokeWidth={2} />
              </button>
            </div>
          )}
        </div>

        {/* 最晚歸還時間 */}
        <div className="mt-2.5 rounded-2xl bg-soft px-3.5 py-3">
          <div className="flex items-center justify-between gap-2.5">
            <div>
              <p className="text-xs text-muted">最晚歸還時間{maxM !== CLOSE_MIN ? `（最晚 ${fmt(maxM)}）` : ''}</p>
              <p className="text-[28px] font-semibold leading-[1.15] tabular-nums">
                {fmt(minutes)}
                <small className="ml-1.5 text-[12.5px] font-normal text-muted">{minutes >= CLOSE_MIN ? '營運結束前' : dayOff ? '明天' : relative(minutes)}</small>
              </p>
            </div>
            <div className="flex gap-2">
              <button aria-label="提早 30 分鐘" disabled={minutes <= minM} onClick={() => setMinutes(clampM(minutes - 30))} className="grid size-10 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.18)] disabled:opacity-35">
                <Minus size={18} strokeWidth={2} />
              </button>
              <button aria-label="延後 30 分鐘" disabled={minutes >= maxM} onClick={() => setMinutes(clampM(minutes + 30))} className="grid size-10 place-items-center rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.18)] disabled:opacity-35">
                <Plus size={18} strokeWidth={2} />
              </button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {[...chips, { m: CLOSE_MIN, label: '22:00' }].filter((c, i, a) => a.findIndex((x) => x.m === c.m) === i && c.m >= minM && c.m <= maxM).map((c) => (
              <button key={c.m} onClick={() => setMinutes(c.m)} aria-pressed={minutes === c.m} className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-[13px] ${minutes === c.m ? 'bg-accent font-semibold text-white' : 'bg-white font-medium'}`}>
                {minutes === c.m && <Check size={14} strokeWidth={2.4} />}
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* 停放位置 */}
        <p className="mb-2 mt-4 flex items-baseline gap-2 text-sm font-semibold">
          停放位置
          <small className="text-xs font-normal text-muted">調整位置查看需求</small>
        </p>
        <div className="relative h-[150px] overflow-hidden rounded-[18px]">
          <MapView className="size-full" interactive={false} markers={markers} circle={spot ? { ...spot, radius } : null} center={spot ?? undefined} zoom={18} />
          <button onClick={() => setPicking(true)} className="absolute right-2.5 top-2.5 z-[500] flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[13px] font-semibold text-white shadow-float">
            <Layers size={15} strokeWidth={2} />
            調整位置
          </button>
          {chosen && (
            <span className="absolute bottom-2.5 left-2.5 z-[500] flex h-[30px] items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-semibold shadow-float">
              <Check size={14} strokeWidth={2.4} />
              {fmt(chosen.hour * 60)} 前後平日每小時被借 {chosen.perHour} 次
            </span>
          )}
        </div>
        <button type="button" onClick={() => setPickingLandmark(true)} aria-haspopup="dialog" aria-label="停放地標" className="mt-2.5 flex h-[46px] w-full items-center gap-2.5 rounded-[14px] bg-soft px-3.5 text-left text-[15px] font-semibold">
          <MapPin size={20} />
          <span className="flex-1 truncate">{landmark?.landmarkName ?? '—'}</span>
          <span className="text-xs font-medium text-muted">停放地標</span>
          <ChevronDown size={18} />
        </button>
        <PickerSheet
          open={pickingLandmark}
          title="選擇停放地標"
          searchPlaceholder="搜尋地標"
          options={landmarks.data.map((l) => ({ value: l.landmarkId, label: l.landmarkName }))}
          value={landmarkId}
          onClose={() => setPickingLandmark(false)}
          onPick={(id) => {
            setLandmarkId(id)
            setMoved(false)
            setChosen(null)
            setPickingLandmark(false)
          }}
        />
        {/* 淨空提醒：固定一格，內容隨地標變化 */}
        <div className={`flex min-h-8 items-center gap-2 px-1 pt-1 text-[12.5px] ${alert ? 'font-medium text-warn' : 'text-muted'}`}>
          {alert ? <TriangleAlert size={16} className="shrink-0" /> : <Check size={16} className="shrink-0" />}
          <span>{alert ? `${alert.schedule.scheduledDate.slice(5).replace('-', '/')} ${alert.schedule.startTime}–${alert.schedule.endTime} 有淨空排程，請避開或提前收車。` : '此地標近期無淨空排程'}</span>
        </div>

        {/* 容許還車範圍 */}
        <div className="mt-2.5 rounded-2xl bg-soft px-3.5 py-3">
          <div className="flex items-center justify-between">
            <b className="text-sm font-semibold">容許還車範圍</b>
            <b className="text-lg font-semibold tabular-nums">{radius} 公尺</b>
          </div>
          <input type="range" min={MIN_RADIUS} max={MAX_RADIUS} step={10} value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="容許還車半徑" className="mt-1 h-8 w-full" style={{ accentColor: 'var(--color-accent)' }} />
          <p className="text-xs text-muted">借車者需在停放點 {MIN_RADIUS}–{MAX_RADIUS} 公尺內還車。</p>
        </div>

        <div className="mt-2.5">
          <PhotoPicker compact value={photo} onChange={setPhoto} label="停放實景照片" hint="拍到單車與周圍特徵，必填" />
        </div>
        {err && (
          <p role="alert" className="mt-2 text-sm font-medium text-bad">
            {err}
          </p>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-[480px] items-center gap-3 border-t border-line bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <div className="min-w-0 flex-1">
          <b className="block text-base font-semibold leading-tight">{fmt(minutes)} 前歸還</b>
          <small className="block truncate text-[12.5px] text-muted">
            半徑 {radius} 公尺{photo ? '' : ' · 尚缺照片'}
          </small>
        </div>
        <Button loading={busy} disabled={!ready} onClick={submit} className="min-w-[128px]">
          {editing ? '儲存變更' : '開放借用'}
        </Button>
      </div>

      {picking && (
        <ParkingPicker
          initial={spot}
          bikeLabel={picked ? bikeLabel(picked) : '單車'}
          landmarkName={landmark?.landmarkName ?? ''}
          startMin={baseM}
          endMin={minutes}
          dayOffset={dayOff}
          onClose={() => setPicking(false)}
          onConfirm={(s) => {
            setSpot({ lat: s.lat, lng: s.lng })
            setChosen(s)
            setMoved(true)
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}
