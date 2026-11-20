import { useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, LocateFixed, TriangleAlert } from 'lucide-react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { distanceMeters } from '../lib/geo'
import { MapView } from '../components/MapView'
import { Button, ErrorState, PageHeader, PageSkeleton, PhotoPicker, Pill, Segmented } from '../components/ui'

type Sim = 'real' | 'in' | 'out'

export default function ReturnPage() {
  const { rentalId } = useParams()
  const id = Number(rentalId)
  const nav = useNavigate()
  const { toast, dev } = useApp()
  const { data, error, reload } = useAsync(() => api.getRentalView(id), [id])
  const { pos, loading: locating, refresh } = usePosition()
  const [photo, setPhoto] = useState<string | null>(null)
  const [sim, setSim] = useState<Sim>('real')
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState('')

  const me = useMemo(() => {
    if (!data) return pos
    const { initLat, initLng, allowedRadius } = data.slot
    if (sim === 'in') return { lat: initLat + 0.00004, lng: initLng, source: 'demo' as const }
    // 向北偏移到半徑外約 60 公尺（1 度緯度約 111 km）
    if (sim === 'out') return { lat: initLat + (allowedRadius + 60) / 111000, lng: initLng, source: 'demo' as const }
    return pos
  }, [data, pos, sim])

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (!data) return <PageSkeleton rows={3} />
  if (data.rental.status === 'Returned') return <Navigate to={`/rental/${id}`} replace />

  const { slot, landmark } = data
  const d = distanceMeters(me.lat, me.lng, slot.initLat, slot.initLng)
  const inRange = d <= slot.allowedRadius

  async function submit() {
    setBusy(true)
    setServerErr('')
    try {
      await api.returnRental(id, { lat: me.lat, lng: me.lng, photo })
      toast('還車完成，謝謝你', 'good')
      nav(`/rental/${id}?rate=1`, { replace: true })
    } catch (e) {
      setServerErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-[calc(96px+env(safe-area-inset-bottom))]">
      <PageHeader title="還車" sub={`${api.bikeTitle(data.bike)} · ${landmark.landmarkName}`} />
      <div className="fade-in space-y-6 px-4 py-5">
        <section>
          <h2 className="mb-2 text-[17px] font-bold">1. 拍攝還車照片</h2>
          <PhotoPicker value={photo} onChange={setPhoto} hint="請拍到單車與周圍環境特徵，供下一位使用者尋車。" />
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[17px] font-bold">2. 驗證還車位置</h2>
            <button onClick={refresh} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4">
              <LocateFixed size={16} />
              重新定位
            </button>
          </div>
          <MapView className="h-52 w-full overflow-hidden rounded-card" me={me} circle={{ lat: slot.initLat, lng: slot.initLng, radius: slot.allowedRadius }} markers={[{ id: 'init', lat: slot.initLat, lng: slot.initLng, label: '停放點', tone: 'landmark' }]} center={{ lat: slot.initLat, lng: slot.initLng }} zoom={slot.allowedRadius > 150 ? 17 : 18} />
          <div className={`mt-3 flex items-start gap-3 rounded-card p-4 ${locating ? 'bg-soft' : inRange ? 'bg-good-bg' : 'bg-bad-bg'}`}>
            {locating ? (
              <LocateFixed size={22} className="mt-0.5 text-muted" />
            ) : inRange ? (
              <CheckCircle2 size={22} className="mt-0.5 text-good" />
            ) : (
              <TriangleAlert size={22} className="mt-0.5 text-bad" />
            )}
            <div className="min-w-0 flex-1">
              <b className="block leading-snug">{locating ? '定位中…' : inRange ? '位於容許範圍內' : '超出容許範圍'}</b>
              <span className="text-[13px] text-muted">
                距停放點 {locating ? '—' : Math.round(d)} 公尺（容許 {slot.allowedRadius} 公尺）
              </span>
              {me.source === 'demo' && <span className="block text-xs text-muted">目前使用示範定位</span>}
              {!locating && !inRange && <p className="mt-1 text-[13px] font-medium text-bad">請移動至停放點周圍的指定範圍內。</p>}
            </div>
            <Pill tone={locating ? 'neutral' : inRange ? 'good' : 'bad'}>{locating ? '—' : inRange ? '通過' : '未通過'}</Pill>
          </div>
          {serverErr && <p role="alert" className="mt-2 text-sm font-medium text-bad">{serverErr}</p>}

          {dev && (
            <div className="mt-3 rounded-card border border-dashed border-line p-3">
              <p className="mb-2 text-xs font-semibold text-muted">展示模式：模擬定位</p>
              <Segmented
                value={sim}
                onChange={setSim}
                options={[
                  { value: 'real', label: '實際定位' },
                  { value: 'in', label: '範圍內' },
                  { value: 'out', label: '範圍外' },
                ]}
              />
            </div>
          )}
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-line bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <Button block loading={busy} disabled={!photo || !inRange || locating} onClick={submit}>
          {!photo ? '請先拍攝還車照片' : !inRange ? '尚未進入還車範圍' : '確認還車'}
        </Button>
      </div>
    </div>
  )
}
