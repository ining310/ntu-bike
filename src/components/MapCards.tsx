import { Star, X, Zap } from 'lucide-react'
import type { SlotView, StationView } from '../types'
import { bikeTitle } from '../api'
import { formatDistanceShort, walkMinutes } from '../lib/geo'
import { formatTime, maskName } from '../lib/format'
import { BikeArt } from './BikeArt'
import { turnoverLabel } from './StationCard'

const BADGE = { good: 'bg-good-bg text-good', neutral: 'bg-soft text-muted', warn: 'bg-warn-bg text-warn' }
const countTone = (n: number) => (n === 0 ? 'text-muted opacity-60' : n <= 3 ? 'text-warn' : 'text-ink')

function RateChip({ s }: { s: StationView }) {
  const t = turnoverLabel(s.turnoverPerHour)
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[t.tone]}`}>
      <Zap size={12} className="fill-current" />
      {t.text}
    </span>
  )
}

/** 列表列：共享車 */
export function BikeRow({ v, onClick, active }: { v: SlotView; onClick: () => void; active?: boolean }) {
  return (
    <button data-row={`b${v.slot.slotId}`} onClick={onClick} className={`mb-1 flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors hover:bg-ink/5 ${active ? 'bg-ink/10' : ''}`}>
      <div className="size-[52px] shrink-0 overflow-hidden rounded-xl">
        <BikeArt features={v.bike.features} />
      </div>
      <div className="min-w-0 flex-1">
        <b className="block truncate text-[15px] font-semibold">{bikeTitle(v.bike)}</b>
        <span className="block truncate text-[12.5px] text-muted">
          {v.landmark.landmarkName} · {maskName(v.owner.userName)}
          {v.owner.stats.avgOwnerScore != null ? ` · ★${v.owner.stats.avgOwnerScore.toFixed(1)}` : ''}
        </span>
      </div>
      <div className="shrink-0 text-right text-[12.5px] text-muted">
        <b className="block text-sm font-semibold text-ink">{formatDistanceShort(v.distanceM)}</b>
        {formatTime(v.slot.returnDeadline)} 前
      </div>
    </button>
  )
}

/** 列表列：YouBike 站點 */
export function StationRow({ s, d, onClick, active }: { s: StationView; d: number; onClick: () => void; active?: boolean }) {
  return (
    <button data-row={`s${s.sno}`} onClick={onClick} className={`mb-1 flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors hover:bg-ink/5 ${active ? 'bg-ink/10' : ''}`}>
      <div className={`grid size-[52px] shrink-0 place-items-center rounded-xl bg-soft text-xl font-semibold tabular-nums ${countTone(s.availableRentBikes)}`}>{s.availableRentBikes}</div>
      <div className="min-w-0 flex-1">
        <b className="block truncate text-[15px] font-semibold">{s.sna}</b>
        <span className="block truncate text-[12.5px] text-muted">
          步行 {walkMinutes(d)} 分 · 可還 {s.availableReturnBikes}
        </span>
      </div>
      <div className="shrink-0 text-right text-[12.5px] text-muted">
        <RateChip s={s} />
        <div className="mt-0.5">{s.turnoverPerHour} 輛／時</div>
      </div>
    </button>
  )
}

/** 選取後的摘要卡（面板收合時顯示） */
export function BikeSummary({ v, onOpen, onClose }: { v: SlotView; onOpen: () => void; onClose: () => void }) {
  return (
    <div className="relative">
      <button onClick={onOpen} className="flex w-full gap-3 rounded-[18px] border border-line bg-white p-2.5 text-left">
        <div className="size-[88px] shrink-0 overflow-hidden rounded-xl">
          <BikeArt features={v.bike.features} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            <b className="block truncate text-[15px] font-semibold">{bikeTitle(v.bike)}</b>
            <span className="block truncate text-[13px] text-muted">
              {v.landmark.landmarkName} · {maskName(v.owner.userName)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[13px]">
            <span>
              <b className="font-semibold">{formatDistanceShort(v.distanceM)}</b> · {formatTime(v.slot.returnDeadline)} 前
            </span>
            {v.owner.stats.avgOwnerScore != null && (
              <span className="inline-flex items-center gap-1">
                <Star size={13} className="fill-ink text-ink" />
                <b className="font-semibold">{v.owner.stats.avgOwnerScore.toFixed(1)}</b>
                <span className="text-muted">({v.owner.stats.ownerRatingCount})</span>
              </span>
            )}
          </div>
        </div>
      </button>
      <button aria-label="關閉" onClick={onClose} className="absolute -right-1.5 -top-2.5 grid size-7 place-items-center rounded-full bg-white shadow-float">
        <X size={15} />
      </button>
    </div>
  )
}

export function StationSummary({ s, d, onClose }: { s: StationView; d: number; onClose: () => void }) {
  return (
    <div className="relative">
      <div className="flex gap-3 rounded-[18px] border border-line bg-white p-2.5">
        <div className="flex w-[84px] shrink-0 flex-col items-center justify-center rounded-xl bg-soft">
          <b className={`text-[26px] font-semibold leading-none tabular-nums ${countTone(s.availableRentBikes)}`}>{s.availableRentBikes}</b>
          <small className="text-[11px] text-muted">可借</small>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div>
            <b className="block truncate text-[15px] font-semibold">{s.sna}</b>
            <span className="block truncate text-[13px] text-muted">
              步行 {walkMinutes(d)} 分 · {formatDistanceShort(d)} · 可還 {s.availableReturnBikes}
            </span>
          </div>
          <div>
            <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[turnoverLabel(s.turnoverPerHour).tone]}`}>
              <Zap size={12} className="fill-current" />
              {turnoverLabel(s.turnoverPerHour).text} {s.turnoverPerHour} 輛／時
            </span>
          </div>
        </div>
      </div>
      <button aria-label="關閉" onClick={onClose} className="absolute -right-1.5 -top-2.5 grid size-7 place-items-center rounded-full bg-white shadow-float">
        <X size={15} />
      </button>
    </div>
  )
}
