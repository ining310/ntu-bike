// Mock 資料庫：記憶體 + localStorage。後端定案後，整個 src/api/ 改為呼叫真 API 即可。
import type {
  AvailableSlot, Bike, ClearanceSchedule, Department, Landmark, Rating, Rental, Report, User, YbikeHistory, YbikeStation,
} from '../types'
import { buildSeed } from './seed'

export interface DB {
  seededDay: string
  seq: { bike: number; slot: number; rental: number; report: number; landmark: number; schedule: number }
  departments: Department[]
  users: User[]
  passwords: Record<string, string>
  bikes: Bike[]
  landmarks: Landmark[]
  schedules: ClearanceSchedule[]
  slots: AvailableSlot[]
  rentals: Rental[]
  ratings: Rating[]
  reports: Report[]
  stations: YbikeStation[]
  history: YbikeHistory[]
}

const KEY = 'ntu-bike-db-v1'
let db: DB | null = null

const today = () => new Date().toDateString()

export function getDb(): DB {
  if (db) return db
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      // 示範資料的時間皆相對於建立當下；隔日自動重建，避免開放時段全部過期。
      if (parsed.seededDay === today()) {
        db = parsed
        return db
      }
    }
  } catch {
    /* 忽略損毀的資料 */
  }
  db = buildSeed(today())
  commit()
  return db
}

export function commit(): void {
  if (!db) return
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    /* 容量不足時略過，不影響本次操作 */
  }
}

export function resetDb(): void {
  db = buildSeed(today())
  commit()
}

export const nextId = (key: keyof DB['seq']): number => {
  const d = getDb()
  d.seq[key] += 1
  return d.seq[key]
}
