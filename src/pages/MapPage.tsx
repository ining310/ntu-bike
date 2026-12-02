import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Bike, ChevronRight, List, LocateFixed, MapPin, Search, Star, Zap } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { distanceMeters } from '../lib/geo'
import { formatRemaining, formatTime } from '../lib/format'
import { MapView, type MapMarker } from '../components/MapView'
import { SlotCard } from '../components/SlotCard'
import { StationCard } from '../components/StationCard'
import { Button, EmptyState, IconButton, Sheet, Skeleton } from '../components/ui'
import { RangeSlider } from '../components/RangeSlider'
import { CAMPUS_CENTER } from '../lib/config'
import { useApp } from '../context/App'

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
  const { user } = useApp()
  const { pos, refresh } = usePosition()
  // 圖層開關：共享車、YouBike 可單獨或同時顯示（至少保留一種）
  const [showBike, setShowBike] = useState(true)
  const [showYb, setShowYb] = useState(true)
  const toggleLayer = (which: 'bike' | 'yb') => {
    if (which === 'bike') { if (showBike && !showYb) return; setShowBike(!showBike) }
    else { if (showYb && !showBike) return; setShowYb(!showYb) }
  }
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [focus, setFocus] = useState<{ lat: number; lng: number } | undefined>(undefined)
  // 快捷篩選
  const [hiCredit, setHiCredit] = useState(false)
  // 歸還時間範圍（半小時為單位的步數，07:00–22:00）；預設全範圍＝不篩選
  const T_MIN = 14, T_MAX = 44
  const [range, setRange] = useState<[number, number]>([T_MIN, T_MAX])
  const [timeOpen, setTimeOpen] = useState(false)
  const timeActive = range[0] !== T_MIN || range[1] !== T_MAX
  const fmtStep = (n: number) => `${String(Math.floor(n / 2)).padStart(2, '0')}:${n % 2 ? '30' : '00'}`
  const [hasBike, setHasBike] = useState(false)
  const [fast, setFast] = useState(false)

  const slots = useAsync(() => api.listOpenSlots(pos), [Math.round(pos.lat * 5000), Math.round(pos.lng * 5000)])
  const stations = useAsync(() => api.listStations(), [])
  const active = useAsync(() => api.getActiveRental(), [])

  const filtered = useMemo(() => {
    const k = q.trim()
    return (slots.data ?? []).filter((v) => {
      if (v.inUse) return false // 使用中不顯示
      if (k && ![v.landmark.landmarkName, v.owner.userName, ...v.bike.features].some((t) => t.includes(k))) return false
      if (hiCredit && (v.owner.stats.avgOwnerScore ?? 0) < 4.5) return false
      if (timeActive) {
        const d = new Date(v.slot.returnDeadline)
        const t = d.getHours() * 2 + d.getMinutes() / 30
        if (t < range[0] || t > range[1]) return false
      }
      return true
    })
  }, [slots.data, q, hiCredit, range])

  const stationList = useMemo(
    () =>
      (stations.data ?? [])
        .filter((s) => (!hasBike || s.availableRentBikes > 0) && (!fast || s.turnoverPerHour >= 6))
        .map((s) => ({ s, d: distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude) }))
        .sort((a, b) => a.d - b.d)
        .map((x) => x.s),
    [stations.data, hasBike, fast, pos],
  )

  // 統一成「項目」：標記、輪播卡片、對焦點共用同一份順序（共享車與站點依距離混排）
  const items = useMemo(() => {
    const out: { id: string; lat: number; lng: number; d: number; kind: 'bike' | 'yb'; marker: MapMarker; card: () => React.ReactNode }[] = []
    if (showYb) {
      for (const s of stationList) {
        const d = distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude)
        out.push({
          id: `yb-${s.sno}`, lat: s.latitude, lng: s.longitude, d, kind: 'yb',
          marker: { id: `yb-${s.sno}`, lat: s.latitude, lng: s.longitude, label: String(s.availableRentBikes), tone: 'station' as const, level: s.availableRentBikes === 0 ? ('empty' as const) : s.availableRentBikes <= 3 ? ('low' as const) : ('ok' as const) },
          card: () => <StationCard compact s={s} distanceM={d} />,
        })
      }
    }
    if (showBike) {
      for (const v of filtered) {
        const id = String(v.slot.slotId)
        out.push({
          id, lat: v.slot.initLat, lng: v.slot.initLng, d: v.distanceM ?? 0, kind: 'bike',
          marker: { id, lat: v.slot.initLat, lng: v.slot.initLng, label: api.bikeTitle(v.bike), tone: 'dot' as const },
          card: () => <SlotCard v={v} compact onClick={() => nav(`/slot/${id}`)} />,
        })
      }
    }
    return out.sort((a, b) => a.d - b.d)
  }, [showBike, showYb, filtered, stationList, pos, nav])

  const markers = useMemo(() => items.map((i) => i.marker), [items])
  const activeId = items.find((i) => i.id === sel)?.id ?? items[0]?.id ?? null
  const loading = (showBike && !slots.data) || (showYb && !stations.data)
  const rental = user ? active.data : null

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
  }, [showBike, showYb, q, hiCredit, range, hasBike, fast])

  // 向上滑動把手 → 完整列表
  const touchY = useRef<number | null>(null)

  if (user?.role === 'Admin') return <Navigate to="/admin" replace />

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
          <Chip active={showBike} onClick={() => toggleLayer('bike')}><Bike size={14} />共享車</Chip>
          <Chip active={showYb} onClick={() => toggleLayer('yb')}><MapPin size={14} />YouBike</Chip>
          <span className="my-2 w-px shrink-0 bg-line" aria-hidden="true" />
          {showBike && (
            <>
              <Chip active={hiCredit} onClick={() => setHiCredit(!hiCredit)}><Star size={13} className="fill-current" />4.5+ 高信用</Chip>
              <Chip active={timeActive} onClick={() => setTimeOpen(true)}>{timeActive ? `歸還 ${fmtStep(range[0])}–${fmtStep(range[1])}` : '歸還時間'}</Chip>
            </>
          )}
          {showYb && (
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
                <b className="text-base">{showBike && !showYb ? '附近尚無可借單車' : '沒有符合條件的項目'}</b>
                <span className="text-sm text-muted">{showBike && !showYb ? '請調整篩選條件，或開啟 YouBike 圖層' : '請調整篩選條件'}</span>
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

      <Sheet open={timeOpen} onClose={() => setTimeOpen(false)} title="歸還時間">
        <div className="space-y-5 pb-2">
          <p className="text-[15px]">
            <b>{fmtStep(range[0])}</b> – <b>{fmtStep(range[1])}</b> <span className="text-muted">前後歸還</span>
          </p>
          <div className="px-1">
            <RangeSlider label="歸還時間" min={T_MIN} max={T_MAX} value={range} onChange={setRange} />
            <div className="mt-1 flex justify-between text-xs text-muted"><span>07:00</span><span>22:00</span></div>
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" block onClick={() => setRange([T_MIN, T_MAX])}>清除</Button>
            <Button block onClick={() => setTimeOpen(false)}>顯示 {filtered.length} 台</Button>
          </div>
        </div>
      </Sheet>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={`附近（${items.length}）`}>
        <div className="space-y-3 pb-2">
          {items.length === 0 ? (
            <EmptyState icon={<Bike size={26} />} title="沒有符合條件的項目" hint="請調整篩選條件，或開啟其他圖層。" />
          ) : (
            items.map((it) => (
              <div key={it.id} className="h-[120px]" onClick={it.kind === 'yb' ? () => { setListOpen(false); pick(it.id) } : undefined}>
                {it.card()}
              </div>
            ))
          )}
        </div>
      </Sheet>
    </div>
  )
}
