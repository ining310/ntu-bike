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
