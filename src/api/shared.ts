// API 層共用的錯誤、型別與小工具（實作見 http.ts）。
import type { Bike } from '../types'

export class ApiError extends Error {
  code: string
  data?: Record<string, unknown>
  constructor(code: string, message: string, data?: Record<string, unknown>) {
    super(message)
    this.code = code
    this.data = data
  }
}

export interface LatLng { lat: number; lng: number }

export const bikeTitle = (b: Bike) => b.features.slice(0, 2).join('') || `單車 #${b.bikeId}`

export interface SlotInput {
  bikeId?: number
  landmarkId: number
  openAt?: string | null // 未帶＝不變、null＝立即、字串＝指定開始時間
  returnDeadline: string
  initLat: number
  initLng: number
  initPhoto: string | null
  allowedRadius: number
}

// 搜尋事件（後端寫入 MongoDB）
export type SearchLogInput =
  | { type: 'landmark'; landmarkId: number; resultsFound: number }
  | { type: 'keyword'; keyword: string; resultsFound: number }
  | { type: 'area'; lat: number; lng: number; radiusM: number; resultsFound: number }

// 推薦停放地點
export interface ParkingCell {
  lat: number
  lng: number
  level: 1 | 2 | 3 | 4 // 需求階層（無需求的格子不回傳）
}
export interface ParkingSpot {
  lat: number
  lng: number
  name: string
  perHour: number // 平日此時段附近平均每小時被借幾次
  level: 0 | 1 | 2 | 3 | 4
  reason: string
}
export interface ParkingStation {
  sno: string
  name: string
  lat: number
  lng: number
  shortage: number // 此時段平日快照中沒有可借車輛的比例（0–1）
}
export interface ParkingDemand {
  hour: number
  cellMeters: number
  cells: ParkingCell[]
  top: ParkingSpot[] // 前三名（彼此相距 80 公尺以上）
  stations: ParkingStation[]
}
