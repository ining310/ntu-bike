import { inCampus } from './geo'

// 展示模式下手動指定的「目前位置」，僅存在瀏覽器；未設定時依裝置定位
const KEY = 'ntu-bike-sim-pos'

export interface SimPosition {
  lat: number
  lng: number
}

export function getSimPosition(): SimPosition | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return v && inCampus(v.lat, v.lng) ? { lat: v.lat, lng: v.lng } : null
  } catch {
    return null
  }
}

export function setSimPosition(p: SimPosition | null): void {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p))
    else localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
