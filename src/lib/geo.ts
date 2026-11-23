import { CAMPUS_BOUNDS } from './config'

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(bLat - aLat)
  const dLng = rad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function formatDistance(m: number | null | undefined): string {
  if (m == null) return '—'
  if (m < 1000) return `${Math.max(1, Math.round(m))} 公尺`
  return `${(m / 1000).toFixed(1)} 公里`
}

export function formatDistanceShort(m: number | null | undefined): string {
  if (m == null) return '—'
  if (m < 1000) return `${Math.max(1, Math.round(m))} m`
  return `${(m / 1000).toFixed(1)} km`
}

export function inCampus(lat: number, lng: number): boolean {
  const b = CAMPUS_BOUNDS
  return lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east
}

/** 步行時間（約 80 公尺／分鐘），至少 1 分鐘 */
export function walkMinutes(m: number | null | undefined): number | null {
  if (m == null) return null
  return Math.max(1, Math.round(m / 80))
}

/** 地圖標記用的站名縮寫：去掉「臺大」，最多 4 字 */
export function shortStationName(name: string): string {
  return name.replace(/^臺大/, '').slice(0, 4)
}
