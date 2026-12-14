import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import * as api from '../api'
import type { ParkingDemand, ParkingSpot } from '../api'
import { useAsync } from '../lib/useAsync'
import { nowDate } from '../lib/clock'
import { CAMPUS_CENTER } from '../lib/config'
import { MapView, type MapMarker } from './MapView'
import { Button, Skeleton } from './ui'

export interface PickedSpot {
  lat: number
  lng: number
  name: string
  perHour: number
  hour: number
}

const NOW_H = () => {
  const d = nowDate()
  return d.getHours() + d.getMinutes() / 60
}
const fmtH = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`
const relH = (h: number) => {
  const d = h - NOW_H()
  if (d < -0.25) return '已過'
  if (d <= 0.25) return '現在'
  const r = Math.round(d * 2) / 2
  return `約 ${r} 小時後`
}
const fmtM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const SWATCH = [0, 14, 28, 46, 70]

interface Props {
  initial: { lat: number; lng: number } | null
  bikeLabel: string
  landmarkName: string
  startMin: number // 開放期間（當天的分鐘數）
  endMin: number
  dayOffset: number // 0 今天、1 明天
  onClose: () => void
  onConfirm: (s: PickedSpot) => void
}

/** 調整停放位置：以離散熱力格顯示各時段的借車需求，並推薦前三名。全螢幕步驟，返回時表單內容保留。 */
export function ParkingPicker({ initial, bikeLabel, landmarkName, startMin, endMin, dayOffset, onClose, onConfirm }: Props) {
  // 預設在開放期間的中間
  const [hour, setHour] = useState(Math.min(22, Math.max(7, Math.round((startMin + endMin) / 60) / 2)))
  const [spot, setSpot] = useState<ParkingSpot | null>(null)
  const [showStations, setShowStations] = useState(true)
  const last = useRef<ParkingDemand | null>(null)
  const demand = useAsync(() => api.getParkingDemand(hour), [hour])
  if (demand.data) last.current = demand.data
  const d = demand.data ?? last.current

  // 換時段時，已選位置重新評估
  useEffect(() => {
    if (spot) void api.getParkingScore(hour, spot.lat, spot.lng).then(setSpot)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hour])

  // YouBike 站點：此時段平日常沒車的站（缺車比例 20% 以上）才標示，沒車比例愈高顏色愈醒目
  const stationMarkers: MapMarker[] = showStations
    ? (d?.stations ?? [])
        .filter((st) => st.shortage >= 0.2)
        .map((st) => ({ id: `y${st.sno}`, lat: st.lat, lng: st.lng, label: `缺車 ${Math.round(st.shortage * 100)}%`, tone: 'station' as const, level: st.shortage >= 0.5 ? ('empty' as const) : ('low' as const) }))
    : []
  const markers: MapMarker[] = [
    ...stationMarkers,
    ...(d?.top ?? []).map((t, i) => ({ id: `r${i}`, lat: t.lat, lng: t.lng, label: String(i + 1), tone: 'rank' as const })),
    ...(spot ? [{ id: 'spot', lat: spot.lat, lng: spot.lng, label: '停放位置', tone: 'landmark' as const }] : []),
  ]
  // 滑桿上標示車主的開放期間（07:00–22:00 為全長）
  const periodLeft = Math.max(0, ((startMin - 420) / 900) * 100)
  const periodWidth = Math.max(1, Math.min(100, ((endMin - 420) / 900) * 100) - periodLeft)
  const inPeriod = hour * 60 >= startMin - 15 && hour * 60 <= endMin + 15

  const rankIdx = spot && d ? d.top.findIndex((t) => Math.abs(t.lat - spot.lat) < 1e-7 && Math.abs(t.lng - spot.lng) < 1e-7) : -1

  async function pickAt(lat: number, lng: number) {
    setSpot(await api.getParkingScore(hour, lat, lng))
  }

  return (
    <div className="fade-in fixed inset-x-0 bottom-0 top-[var(--clock-h)] z-[1400] mx-auto flex max-w-[480px] flex-col bg-white" role="dialog" aria-label="調整停放位置">
      <header className="flex h-[60px] shrink-0 items-center gap-2 border-b border-line px-2.5 pt-[env(safe-area-inset-top)] box-content">
        <button aria-label="返回" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-soft">
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-base font-semibold leading-tight">調整停放位置</b>
          <small className="block truncate text-xs text-muted">
            {bikeLabel} · {landmarkName}
          </small>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <MapView
          className="absolute inset-0"
          center={initial ?? CAMPUS_CENTER}
          zoom={17}
          markers={markers}
          selectedId={rankIdx >= 0 ? `r${rankIdx}` : null}
          onSelect={(id) => {
            if (id[0] === 'r' && d) {
              const t = d.top[Number(id.slice(1))]
              if (t) setSpot({ ...t })
            }
          }}
          onMapClick={pickAt}
          cells={d?.cells}
          cellMeters={d?.cellMeters}
        />
        <div className="pointer-events-none absolute left-3.5 top-3 z-[500] flex h-[34px] items-center gap-2 rounded-full bg-white px-3 text-xs font-medium text-muted shadow-float">
          <span>需求</span>
          <span className="flex gap-0.5" aria-hidden="true">
            {SWATCH.map((p, i) => (
              <i key={i} className="block size-3.5 rounded border border-line" style={{ background: i ? `color-mix(in srgb, var(--color-accent) ${p}%, transparent)` : '#fff' }} />
            ))}
          </span>
          <span>低 → 高</span>
        </div>
        <button
          onClick={() => setShowStations(!showStations)}
          aria-pressed={showStations}
          className={`absolute right-3.5 top-3 z-[500] flex h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium shadow-float ${showStations ? 'bg-accent text-white' : 'bg-white text-muted'}`}
        >
          {showStations && <Check size={14} strokeWidth={2.4} />}
          YouBike 缺車
        </button>
      </div>

      <div className="relative z-[600] shrink-0 rounded-t-[24px] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3.5 shadow-sheet">
        <div className="mb-2.5">
          <div className="flex items-baseline justify-between text-[12.5px] text-muted">
            <span>
              <b className="mr-1.5 text-xl font-semibold tabular-nums text-ink">{fmtH(hour)}</b>
              {inPeriod ? (dayOffset ? '明天' : relH(hour)) : '不在開放期間'}
            </span>
            <span>
              開放 {fmtM(startMin)}–{fmtM(endMin)}
            </span>
          </div>
          <input type="range" min={7} max={22} step={0.5} value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label="想被借出的時間" className="h-[30px] w-full" style={{ accentColor: 'var(--color-accent)' }} />
          <div className="px-2" aria-hidden="true">
            <div className="relative h-1.5 rounded-full bg-line">
              <i className="absolute inset-y-0 rounded-full bg-accent/40" style={{ left: `${periodLeft}%`, width: `${periodWidth}%` }} />
            </div>
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted">
            <span>07:00</span>
            <span>12:00</span>
            <span>17:00</span>
            <span>22:00</span>
          </div>
        </div>

        {!d ? (
          <Skeleton className="mb-2.5 h-[78px] w-full" />
        ) : d.top.length ? (
          <div className="mb-2.5 grid grid-cols-3 gap-2">
            {d.top.map((t, i) => (
              <button key={i} onClick={() => setSpot({ ...t })} className={`block rounded-2xl bg-soft p-2 text-left ${rankIdx === i ? 'bg-ink/10 outline outline-[1.5px] outline-ink' : ''}`}>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight">
                  <i className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[11px] not-italic text-white">{i + 1}</i>
                  <span className="truncate">{t.name.replace(/附近$/, '')}</span>
                </span>
                <b className="mt-0.5 block text-xl font-semibold leading-tight">{t.perHour} 次</b>
                <small className="text-[11px] text-muted">平日每小時被借</small>
              </button>
            ))}
          </div>
        ) : (
          <p className="mb-2.5 text-[13px] text-muted">這個時段各處需求都偏低，放哪裡都差不多。</p>
        )}

        <div className="mb-2.5 min-h-[54px] rounded-xl bg-soft px-3 py-2.5 text-[13px]">
          {spot ? (
            <>
              <b className="font-semibold">{spot.name}</b>　{fmtH(hour)} 前後
              <span className="block text-[12.5px] text-muted">{spot.reason}</span>
            </>
          ) : (
            <span className="text-muted">點地圖上任一處，或選一個推薦位置。</span>
          )}
        </div>
        <Button block disabled={!spot} onClick={() => spot && onConfirm({ lat: spot.lat, lng: spot.lng, name: spot.name, perHour: spot.perHour, hour })}>
          <Check size={18} strokeWidth={2.4} />
          使用此位置
        </Button>
      </div>
    </div>
  )
}
