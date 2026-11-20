import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'
import { usePosition } from '../lib/usePosition'
import { distanceMeters } from '../lib/geo'
import { MapView, type MapMarker } from '../components/MapView'
import { StationCard } from '../components/StationCard'
import { ErrorState, Segmented, Skeleton } from '../components/ui'
import { useApp } from '../context/App'

/** 公開頁：未登入也可查詢校園周邊 YouBike 站點的換車率 */
export default function YouBikePage() {
  const { user } = useApp()
  const { data, error, reload } = useAsync(() => api.listStations(), [])
  const { pos } = usePosition()
  const [sort, setSort] = useState<'turnover' | 'distance'>('turnover')
  const [sel, setSel] = useState<string | null>(null)

  const rows = useMemo(() => {
    const list = (data ?? []).map((s) => ({ s, d: distanceMeters(pos.lat, pos.lng, s.latitude, s.longitude) }))
    return list.sort((a, b) => (sort === 'turnover' ? b.s.turnoverPerHour - a.s.turnoverPerHour : a.d - b.d))
  }, [data, pos, sort])

  const markers: MapMarker[] = useMemo(
    () => (data ?? []).map((s) => ({ id: s.sno, lat: s.latitude, lng: s.longitude, label: `${s.availableRentBikes} 輛`, tone: 'station' as const })),
    [data],
  )

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-white md:shadow-[0_0_0_1px_var(--color-line)]">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-white/95 px-2 backdrop-blur safe-t">
        <Link to={user ? '/' : '/login'} aria-label="返回" className="grid size-11 place-items-center rounded-full hover:bg-soft">
          <ChevronLeft size={22} />
        </Link>
        <div>
          <h1 className="text-[17px] font-bold leading-tight">YouBike 站點</h1>
          <p className="text-xs text-muted">校園周邊換車率</p>
        </div>
      </header>
      <MapView className="h-[260px] w-full" markers={markers} selectedId={sel} onSelect={setSel} me={pos} zoom={16} />
      <div className="space-y-3 px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">換車率為近 2 小時每小時借還輛數</p>
        </div>
        <Segmented
          value={sort}
          onChange={setSort}
          options={[
            { value: 'turnover', label: '換車率' },
            { value: 'distance', label: '距離' },
          ]}
        />
        {error ? (
          <ErrorState message="無法載入站點資料" onRetry={reload} />
        ) : !data ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[116px] w-full" />)
        ) : (
          <div className="fade-in space-y-3">
            {rows.map(({ s, d }) => (
              <StationCard key={s.sno} s={s} distanceM={d} selected={sel === s.sno} onClick={() => setSel(s.sno)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
