/** 雙把手範圍滑桿（Airbnb 價格範圍樣式）；值為 min–max 的整數步數 */
export function RangeSlider({ min, max, step = 1, value, onChange, label }: {
  min: number
  max: number
  step?: number
  value: [number, number]
  onChange: (v: [number, number]) => void
  label: string
}) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100
  return (
    <div className="range-dual" role="group" aria-label={label}>
      <div className="range-track">
        <div className="range-fill" style={{ left: `${pct(value[0])}%`, right: `${100 - pct(value[1])}%` }} />
      </div>
      <input type="range" aria-label={`${label}（起）`} min={min} max={max} step={step} value={value[0]} onChange={(e) => onChange([Math.min(Number(e.target.value), value[1] - step), value[1]])} />
      <input type="range" aria-label={`${label}（迄）`} min={min} max={max} step={step} value={value[1]} onChange={(e) => onChange([value[0], Math.max(Number(e.target.value), value[0] + step)])} />
    </div>
  )
}
