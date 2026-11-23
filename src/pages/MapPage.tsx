import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bike, ChevronRight, List, LocateFixed, Search, Star, Zap } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { distanceMeters, shortStationName } from '../lib/geo'
import { formatRemaining, formatTime } from '../lib/format'
import { MapView, type MapMarker } from '../components/MapView'
import { SlotCard } from '../components/SlotCard'
import { StationCard } from '../components/StationCard'
import { EmptyState, IconButton, Sheet, Skeleton } from '../components/ui'
import { CAMPUS_CENTER } from '../lib/config'

type Mode = 'bike' | 'yb'

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold shadow-float transition-colors ${active ? 'bg-accent text-white' : 'bg-white text-ink'}`}
    >
      {children}
    </button>
  )
}

export default function MapPage() {
  const nav = useNavigate()
  const { pos, refresh } = usePosition()
  const [mode, setMode] = useState<Mode>('bike')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [focus, setFocus] = useState<{ lat: number; lng: number } | undefined>(undefined)
  // 快捷篩選
  const [hiCredit, setHiCredit] = useState(false)
  const [longTime, setLongTime] = useState(false)
  const [hasBike, setHasBike] = useState(false)
  const [fast, setFast] = useState(false)

  const slots = useAsync(() => api.listOpenSlots(pos), [Math.round(pos.lat * 5000), Math.round(pos.lng * 5000)])
  const stations = useAsync(() => api.listStations(), [])
  const active = useAsync(() => api.getActiveRental(), [])

  const filtered = useMemo(() => {
    const k = q.trim()
    const now = Date.now()
    return (slots.data ?? []).filter((v) => {
      if (k && ![v.landmark.landmarkName, v.owner.userName, ...v.bike.features].some((t) => t.includes(k))) return false
      if (hiCredit && (v.owner.stats.avgOwnerScore ?? 0) < 4.5) return false
      if (longTime && new Date(v.slot.returnDeadline).getTime() - now < 3 * 3600_000) return false
      return true
    })
  }, [slots.data, q, hiCredit, longTime])

  const stationList = useMemo(
    () =>
      (stations.data ?? [])
        .filter((s) => (!hasBike || s.availableRentBikes > 0) && (!fast || s.turnoverPerHour >= 6))
        .map((s) => ({ s, d: distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude) }))
        .sort((a, b) => a.d - b.d)
        .map((x) => x.s),
    [stations.data, hasBike, fast, pos],
  )

  // 統一成「項目」：標記、輪播卡片、對焦點共用同一份順序
  const items = useMemo(() => {
    if (mode === 'yb') {
      return stationList.map((s) => ({
        id: s.sno, lat: s.latitude, lng: s.longitude,
        marker: { id: s.sno, lat: s.latitude, lng: s.longitude, label: `${shortStationName(s.sna)} · ${s.availableRentBikes}輛`, tone: 'station' as const } as MapMarker,
        card: () => <StationCard compact s={s} distanceM={distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude)} />,
      }))
    }
    return filtered.map((v) => {
      const id = String(v.slot.slotId)
      return {
        id, lat: v.slot.initLat, lng: v.slot.initLng,
        marker: { id, lat: v.slot.initLat, lng: v.slot.initLng, label: `至 ${formatTime(v.slot.returnDeadline)}`, tone: v.inUse ? ('muted' as const) : ('default' as const) } as MapMarker,
        card: () => <SlotCard v={v} compact onClick={() => nav(`/slot/${id}`)} />,
      }
    })
  }, [mode, filtered, stationList, pos, nav])

  const markers = useMemo(() => items.map((i) => i.marker), [items])
  const activeId = items.find((i) => i.id === sel)?.id ?? items[0]?.id ?? null
  const loading = mode === 'bike' ? !slots.data : !stations.data
  const rental = active.data

  // 輪播 ↔ 地圖同步
  const rail = useRef<HTMLDivElement>(null)
  const lock = useRef(0) // 程式捲動期間忽略 scroll 事件
  const timer = useRef<number | undefined>(undefined)

  const scrollToCard = (id: string) => {
    const el = rail.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)
    if (!el) return
    lock.current = Date.now() + 450
    el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }
  const pick = (id: string) => {
    setSel(id)
    const it = items.find((i) => i.id === id)
    if (it) setFocus({ lat: it.lat, lng: it.lng })
    scrollToCard(id)
  }
  const onRailScroll = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const box = rail.current
      if (!box || Date.now() < lock.current) return
      const mid = box.scrollLeft + box.clientWidth / 2
      let best: string | null = null
      let bd = Infinity
      box.querySelectorAll<HTMLElement>('[data-id]').forEach((c) => {
        const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid)
        if (d < bd) {
          bd = d
          best = c.dataset.id ?? null
        }
      })
      if (best && best !== activeId) {
        setSel(best)
        const it = items.find((i) => i.id === best)
        if (it) setFocus({ lat: it.lat, lng: it.lng })
      }
    }, 90)
  }
  // 篩選或模式改變時回到第一張
  useEffect(() => {
    setSel(null)
    rail.current?.scrollTo({ left: 0 })
  }, [mode, q, hiCredit, longTime, hasBike, fast])

  // 向上滑動把手 → 完整列表
  const touchY = useRef<number | null>(null)

  return (
    <div className="relative h-[calc(100dvh-64px-env(safe-area-inset-bottom,0px))] overflow-hidden">
      <MapView cluster className="absolute inset-0" markers={markers} selectedId={activeId} onSelect={pick} me={pos} center={focus ?? CAMPUS_CENTER} zoom={17} />

      {/* 上方：搜尋、快捷篩選 */}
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
        <div className="no-scrollbar pointer-events-auto -mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <Chip active={mode === 'bike'} onClick={() => setMode('bike')}>附近單車</Chip>
          <Chip active={mode === 'yb'} onClick={() => setMode('yb')}>YouBike 備援</Chip>
          <span className="my-2 w-px shrink-0 bg-line" aria-hidden="true" />
          {mode === 'bike' ? (
            <>
              <Chip active={hiCredit} onClick={() => setHiCredit(!hiCredit)}><Star size={13} className="fill-current" />4.5+ 高信用</Chip>
              <Chip active={longTime} onClick={() => setLongTime(!longTime)}>可借 3 小時以上</Chip>
            </>
          ) : (
            <>
              <Chip active={hasBike} onClick={() => setHasBike(!hasBike)}>有車可借</Chip>
              <Chip active={fast} onClick={() => setFast(!fast)}><Zap size={13} className="fill-current" />換車快</Chip>
            </>
          )}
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

      {/* 下方：定位鈕 + 把手 + 卡片輪播（固定高度） */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[500] flex flex-col items-end gap-2 pb-3">
        <IconButton label="回到目前位置" onClick={() => { refresh(); setFocus({ lat: pos.lat + Math.random() * 1e-7, lng: pos.lng }) }} className="pointer-events-auto mr-3">
          <LocateFixed size={20} />
        </IconButton>
        <div className="w-full">
          <button
            aria-label="展開完整列表"
            onClick={() => setListOpen(true)}
            onTouchStart={(e) => { touchY.current = e.touches[0].clientY }}
            onTouchEnd={(e) => { if (touchY.current != null && touchY.current - e.changedTouches[0].clientY > 24) setListOpen(true); touchY.current = null }}
            className="pointer-events-auto mx-auto flex h-6 w-24 items-center justify-center"
          >
            <span className="h-1 w-10 rounded-full bg-white shadow-float" />
          </button>
          <div ref={rail} onScroll={onRailScroll} className="no-scrollbar pointer-events-auto flex h-[120px] snap-x snap-mandatory gap-3 overflow-x-auto px-3">
            {loading ? (
              <Skeleton className="h-full w-full shrink-0 rounded-card" />
            ) : items.length === 0 ? (
              <div className="fade-in flex h-full w-full shrink-0 flex-col items-center justify-center rounded-card bg-white shadow-sheet">
                <b className="text-base">{mode === 'bike' ? '附近尚無可借單車' : '沒有符合條件的站點'}</b>
                <span className="text-sm text-muted">{mode === 'bike' ? '請調整篩選條件，或改查 YouBike 站點' : '請調整篩選條件'}</span>
              </div>
            ) : (
              items.map((it) => (
                <div key={it.id} data-id={it.id} className="fade-in h-full w-[86%] shrink-0 snap-center">
                  {it.card()}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={mode === 'bike' ? `附近單車（${filtered.length}）` : `YouBike 站點（${stationList.length}）`}>
        <div className="space-y-3 pb-2">
          {mode === 'bike' ? (
            filtered.length ? (
              filtered.map((v) => <SlotCard key={v.slot.slotId} v={v} onClick={() => nav(`/slot/${v.slot.slotId}`)} />)
            ) : (
              <EmptyState icon={<Bike size={26} />} title="附近尚無可借單車" hint="請調整篩選條件，或改查 YouBike 站點。" />
            )
          ) : (
            stationList
              .slice()
              .sort((a, b) => b.turnoverPerHour - a.turnoverPerHour)
              .map((s) => <StationCard key={s.sno} s={s} distanceM={distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude)} onClick={() => { setListOpen(false); pick(s.sno) }} />)
          )}
        </div>
      </Sheet>
    </div>
  )
}
