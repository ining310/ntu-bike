import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowUpDown, Bike, Check, ChevronRight, LocateFixed, MapPin, Search, SlidersHorizontal, X } from 'lucide-react'
import * as api from '../api'
import type { SlotView, StationView } from '../types'
import { useAsync } from '../lib/useAsync'
import { usePolling } from '../lib/usePolling'
import { usePosition } from '../lib/usePosition'
import { distanceMeters, walkMinutes } from '../lib/geo'
import { formatRemaining, formatTime, maskName } from '../lib/format'
import { CAMPUS_CENTER } from '../lib/config'
import { MapView, type MapBounds, type MapMarker } from '../components/MapView'
import { DragSheet, type SnapKey } from '../components/DragSheet'
import { BikeRow, BikeSummary, StationRow, StationSummary } from '../components/MapCards'
import { MapSearch } from '../components/MapSearch'
import { DEFAULT_FILTERS, MapFilter, filterCount, type MapFilters } from '../components/MapFilter'
import { turnoverLabel } from '../components/StationCard'
import { EmptyState, Segmented, Skeleton } from '../components/ui'
import { useApp } from '../context/App'

type Layer = 'all' | 'bike' | 'yb'
type SortKey = 'dist' | 'ret' | 'score' | 'bikes' | 'rate' | 'bikefirst' | 'ybfirst'

const BIKE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>'

const SORTS: Record<Layer, { value: SortKey; label: string }[]> = {
  all: [
    { value: 'dist', label: '距離最近' },
    { value: 'bikefirst', label: '共享車優先' },
    { value: 'ybfirst', label: 'YouBike 優先' },
  ],
  bike: [
    { value: 'dist', label: '距離最近' },
    { value: 'ret', label: '歸還最晚' },
    { value: 'score', label: '評分最高' },
  ],
  yb: [
    { value: 'dist', label: '距離最近' },
    { value: 'bikes', label: '可借最多' },
    { value: 'rate', label: '換車最快' },
  ],
}

type BikeItem = { kind: 'bike'; id: string; d: number; v: SlotView }
type YbItem = { kind: 'yb'; id: string; d: number; s: StationView }
type Item = BikeItem | YbItem

const bikeMatches = (v: SlotView, k: string) => !k || [v.landmark.landmarkName, maskName(v.owner.userName), ...v.bike.features].join('').includes(k)
const inBounds = (b: MapBounds, lat: number, lng: number) => lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east

const halfHour = (iso: string) => {
  const d = new Date(iso)
  return d.getHours() * 2 + d.getMinutes() / 30
}

