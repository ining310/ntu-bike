import { useEffect, useState } from 'react'
import { nowDate } from '../lib/clock'

const parts = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
})
const text = (d: Date) => {
  const p = Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.month}月${p.day}日 ${p.hour}:${p.minute}`
}

/** 全站最上方的橫條：系統時間（後端時間，供展示時對照） */
export function SystemClock() {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(id)
  }, [])
  const d = nowDate()
  return (
    <div aria-label="系統時間" className="pointer-events-none fixed inset-x-0 top-0 z-[2100] flex justify-start px-5 border-b border-line bg-soft items-center text-[16px] font-semibold tabular-nums text-ink/80" style={{ height: 'var(--clock-h)' }}>
      {text(d)}
    </div>
  )
}
