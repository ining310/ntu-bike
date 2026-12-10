// 公開的 API 入口：元件一律由此取得資料，不直接 fetch。
export * from './http'
export type { LatLng, SearchLogInput, SlotInput, ParkingCell, ParkingDemand, ParkingSpot, ParkingStation } from './shared'
