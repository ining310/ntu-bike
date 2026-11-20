import { Star } from 'lucide-react'
import type { SlotView } from '../types'
import { bikeTitle } from '../api'
import { formatDistanceShort } from '../lib/geo'
import { formatTime, scoreText } from '../lib/format'
import { Photo, Pill } from './ui'

export function SlotCard({ v, onClick, compact = false }: { v: SlotView; onClick?: () => void; compact?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full overflow-hidden rounded-card bg-white text-left ${compact ? 'h-[104px] shadow-sheet' : 'border border-line hover:bg-soft/60'}`}
    >
      <Photo src={v.slot.initPhoto} alt={`${bikeTitle(v.bike)}停放照片`} className={compact ? 'w-[104px] shrink-0' : 'h-[104px] w-[104px] shrink-0'} />
      <div className="flex min-w-0 flex-1 flex-col justify-between px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold leading-snug">{bikeTitle(v.bike)}</h3>
            {v.inUse && <Pill tone="warn">使用中</Pill>}
          </div>
          <p className="truncate text-[13px] text-muted">
            {v.landmark.landmarkName} · {v.owner.userName}
          </p>
        </div>
        <div className="flex items-center justify-between text-[13px]">
          <span>
            <b className="font-semibold">{formatDistanceShort(v.distanceM)}</b> · {formatTime(v.slot.returnDeadline)} 前
          </span>
          <span className="inline-flex items-center gap-1">
            <Star size={13} className="fill-ink text-ink" />
            {scoreText(v.owner.stats.avgOwnerScore)}
            <span className="text-muted">({v.owner.stats.ownerRatingCount})</span>
          </span>
        </div>
      </div>
    </button>
  )
}
