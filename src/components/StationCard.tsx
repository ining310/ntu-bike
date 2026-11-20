import type { StationView } from '../types'
import { formatDistanceShort } from '../lib/geo'
import { formatTime } from '../lib/format'
import { Pill } from './ui'

/** 換車率高 = 站點借還頻繁，較容易借到車或還到位 */
export function turnoverLabel(rate: number): { text: string; tone: 'good' | 'neutral' | 'warn' } {
  if (rate >= 6) return { text: '換車快', tone: 'good' }
  if (rate >= 3) return { text: '換車中等', tone: 'neutral' }
  return { text: '換車慢', tone: 'warn' }
}

export function StationCard({ s, distanceM, onClick, selected }: { s: StationView; distanceM?: number | null; onClick?: () => void; selected?: boolean }) {
  const t = turnoverLabel(s.turnoverPerHour)
  return (
    <button onClick={onClick} className={`block w-full rounded-card border bg-white p-4 text-left ${selected ? 'border-ink shadow-sheet' : 'border-line hover:bg-soft/60'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{s.sna}</h3>
          <p className="text-[13px] text-muted">
            {distanceM != null ? `${formatDistanceShort(distanceM)} · ` : ''}更新 {formatTime(s.updateTime)}
          </p>
        </div>
        <Pill tone={t.tone}>{t.text}</Pill>
      </div>
      <div className="mt-3 grid grid-cols-3 divide-x divide-line text-center">
        <div>
          <b className="block text-lg font-bold leading-tight">{s.availableRentBikes}</b>
          <span className="text-xs text-muted">可借</span>
        </div>
        <div>
          <b className="block text-lg font-bold leading-tight">{s.availableReturnBikes}</b>
          <span className="text-xs text-muted">空位</span>
        </div>
        <div>
          <b className="block text-lg font-bold leading-tight">{s.turnoverPerHour}</b>
          <span className="text-xs text-muted">輛／小時</span>
        </div>
      </div>
    </button>
  )
}
