import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bike, ChevronRight, List, LocateFixed, Search } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { distanceMeters, formatDistanceShort } from '../lib/geo'
import { formatRemaining, formatTime } from '../lib/format'
import { MapView, type MapMarker } from '../components/MapView'
import { SlotCard } from '../components/SlotCard'
import { StationCard } from '../components/StationCard'
import { EmptyState, IconButton, Segmented, Sheet, Skeleton } from '../components/ui'
import { CAMPUS_CENTER } from '../lib/config'

export default function MapPage() {
  const nav = useNavigate()
  const { pos, refresh } = usePosition()
  const [mode, setMode] = useState<'bike' | 'yb'>('bike')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [focus, setFocus] = useState<{ lat: number; lng: number } | undefined>(undefined)

  const slots = useAsync(() => api.listOpenSlots(pos), [Math.round(pos.lat * 5000), Math.round(pos.lng * 5000)])
  const stations = useAsync(() => api.listStations(), [])
  const active = useAsync(() => api.getActiveRental(), [])

  const filtered = useMemo(() => {
    const k = q.trim()
    return (slots.data ?? []).filter((v) => !k || [v.landmark.landmarkName, v.owner.userName, ...v.bike.features].some((t) => t.includes(k)))
  }, [slots.data, q])

  const markers: MapMarker[] = useMemo(() => {
    if (mode === 'yb') {
      return (stations.data ?? []).map((s) => ({ id: s.sno, lat: s.latitude, lng: s.longitude, label: `${s.availableRentBikes} 輛`, tone: 'station' as const }))
    }
    return filtered.map((v) => ({
      id: String(v.slot.slotId), lat: v.slot.initLat, lng: v.slot.initLng, label: formatDistanceShort(v.distanceM), tone: v.inUse ? ('muted' as const) : ('default' as const),
    }))
  }, [mode, stations.data, filtered])

  const selSlot = mode === 'bike' ? filtered.find((v) => String(v.slot.slotId) === sel) : undefined
  const selStation = mode === 'yb' ? stations.data?.find((s) => s.sno === sel) : undefined
  const loading = mode === 'bike' ? !slots.data : !stations.data
  const rental = active.data

  return (
    <div className="relative h-[calc(100dvh-64px-env(safe-area-inset-bottom,0px))] overflow-hidden">
      <MapView className="absolute inset-0" markers={markers} selectedId={sel} onSelect={setSel} me={pos} center={focus ?? CAMPUS_CENTER} zoom={17} onMapClick={() => setSel(null)} />

      {/* 上方：搜尋與模式 */}
      <div className="pointer-events-none absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[500] space-y-2.5">
        <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-line bg-white py-1.5 pl-4 pr-1.5 shadow-float">
          <Search size={18} className="shrink-0 text-muted" />
          <input
            aria-label="搜尋地標或車輛特徵"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜尋地標、車輛特徵"
            className="min-w-0 flex-1 bg-transparent py-2 text-[15px] placeholder:text-muted focus:outline-none"
          />
          <button aria-label="列表檢視" onClick={() => setListOpen(true)} className="grid size-10 place-items-center rounded-full border border-line hover:bg-soft">
            <List size={18} />
          </button>
        </div>
        <div className="pointer-events-auto rounded-full bg-white p-1 shadow-float">
          <Segmented
            className="!bg-transparent !p-0"
            value={mode}
            onChange={(m) => {
              setMode(m)
              setSel(null)
            }}
            options={[
              { value: 'bike', label: '附近單車' },
              { value: 'yb', label: 'YouBike 備援' },
            ]}
          />
        </div>
        {rental && (
          <button onClick={() => nav(`/rental/${rental.rental.rentalId}`)} className="fade-in pointer-events-auto flex w-full items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-left text-white shadow-float">
            <Bike size={20} className="shrink-0" />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm">借用中：{api.bikeTitle(rental.bike)}</b>
              <span className="text-xs text-white/75">{formatTime(rental.slot.returnDeadline)} 前歸還 · {formatRemaining(rental.slot.returnDeadline).text}</span>
            </span>
            <ChevronRight size={18} />
          </button>
        )}
      </div>

      {/* 下方：固定一個位置，內容隨狀態變化 */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[500] flex flex-col items-end gap-3">
        <IconButton label="回到目前位置" onClick={() => { refresh(); setFocus({ lat: pos.lat + Math.random() * 1e-7, lng: pos.lng }) }} className="pointer-events-auto">
          <LocateFixed size={20} />
        </IconButton>
        <div className="pointer-events-auto h-[104px] w-full">
          {loading ? (
            <Skeleton className="h-full w-full rounded-card" />
          ) : selSlot ? (
            <div className="fade-in h-full">
              <SlotCard v={selSlot} compact onClick={() => nav(`/slot/${selSlot.slot.slotId}`)} />
            </div>
          ) : selStation ? (
            <div className="fade-in h-full overflow-hidden rounded-card shadow-sheet">
              <StationCard s={selStation} distanceM={distanceMeters(pos.lat, pos.lng, selStation.latitude, selStation.longitude)} />
            </div>
          ) : (
            <button onClick={() => setListOpen(true)} className="fade-in flex h-full w-full flex-col items-center justify-center rounded-card bg-white shadow-sheet">
              {mode === 'bike' ? (
                filtered.length ? (
                  <>
                    <b className="text-base">附近有 {filtered.length} 台單車可借</b>
                    <span className="text-sm text-muted">點選地圖標記，或查看列表</span>
                  </>
                ) : (
                  <>
                    <b className="text-base">附近尚無可借單車</b>
                    <span className="text-sm text-muted">可改查 YouBike 站點</span>
                  </>
                )
              ) : (
                <>
                  <b className="text-base">校園周邊 {stations.data?.length ?? 0} 個 YouBike 站點</b>
                  <span className="text-sm text-muted">點選標記查看換車率</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={mode === 'bike' ? `附近單車（${filtered.length}）` : 'YouBike 站點'}>
        <div className="space-y-3 pb-2">
          {mode === 'bike' ? (
            filtered.length ? (
              filtered.map((v) => <SlotCard key={v.slot.slotId} v={v} onClick={() => nav(`/slot/${v.slot.slotId}`)} />)
            ) : (
              <EmptyState icon={<Bike size={26} />} title="附近尚無可借單車" hint="請調整搜尋條件，或改查 YouBike 站點。" />
            )
          ) : (
            (stations.data ?? [])
              .slice()
              .sort((a, b) => b.turnoverPerHour - a.turnoverPerHour)
              .map((s) => <StationCard key={s.sno} s={s} distanceM={distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude)} onClick={() => { setSel(s.sno); setListOpen(false) }} />)
          )}
        </div>
      </Sheet>
    </div>
  )
}
