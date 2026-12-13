import { now as clockNow, nowDate } from './clock'

const pad = (n: number) => String(n).padStart(2, '0')

export function formatTime(iso: string): string {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  const now = nowDate()
  const time = formatTime(iso)
  if (isSameDay(d, now)) return `今天 ${time}`
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (isSameDay(d, y)) return `昨天 ${time}`
  const t = new Date(now)
  t.setDate(now.getDate() + 1)
  if (isSameDay(d, t)) return `明天 ${time}`
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

export function formatDate(s: string): string {
  const d = new Date(s)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

export function relativeTime(iso: string): string {
  const diff = clockNow() - new Date(iso).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return '剛剛'
  if (min < 60) return `${min} 分鐘前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} 小時前`
  const d = Math.floor(h / 24)
  if (d < 14) return `${d} 天前`
  if (d < 60) return `${Math.floor(d / 7)} 週前`
  return `${Math.floor(d / 30)} 個月前`
}

export function hoursBetween(aIso: string, bIso: string): number {
  return Math.max(0, (new Date(bIso).getTime() - new Date(aIso).getTime()) / 3600000)
}

export function formatDuration(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} 分鐘`
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  return m ? `${h} 小時 ${m} 分` : `${h} 小時`
}

export function formatRemaining(deadlineIso: string): { text: string; late: boolean } {
  const ms = new Date(deadlineIso).getTime() - clockNow()
  const late = ms < 0
  const abs = Math.abs(ms)
  const h = Math.floor(abs / 3600000)
  const m = Math.floor((abs % 3600000) / 60000)
  const body = h > 0 ? `${h} 小時 ${m} 分` : `${m} 分鐘`
  return { text: late ? `已逾期 ${body}` : `剩餘 ${body}`, late }
}

export function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayAt(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number)
  const d = nowDate()
  d.setHours(h, m, 0, 0)
  return d
}

export function scoreText(v: number | null | undefined): string {
  return v == null ? '—' : v.toFixed(1)
}

/** 顯示他人姓名時遮蔽中間字：王小明 → 王○明，兩字姓名 → 王○ */
export function maskName(name: string): string {
  const chars = [...name]
  if (chars.length <= 1) return name
  if (chars.length === 2) return `${chars[0]}○`
  return `${chars[0]}${'○'.repeat(chars.length - 2)}${chars[chars.length - 1]}`
}
