import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { LocateFixed, TriangleAlert, CalendarCheck } from 'lucide-react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { CLOSE_HOUR, DEFAULT_RADIUS, MAX_RADIUS, MIN_RADIUS, OPEN_HOUR } from '../lib/config'
import { formatDate, todayAt } from '../lib/format'
import { MapView } from '../components/MapView'
import { Button, ErrorState, Field, Input, PageHeader, PageSkeleton, PhotoPicker, Select } from '../components/ui'

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

function defaultDeadline(dev: boolean): string {
  const d = new Date(Date.now() + 2 * 3600000)
  const limit = todayAt(`${CLOSE_HOUR}:00`)
  if (!dev && d > limit) return `${CLOSE_HOUR}:00`
  return hhmm(d)
}

/** 新增開放時段（/bikes/:bikeId/open）或修改尚未被借用的時段（/slots/:slotId/edit） */
export default function SlotFormPage() {
  const { bikeId, slotId } = useParams()
  const editing = !!slotId
  const nav = useNavigate()
  const { toast, dev } = useApp()
  const { pos, refresh } = usePosition()
  const landmarks = useAsync(() => api.listLandmarks(), [])
  const edit = useAsync(() => (editing ? api.getSlotForEdit(Number(slotId)) : Promise.resolve(null)), [slotId])

  const [landmarkId, setLandmarkId] = useState(0)
  const [time, setTime] = useState(() => defaultDeadline(dev))
  const [radius, setRadius] = useState(DEFAULT_RADIUS)
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [moved, setMoved] = useState(false)

  const bid = editing ? edit.data?.bike.bikeId : Number(bikeId)
  const alerts = useAsync(() => (landmarkId ? api.getClearanceAlerts(landmarkId) : Promise.resolve([])), [landmarkId])

  // 編輯時帶入既有資料
  useEffect(() => {
    const e = edit.data
    if (!e) return
    setLandmarkId(e.slot.landmarkId)
    setTime(hhmm(new Date(e.slot.returnDeadline)))
    setRadius(e.slot.allowedRadius)
    setSpot({ lat: e.slot.initLat, lng: e.slot.initLng })
    setPhoto(e.slot.initPhoto)
    setMoved(true)
  }, [edit.data])

  // 新增時預設選第一個地標
  useEffect(() => {
    if (!editing && landmarks.data?.length && !landmarkId) setLandmarkId(landmarks.data[0].landmarkId)
  }, [editing, landmarks.data, landmarkId])

  const landmark = landmarks.data?.find((l) => l.landmarkId === landmarkId)
  // 選地標時，停放位置預設為地標中心；手動調整後不再跟隨
  useEffect(() => {
    if (landmark && !moved) setSpot({ lat: landmark.centerLat, lng: landmark.centerLng })
  }, [landmark, moved])

  const markers = useMemo(() => (spot ? [{ id: 'spot', lat: spot.lat, lng: spot.lng, label: '停放位置', tone: 'landmark' as const }] : []), [spot])

  if (landmarks.error) return <ErrorState message={landmarks.error.message} onRetry={landmarks.reload} />
  if (edit.error) return <ErrorState message={edit.error.message} onRetry={edit.reload} />
  if (!landmarks.data || (editing && !edit.data)) return <PageSkeleton rows={4} />

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!spot) return
    setBusy(true)
    setErr('')
    const d = new Date()
    const [h, m] = time.split(':').map(Number)
    d.setHours(h, m, 0, 0)
    const input = { landmarkId, returnDeadline: d.toISOString(), initLat: spot.lat, initLng: spot.lng, initPhoto: photo, allowedRadius: radius }
    try {
      if (editing) await api.updateSlot(Number(slotId), input)
      else await api.createSlot({ ...input, bikeId: Number(bikeId) })
      toast(editing ? '已更新開放時段' : '已開放借用', 'good')
      nav(`/bikes/${bid}`, { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const alert = alerts.data?.[0]

  return (
    <div className="pb-[calc(96px+env(safe-area-inset-bottom))]">
      <PageHeader title={editing ? '修改開放時段' : '開放借用'} sub={`營運時間 ${pad(OPEN_HOUR)}:00–${CLOSE_HOUR}:00，限當日歸還`} />
      <form id="slot-form" onSubmit={submit} className="fade-in space-y-2 px-5 py-5">
        <Field label="停放地標">
          <Select id="landmark" value={landmarkId} onChange={(e) => { setLandmarkId(Number(e.target.value)); setMoved(false) }}>
            {landmarks.data.map((l) => (
              <option key={l.landmarkId} value={l.landmarkId}>
                {l.landmarkName}
              </option>
            ))}
          </Select>
        </Field>

        {/* 淨空提醒：固定一個位置，內容隨選擇變化 */}
        <div className={`flex min-h-[60px] items-start gap-3 rounded-card p-4 text-sm ${alert ? 'bg-warn-bg text-warn' : 'bg-soft text-muted'}`}>
          {alert ? <TriangleAlert size={20} className="mt-0.5 shrink-0" /> : <CalendarCheck size={20} className="mt-0.5 shrink-0" />}
          <span>{alert ? `${formatDate(alert.schedule.scheduledDate)} ${alert.schedule.startTime}–${alert.schedule.endTime} 有淨空排程，請避開或提前收車。` : '此地標近期無淨空排程'}</span>
        </div>

        <div className="pt-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-semibold">停放位置</span>
            <button type="button" onClick={() => { refresh(); setSpot({ lat: pos.lat, lng: pos.lng }); setMoved(true) }} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4">
              <LocateFixed size={16} />
              使用目前定位
            </button>
          </div>
          <MapView className="h-56 w-full overflow-hidden rounded-card" markers={markers} circle={spot ? { ...spot, radius } : null} center={spot ?? undefined} zoom={18} onMapClick={(lat, lng) => { setSpot({ lat, lng }); setMoved(true) }} />
          <p className="mt-1 min-h-5 text-xs text-muted">點選地圖調整位置，圓圈為容許還車範圍。</p>
        </div>

        <Field label={`容許還車半徑：${radius} 公尺`} hint={`借車者需在停放點 ${MIN_RADIUS}–${MAX_RADIUS} 公尺範圍內還車。`}>
          <input id="radius" type="range" min={MIN_RADIUS} max={MAX_RADIUS} step={10} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="h-11 w-full" />
        </Field>

        <Field label="最晚歸還時間" hint={`須為今天，最晚 ${CLOSE_HOUR}:00。`}>
          <Input id="deadline" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </Field>

        <div className="pb-2">
          <p className="mb-1.5 text-sm font-semibold">停放實景照片</p>
          <PhotoPicker value={photo} onChange={setPhoto} hint="請拍到單車與周圍環境特徵（地標、招牌等），便於借車者尋車。" />
        </div>
        {err && <p role="alert" className="text-sm font-medium text-bad">{err}</p>}
      </form>
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-line bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <Button type="submit" form="slot-form" block loading={busy} disabled={!photo || !spot}>
          {editing ? '儲存變更' : '開放借用'}
        </Button>
      </div>
    </div>
  )
}
