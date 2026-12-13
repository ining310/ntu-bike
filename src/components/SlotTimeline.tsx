import { Link } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import type { RentalView } from '../types'
import { nowDate } from '../lib/clock'
import { formatDate, formatTime, maskName } from '../lib/format'
import { Stars } from './ui'

/** 一個開放時段與其接力紀錄 */
interface SlotGroup {
  slotId: number
  landmarkName: string
  openAt: number
  deadline: number
  rentals: (RentalView & { start: number; end: number })[]
}

const SEG_COUNT = 5
const MIN_SEG_PCT = 3 // 太短的借用仍保留可見寬度
const color = (i: number) => `var(--color-seg-${(i % SEG_COUNT) + 1})`

function group(history: RentalView[]): SlotGroup[] {
  const now = nowDate().getTime()
  const map = new Map<number, SlotGroup>()
  for (const h of history) {
    const start = new Date(h.rental.startAt).getTime()
    const end = h.rental.actualReturnAt ? new Date(h.rental.actualReturnAt).getTime() : now
    let g = map.get(h.slot.slotId)
    if (!g) {
      g = { slotId: h.slot.slotId, landmarkName: h.landmark.landmarkName, openAt: new Date(h.slot.openAt).getTime(), deadline: new Date(h.slot.returnDeadline).getTime(), rentals: [] }
      map.set(h.slot.slotId, g)
    }
    g.rentals.push({ ...h, start, end: Math.max(end, start) })
  }
  const list = [...map.values()]
  for (const g of list) g.rentals.sort((a, b) => a.start - b.start)
  return list.sort((a, b) => b.openAt - a.openAt)
}

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60000))
const duration = (ms: number) => {
  const m = minutes(ms)
  return m < 60 ? `${m} 分鐘` : `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}`
}
const stateOf = (h: RentalView) => (h.rental.status === 'Overdue' ? '逾期' : h.rental.status === 'Ongoing' ? '借用中' : null)

function Bar({ g }: { g: SlotGroup }) {
  const t0 = Math.min(g.openAt, ...g.rentals.map((r) => r.start))
  const t1 = Math.max(g.deadline, ...g.rentals.map((r) => r.end))
  const span = Math.max(t1 - t0, 60000)
  const pct = (t: number) => ((t - t0) / span) * 100
  return (
    <div>
      <div className="relative h-3.5 rounded-full bg-soft" role="img" aria-label={`${g.rentals.length} 次接力`}>
        {g.rentals.map((r, i) => {
          const left = pct(r.start)
          const width = Math.max(pct(r.end) - left, MIN_SEG_PCT)
          const overdue = r.rental.status === 'Overdue'
          return (
            <span
              key={r.rental.rentalId}
              className="absolute top-0 h-full rounded-full border border-soft"
              style={{
                left: `${Math.min(left, 100 - width)}%`,
                width: `${width}%`,
                background: overdue ? 'repeating-linear-gradient(135deg, var(--color-bad) 0 6px, #d4534a 6px 12px)' : color(i),
              }}
            />
          )
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-muted">
        <span>{formatTime(new Date(t0).toISOString())}</span>
        <span>{formatTime(new Date(t1).toISOString())}</span>
      </div>
    </div>
  )
}

export function SlotTimeline({ history }: { history: RentalView[] }) {
  const groups = group(history)
  if (groups.length === 0) return <p className="rounded-card bg-soft p-4 text-sm text-muted">尚無借用紀錄</p>
  return (
    <ul className="divide-y divide-line rounded-card border border-line">
      {groups.map((g) => (
        <li key={g.slotId} className="px-4 py-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <b className="block font-semibold">{formatDate(new Date(g.openAt).toISOString())}</b>
              <span className="flex items-center gap-1 text-[13px] text-muted">
                <MapPin size={12} />
                <span className="truncate">{g.landmarkName}</span>
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-soft px-2.5 py-0.5 text-xs font-semibold text-muted">{g.rentals.length} 次接力</span>
          </div>
          <Bar g={g} />
          <ul className="mt-3 space-y-0.5">
            {g.rentals.map((r, i) => {
              const state = stateOf(r)
              const score = r.borrowerRating?.score
              return (
                <li key={r.rental.rentalId}>
                  <Link to={`/rental/${r.rental.rentalId}`} className="flex min-h-11 items-center gap-2.5 rounded-xl px-1 hover:bg-soft/60">
                    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: r.rental.status === 'Overdue' ? 'var(--color-bad)' : color(i) }} />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-sm font-semibold">{maskName(r.borrower.userName)}</b>
                      <span className="text-xs tabular-nums text-muted">
                        {formatTime(r.rental.startAt)}–{r.rental.actualReturnAt ? formatTime(r.rental.actualReturnAt) : '尚未歸還'}
                        {r.rental.actualReturnAt ? ` · ${duration(r.end - r.start)}` : ''}
                      </span>
                    </span>
                    {state ? <span className={`text-xs font-semibold ${r.rental.status === 'Overdue' ? 'text-bad' : 'text-ink'}`}>{state}</span> : score ? <Stars value={score} /> : <span className="text-xs text-muted">未評價</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </li>
      ))}
    </ul>
  )
}