export default function MapPage() {
  const nav = useNavigate()
  const { user } = useApp()
  const { pos, refresh } = usePosition()
  const [layer, setLayer] = useState<Layer>('all')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [snap, setSnap] = useState<SnapKey>('peek')
  const [filters, setFilters] = useState<MapFilters>(DEFAULT_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [sort, setSort] = useState<SortKey>('dist')
  const [sortOpen, setSortOpen] = useState(false)
  const [view, setView] = useState<MapBounds | null>(null) // 使用者目前看到的地圖範圍
  const [area, setArea] = useState<MapBounds | null>(null) // 已套用的「搜尋此區域」
  const [focus, setFocus] = useState<{ lat: number; lng: number } | undefined>(undefined)

  const slots = useAsync(() => api.listOpenSlots(pos), [Math.round(pos.lat * 5000), Math.round(pos.lng * 5000)])
  const stations = useAsync(() => api.listStations(), [])
  // 站點（YouBike 快照以分鐘為單位）與共享車皆每分鐘更新；只更新資料，不重置選取與地圖位置
  usePolling(() => {
    stations.reload()
    slots.reload()
  }, 60_000)
  const active = useAsync(() => api.getActiveRental(), [user?.userId])

  const sortOpts = SORTS[layer]
  const sortKey: SortKey = sortOpts.some((o) => o.value === sort) ? sort : 'dist'

  const items = useMemo<Item[]>(() => {
    const k = q.trim().replace(/\s/g, '')
    const f = filters
    const bikes: BikeItem[] =
      layer === 'yb'
        ? []
        : (slots.data ?? [])
            .filter((v) => {
              if (v.inUse) return false // 使用中不顯示
              if (f.hi && (v.owner.stats.avgOwnerScore ?? 0) < 4.5) return false
              const t = halfHour(v.slot.returnDeadline)
              if (t < f.t[0] || t > f.t[1]) return false
              return bikeMatches(v, k)
            })
            .map((v) => ({ kind: 'bike' as const, id: `b${v.slot.slotId}`, d: v.distanceM ?? 0, v }))
    const sts: YbItem[] =
      layer === 'bike'
        ? []
        : (stations.data ?? [])
            .filter((s) => (!f.has || s.availableRentBikes > 0) && (!f.fast || turnoverLabel(s.turnoverPerHour).tone === 'good') && (!k || s.sna.replace(/\s/g, '').includes(k)))
            .map((s) => ({ kind: 'yb' as const, id: `s${s.sno}`, d: distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude), s }))
    const byD = (a: Item, b: Item) => a.d - b.d
    if (sortKey === 'ret') bikes.sort((a, b) => (a.v.slot.returnDeadline < b.v.slot.returnDeadline ? 1 : -1) || a.d - b.d)
    else if (sortKey === 'score') bikes.sort((a, b) => (b.v.owner.stats.avgOwnerScore ?? 0) - (a.v.owner.stats.avgOwnerScore ?? 0) || a.d - b.d)
    else bikes.sort(byD)
    if (sortKey === 'bikes') sts.sort((a, b) => b.s.availableRentBikes - a.s.availableRentBikes || a.d - b.d)
    else if (sortKey === 'rate') sts.sort((a, b) => b.s.turnoverPerHour - a.s.turnoverPerHour || a.d - b.d)
    else sts.sort(byD)
    if (sortKey === 'bikefirst') return [...bikes, ...sts]
    if (sortKey === 'ybfirst') return [...sts, ...bikes]
    return layer === 'all' ? [...bikes, ...sts].sort(byD) : [...bikes, ...sts]
  }, [slots.data, stations.data, layer, filters, q, sortKey, pos])

  const markers = useMemo<MapMarker[]>(
    () =>
      items.map((it) =>
        it.kind === 'bike'
          ? { id: it.id, lat: it.v.slot.initLat, lng: it.v.slot.initLng, label: `${api.bikeTitle(it.v.bike)} ${it.v.landmark.landmarkName}`, tone: 'dot' as const }
          : {
              id: it.id,
              lat: it.s.latitude,
              lng: it.s.longitude,
              label: `${BIKE_SVG}${it.s.availableRentBikes}`,
              tone: 'station' as const,
              level: it.s.availableRentBikes === 0 ? ('empty' as const) : it.s.availableRentBikes <= 3 ? ('low' as const) : ('ok' as const),
            },
      ),
    [items],
  )

  // 列表只顯示套用區域內的項目；地圖標記不受區域限制
  const listed = useMemo(
    () => (area ? items.filter((it) => (it.kind === 'bike' ? inBounds(area, it.v.slot.initLat, it.v.slot.initLng) : inBounds(area, it.s.latitude, it.s.longitude))) : items),
    [items, area],
  )

  const landmarks = useAsync(() => api.listLandmarks(), [])
  const landmarkCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const v of slots.data ?? []) if (!v.inUse) m.set(v.landmark.landmarkName, (m.get(v.landmark.landmarkName) ?? 0) + 1)
    return (landmarks.data ?? []).map((l) => ({ name: l.landmarkName, count: m.get(l.landmarkName) ?? 0 }))
  }, [landmarks.data, slots.data])

  // 選取項目時：地圖對焦；面板展開時列表捲到該列
  const selItem = items.find((i) => i.id === sel) ?? null
  const pick = (id: string) => {
    setSel(id)
    const it = items.find((i) => i.id === id)
    if (it) setFocus(it.kind === 'bike' ? { lat: it.v.slot.initLat, lng: it.v.slot.initLng } : { lat: it.s.latitude, lng: it.s.longitude })
  }
  useEffect(() => {
    if (sel && snap !== 'peek') document.querySelector(`[data-row="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel, snap])
  useEffect(() => setSel(null), [layer, filters, q, area])

  const searchArea = () => {
    if (!view) return
    setArea(view)
    setView(null)
    const n = (slots.data ?? []).filter((v) => !v.inUse && inBounds(view, v.slot.initLat, v.slot.initLng)).length
    void api.logSearch({ type: 'area', lat: view.lat, lng: view.lng, radiusM: view.radiusM, resultsFound: n })
  }
  const submitSearch = (v: string) => {
    setQ(v)
    setArea(null)
    setSearchOpen(false)
    const k = v.trim().replace(/\s/g, '')
    if (!k) return
    const hits = (slots.data ?? []).filter((s) => !s.inUse && bikeMatches(s, k))
    const n = hits.length
    const lm = landmarks.data?.find((l) => l.landmarkName === v.trim())
    // 地圖移到搜尋的地標；關鍵字則移到最近的符合車輛（微調座標，同一處再搜尋也會重新對焦）
    const near = hits.sort((a, c) => (a.distanceM ?? 1e9) - (c.distanceM ?? 1e9))[0]
    const target = lm ? { lat: lm.centerLat, lng: lm.centerLng } : near ? { lat: near.slot.initLat, lng: near.slot.initLng } : null
    if (target) setFocus({ lat: target.lat + Math.random() * 1e-7, lng: target.lng })
    void api.logSearch(lm ? { type: 'landmark', landmarkId: lm.landmarkId, resultsFound: n } : { type: 'keyword', keyword: v.trim(), resultsFound: n })
  }
  useEffect(() => {
    if (!sortOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSortOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sortOpen])

  // 最快取車：依步行距離，共享車與 YouBike（有車）各取最近一個
  const nearest = useMemo(() => {
    const b = (slots.data ?? []).filter((v) => !v.inUse).sort((a, c) => (a.distanceM ?? 1e9) - (c.distanceM ?? 1e9))[0]
    const t = (stations.data ?? [])
      .filter((s) => s.availableRentBikes > 0)
      .map((s) => ({ s, d: distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude) }))
      .sort((a, c) => a.d - c.d)[0]
    return { b, t }
  }, [slots.data, stations.data, pos])

  if (user?.role === 'Admin') return <Navigate to="/admin" replace />

  const rental = user ? active.data : null
  const loading = !slots.data || !stations.data
  const fc = filterCount(filters)
  const segLayer: { value: Layer; label: string }[] = [
    { value: 'all', label: '全部' },
    { value: 'bike', label: '共享車' },
    { value: 'yb', label: 'YouBike' },
  ]

  return (
    <div className="relative h-[calc(100dvh-var(--clock-h)-64px-env(safe-area-inset-bottom,0px))] overflow-hidden">
      <MapView cluster className="absolute inset-0" markers={markers} selectedId={sel} onSelect={pick} me={pos} center={focus ?? CAMPUS_CENTER} zoom={17} onUserMove={setView} />

      {/* 上方：搜尋列 */}
      <div className="pointer-events-none absolute inset-x-3.5 top-[max(12px,env(safe-area-inset-top))] z-[500] space-y-2.5">
        <div className="pointer-events-auto flex h-[52px] items-center gap-1 rounded-full border border-line bg-white pl-4 pr-1.5 shadow-float">
          <button onClick={() => setSearchOpen(true)} className={`flex h-full min-w-0 flex-1 items-center gap-2.5 text-left text-[15px] ${q ? 'font-medium' : 'text-muted'}`} aria-label="搜尋地標或車輛特徵">
            <Search size={20} className="shrink-0 text-muted" />
            <span className="truncate">{q || '搜尋地標、車輛特徵'}</span>
          </button>
          {q && (
            <button aria-label="清除搜尋" onClick={() => setQ('')} className="grid size-8 place-items-center rounded-full bg-soft">
              <X size={16} />
            </button>
          )}
        </div>
        {rental && (
          <button onClick={() => nav(`/rental/${rental.rental.rentalId}`)} className="fade-in pointer-events-auto flex h-[52px] w-full items-center gap-2.5 rounded-2xl bg-accent px-3.5 text-left text-[13px] text-white shadow-float">
            <Bike size={22} className="shrink-0" />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm font-semibold leading-tight">借用中：{api.bikeTitle(rental.bike)}</b>
              <span className="text-xs text-white/75">
                {formatTime(rental.slot.returnDeadline)} 前歸還 · {formatRemaining(rental.slot.returnDeadline).text}
              </span>
            </span>
            <span className="flex items-center gap-0.5 font-semibold">
              還車
              <ChevronRight size={16} />
            </span>
          </button>
        )}
        {(view || area) && (
          <div className="fade-in flex justify-center gap-2">
            {area && (
              <button onClick={() => setArea(null)} className="pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-medium text-white shadow-float">
                目前區域 · {listed.length} 項<X size={16} />
              </button>
            )}
            {view && (
              <button onClick={searchArea} className="pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium shadow-float">
                <Search size={16} />搜尋此區域
              </button>
            )}
          </div>
        )}
      </div>

      {/* 右側浮動按鈕：篩選、定位 */}
      <div className={`absolute right-3.5 z-[500] flex flex-col gap-2.5 ${rental ? 'top-[calc(max(12px,env(safe-area-inset-top))+122px)]' : 'top-[calc(max(12px,env(safe-area-inset-top))+64px)]'}`}>
        <button aria-label="篩選" onClick={() => setFilterOpen(true)} className="relative grid size-11 place-items-center rounded-full bg-white shadow-float">
          <SlidersHorizontal size={20} />
          {fc > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-white">{fc}</span>}
        </button>
        <button aria-label="回到目前位置" onClick={() => { refresh(); setFocus({ lat: pos.lat + Math.random() * 1e-7, lng: pos.lng }) }} className="grid size-11 place-items-center rounded-full bg-white shadow-float">
          <LocateFixed size={20} />
        </button>
      </div>

      {/* 底部面板 */}
      <DragSheet snap={snap} onSnapChange={setSnap} peekHeight={152} header={<div className="h-2" />}>
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            {snap === 'peek' && selItem ? (
              <div className="mb-3.5 mt-2">
                {selItem.kind === 'bike' ? (
                  <BikeSummary v={selItem.v} onOpen={() => nav(`/slot/${selItem.v.slot.slotId}`)} onClose={() => setSel(null)} />
                ) : (
                  <StationSummary s={selItem.s} d={selItem.d} onClose={() => setSel(null)} />
                )}
              </div>
            ) : (
              !selItem && (
                <div className="mb-3.5">
                  <p className="mb-2 text-xs font-medium text-muted">最快取車（依步行距離）</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button disabled={!nearest.b} onClick={() => nearest.b && pick(`b${nearest.b.slot.slotId}`)} className="min-h-[92px] min-w-0 rounded-2xl bg-soft px-3 py-2.5 text-left disabled:opacity-50">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                        <Bike size={14} />共享車
                      </span>
                      <b className="mt-0.5 block text-xl font-semibold leading-snug">{nearest.b ? `步行 ${walkMinutes(nearest.b.distanceM)} 分` : '附近無車'}</b>
                      {nearest.b && (
                        <small className="block text-xs text-muted">
                          <span className="block truncate">{nearest.b.landmark.landmarkName}</span>
                          <span className="block truncate">{formatTime(nearest.b.slot.returnDeadline)} 前歸還</span>
                        </small>
                      )}
                    </button>
                    <button disabled={!nearest.t} onClick={() => nearest.t && pick(`s${nearest.t.s.sno}`)} className="min-h-[92px] min-w-0 rounded-2xl bg-soft px-3 py-2.5 text-left disabled:opacity-50">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                        <MapPin size={14} />YouBike
                      </span>
                      <b className="mt-0.5 block text-xl font-semibold leading-snug">{nearest.t ? `步行 ${walkMinutes(nearest.t.d)} 分` : '附近無車'}</b>
                      {nearest.t && (
                        <small className="block text-xs text-muted">
                          <span className="block truncate">{nearest.t.s.sna.replace(/^YouBike2\.0_|^臺大/, '')}</span>
                          <span className="block truncate">{nearest.t.s.availableRentBikes} 輛 · {turnoverLabel(nearest.t.s.turnoverPerHour).text}</span>
                        </small>
                      )}
                    </button>
                  </div>
                </div>
              )
            )}

            {/* 分段與排序 */}
            <div className="relative mb-2.5 flex items-center gap-2">
              <Segmented className="flex-1" value={layer} onChange={setLayer} options={segLayer} />
              <button onClick={() => setSortOpen(!sortOpen)} aria-haspopup="menu" aria-expanded={sortOpen} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-soft px-3 text-[13px] font-medium">
                <ArrowUpDown size={15} />
                {sortOpts.find((o) => o.value === sortKey)?.label}
              </button>
              {sortOpen && (
                <>
                  <button aria-label="關閉排序選單" onClick={() => setSortOpen(false)} className="fixed inset-0 z-[700] cursor-default" />
                  <div role="menu" className="absolute right-0 top-11 z-[710] min-w-[168px] rounded-2xl border border-line bg-white p-1.5 shadow-sheet">
                    {sortOpts.map((o) => (
                      <button
                        key={o.value}
                        role="menuitem"
                        onClick={() => {
                          setSort(o.value)
                          setSortOpen(false)
                        }}
                        className={`flex h-10 w-full items-center gap-2 rounded-[10px] px-2.5 text-left text-sm hover:bg-soft ${sortKey === o.value ? 'font-semibold' : ''}`}
                      >
                        <span className="w-4 shrink-0">{sortKey === o.value && <Check size={16} strokeWidth={2.4} />}</span>
                        {o.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {listed.length === 0 ? (
              <EmptyState icon={<Bike size={26} />} title="沒有符合條件的項目" hint="請調整篩選條件，或切換其他圖層。" />
            ) : (
              listed.map((it) =>
                it.kind === 'bike' ? (
                  <BikeRow key={it.id} v={it.v} active={sel === it.id} onClick={() => nav(`/slot/${it.v.slot.slotId}`)} />
                ) : (
                  <StationRow key={it.id} s={it.s} d={it.d} active={sel === it.id} onClick={() => pick(it.id)} />
                ),
              )
            )}
          </>
        )}
      </DragSheet>

      <MapFilter open={filterOpen} onClose={() => setFilterOpen(false)} value={filters} onChange={setFilters} count={listed.length} />
      <MapSearch
        open={searchOpen}
        initial={q}
        landmarks={landmarkCounts}
        onClose={() => setSearchOpen(false)}
        onPick={submitSearch}
      />
    </div>
  )
}
