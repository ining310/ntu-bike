import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronLeft } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { distanceMeters, shortStationName } from '../lib/geo'
import { formatTime } from '../lib/format'
import { MapView, type MapMarker } from '../components/MapView'
import { DragSheet, type SnapKey } from '../components/DragSheet'
import { StationCard } from '../components/StationCard'
import { ErrorState, Skeleton } from '../components/ui'
import { useApp } from '../context/App'

type Sort = 'distance' | 'turnover'

/** 公開頁：未登入也可查詢校園周邊 YouBike 站點的換車率 */
export default function YouBikePage() {
  const { user } = useApp()
  const { data, error, reload } = useAsync(() => api.listStations(), [])
  const { pos } = usePosition()
  const [sort, setSort] = useState<Sort>('distance')
  const [sel, setSel] = useState<string | null>(null)
  const [snap, setSnap] = useState<SnapKey>('half')
  const [focus, setFocus] = useState<{ lat: number; lng: number } | undefined>(undefined)
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const rows = useMemo(() => {
    const list = (data ?? []).map((s) => ({ s, d: distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude) }))
    return list.sort((a, b) => (sort === 'turnover' ? b.s.turnoverPerHour - a.s.turnoverPerHour : a.d - b.d))
  }, [data, pos, sort])

  const markers: MapMarker[] = useMemo(
    () => (data ?? []).map((s) => ({ id: s.sno, lat: s.latitude, lng: s.longitude, label: `${shortStationName(s.sna)} · ${s.availableRentBikes}輛`, tone: 'station' as const })),
    [data],
  )

  const pick = (id: string) => {
    setSel(id)
    const s = data?.find((x) => x.sno === id)
    if (s) setFocus({ lat: s.latitude, lng: s.longitude })
    if (snap === 'peek') setSnap('half')
  }

  // 選取後把對應卡片捲到可見處
  useEffect(() => {
    if (sel && snap === 'full') rowRefs.current[sel]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [sel, snap])

  const updated = data?.length ? formatTime(data.reduce((a, s) => (s.updateTime > a ? s.updateTime : a), data[0].updateTime)) : '—'

  return (
    <div className="relative mx-auto h-dvh w-full max-w-[480px] overflow-hidden bg-white md:shadow-[0_0_0_1px_var(--color-line)]">
      <MapView cluster className="absolute inset-0" markers={markers} selectedId={sel} onSelect={pick} me={pos} center={focus} zoom={16} />

      <Link
        to={user ? '/' : '/login'}
        aria-label="返回"
        className="absolute left-3 top-[max(12px,env(safe-area-inset-top))] z-[500] grid size-11 place-items-center rounded-full bg-white shadow-float"
      >
        <ChevronLeft size={22} />
      </Link>
      <div className="absolute left-[64px] top-[max(12px,env(safe-area-inset-top))] z-[500] flex h-11 items-center rounded-full bg-white px-4 shadow-float">
        <h1 className="text-[15px] font-semibold">YouBike 站點</h1>
      </div>

      <DragSheet
        snap={snap}
        onSnapChange={setSnap}
        header={
          <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-3">
            <p className="min-w-0 truncate text-[14px] font-semibold">
              校園周邊 {data?.length ?? '—'} 站 <span className="font-normal text-muted">· 更新 {updated}</span>
            </p>
            <label className="relative shrink-0" onPointerDown={(e) => e.stopPropagation()}>
              <span className="sr-only">排序方式</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="h-9 appearance-none rounded-full border border-line bg-white py-0 pl-3.5 pr-8 text-[13px] font-semibold"
              >
                <option value="distance">依距離</option>
                <option value="turnover">依換車率</option>
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </label>
          </div>
        }
      >
        {error ? (
          <ErrorState message="無法載入站點資料" onRetry={reload} />
        ) : !data ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-[112px] w-full" />
            ))}
          </div>
        ) : (
          <div className="fade-in space-y-2.5 pb-2">
            {rows.map(({ s, d }) => (
              <div key={s.sno} ref={(el) => { rowRefs.current[s.sno] = el }}>
                <StationCard s={s} distanceM={d} selected={sel === s.sno} onClick={() => pick(s.sno)} />
              </div>
            ))}
            <p className="pt-1 text-center text-xs text-muted">換車率為近 2 小時每小時借還輛數</p>
          </div>
        )}
      </DragSheet>
    </div>
  )
}
