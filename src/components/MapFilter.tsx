import { Check, Star, Zap } from 'lucide-react'
import { Button, Sheet } from './ui'
import { RangeSlider } from './RangeSlider'

export interface MapFilters {
  hi: boolean
  t: [number, number] // 歸還時間範圍，半小時為單位（14 = 07:00，44 = 22:00）
  has: boolean
  fast: boolean
}
export const T_MIN = 14
export const T_MAX = 44
export const DEFAULT_FILTERS: MapFilters = { hi: false, t: [T_MIN, T_MAX], has: false, fast: false }
export const filterCount = (f: MapFilters) => (f.hi ? 1 : 0) + (f.t[0] !== T_MIN || f.t[1] !== T_MAX ? 1 : 0) + (f.has ? 1 : 0) + (f.fast ? 1 : 0)
const fmtStep = (n: number) => `${String(Math.floor(n / 2)).padStart(2, '0')}:${n % 2 ? '30' : '00'}`

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium ${on ? 'bg-accent font-semibold text-white' : 'bg-soft'}`}>
      {children}
    </button>
  )
}

interface Props {
  open: boolean
  onClose: () => void
  value: MapFilters
  onChange: (f: MapFilters) => void
  count: number
}

/** 篩選面板：共享車（歸還時間、高信用）、YouBike（有車可借、換車快） */
export function MapFilter({ open, onClose, value, onChange, count }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title="篩選">
      <div className="space-y-4 pb-1">
        <section>
          <b className="mb-1 block text-[13px] font-semibold">共享車</b>
          <div className="flex items-baseline justify-between text-[13px] text-muted">
            <span>歸還時間</span>
            <b className="text-[15px] font-semibold text-ink tabular-nums">
              {fmtStep(value.t[0])} – {fmtStep(value.t[1])}
            </b>
          </div>
          <RangeSlider label="歸還時間" min={T_MIN} max={T_MAX} value={value.t} onChange={(t) => onChange({ ...value, t })} />
          <div className="mt-1">
            <Chip on={value.hi} onClick={() => onChange({ ...value, hi: !value.hi })}>
              {value.hi ? <Check size={14} strokeWidth={2.4} /> : <Star size={13} className="fill-current" />}
              4.5 分以上車主
            </Chip>
          </div>
        </section>
        <section>
          <b className="mb-1.5 block text-[13px] font-semibold">YouBike</b>
          <div className="flex flex-wrap gap-2">
            <Chip on={value.has} onClick={() => onChange({ ...value, has: !value.has })}>
              {value.has && <Check size={14} strokeWidth={2.4} />}有車可借
            </Chip>
            <Chip on={value.fast} onClick={() => onChange({ ...value, fast: !value.fast })}>
              {value.fast ? <Check size={14} strokeWidth={2.4} /> : <Zap size={13} className="fill-current" />}換車快
            </Chip>
          </div>
        </section>
        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={() => onChange(DEFAULT_FILTERS)}>
            清除
          </Button>
          <Button className="flex-1" onClick={onClose}>
            顯示 {count} 項
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
