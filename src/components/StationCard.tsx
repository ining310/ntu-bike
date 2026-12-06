import { Zap } from 'lucide-react'
import type { StationView } from '../types'
import { formatDistanceShort, walkMinutes } from '../lib/geo'
import { formatTime } from '../lib/format'
import { TURNOVER_FAST, TURNOVER_MID } from '../lib/config'

/** 換車率高 = 站點借還頻繁，較容易借到車或還到位 */
export function turnoverLabel(rate: number): { text: string; tone: 'good' | 'neutral' | 'warn' } {
  if (rate >= TURNOVER_FAST) return { text: '換車快', tone: 'good' }
  if (rate >= TURNOVER_MID) return { text: '換車中等', tone: 'neutral' }
  return { text: '換車慢', tone: 'warn' }
}

const BADGE = { good: 'bg-good-bg text-good', neutral: 'bg-soft text-muted', warn: 'bg-warn-bg text-warn' }
const BAR = { good: 'bg-good', neutral: 'bg-accent', warn: 'bg-warn' }

interface Props {
  s: StationView
  distanceM?: number | null
  onClick?: () => void
  selected?: boolean
  compact?: boolean // 地圖底部輪播用：固定高度、不顯示更新時間
}

export function StationCard({ s, distanceM, onClick, selected, compact = false }: Props) {
  const t = turnoverLabel(s.turnoverPerHour)
  const empty = s.availableRentBikes === 0
  const walk = walkMinutes(distanceM)
  const ratio = s.capacity > 0 ? Math.round((s.availableRentBikes / s.capacity) * 100) : 0
  return (
    <button
      onClick={onClick}
      className={`flex w-full flex-col justify-between rounded-card border bg-white px-4 py-3 text-left ${compact ? 'h-full shadow-sheet border-transparent' : selected ? 'border-ink shadow-sheet' : 'border-line'} ${onClick && !compact ? 'hover:bg-soft/60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-[16px] font-semibold leading-snug">{s.sna}</h3>
          <p className="truncate text-[13px] text-muted">
            {distanceM != null ? `步行 ${walk} 分鐘 · ${formatDistanceShort(distanceM)}` : `更新 ${formatTime(s.updateTime)}`}
          </p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE[t.tone]}`}>
          <Zap size={12} className="fill-current" />
          {s.turnoverPerHour} 輛／時 · {t.text}
        </span>
      </div>
      <div className={`mt-2 rounded-xl bg-soft px-3 py-2 ${empty ? 'opacity-60' : ''}`}>
        <div className="flex items-baseline gap-4 text-[13px] text-muted">
          <span>
            <b className="text-[22px] font-bold leading-none text-ink">{s.availableRentBikes}</b> 台可借
          </span>
          <span>
            <b className="text-[22px] font-bold leading-none text-ink">{s.availableReturnBikes}</b> 空位
          </span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line" role="img" aria-label={`車位使用比例 ${ratio}%`}>
          <div className={`h-full rounded-full ${BAR[t.tone]}`} style={{ width: `${ratio}%` }} />
        </div>
      </div>
    </button>
  )
}
