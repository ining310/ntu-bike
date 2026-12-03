// 推薦停放地點：需求熱力格。純前端計算（依地標與 YouBike 站點的需求曲線），mock 與真後端共用，
// 地標與站點資料由呼叫端提供。
import type { Landmark, StationView } from '../types'

export interface ParkingCell {
  lat: number
  lng: number
  level: 1 | 2 | 3 | 4 // 需求階層（無需求的格子不回傳）
}
export interface ParkingSpot {
  lat: number
  lng: number
  name: string
  prob: number // 預估該時段被借走的機率（%）
  level: 0 | 1 | 2 | 3 | 4
  reason: string
}
export interface ParkingDemand {
  hour: number
  cellMeters: number
  cells: ParkingCell[]
  top: ParkingSpot[] // 前三名（彼此相距 80 公尺以上）
}

type Bump = [number, number, number] // 中心時刻、寬度（小時）、振幅
const PROFILES: Record<string, { base: number; bumps: Bump[]; why: string }> = {
  class: { base: 0.1, bumps: [[8.5, 0.6, 0.7], [10.2, 0.6, 0.8], [12.2, 0.6, 0.9], [15.2, 0.7, 0.8], [17.2, 0.6, 0.7]], why: '下課時多棟教學館同時放人' },
  meal: { base: 0.1, bumps: [[12.5, 0.9, 1], [18.5, 1, 0.8]], why: '午餐與晚餐時段人流多' },
  study: { base: 0.15, bumps: [[10, 1.2, 0.6], [14.5, 1.5, 0.7], [19.5, 1.8, 0.8]], why: '自習人潮進出' },
  commute: { base: 0.2, bumps: [[8, 0.8, 1], [12.2, 0.7, 0.7], [17.5, 1, 0.9], [21, 1, 0.5]], why: '通勤與下課後出站的人潮' },
}
const CELL_M = 14
const M_PER_LAT = 111000
const profileAt = (p: (typeof PROFILES)[string], h: number) => p.base + p.bumps.reduce((a, [c, w, m]) => a + m * Math.exp(-(((h - c) / w) ** 2) / 2), 0)
const profileOfLandmark = (name: string) => (/圖書館/.test(name) ? 'study' : /小福|餐|活動中心/.test(name) ? 'meal' : /校門|路口|捷運/.test(name) ? 'commute' : 'class')

interface DemandSource {
  name: string
  lat: number
  lng: number
  sigma: number
  weight: number
  profile: string
}
interface DemandGrid {
  cells: { lat: number; lng: number; k: number[] }[]
  sources: DemandSource[]
  max: number
}

export interface ParkingSource {
  landmarks: Landmark[]
  stations: StationView[]
}

export function createParking(load: () => Promise<ParkingSource>) {
  let demandGrid: DemandGrid | null = null
  const demandCache = new Map<number, ParkingDemand>()

  async function buildDemandGrid(): Promise<DemandGrid> {
    if (demandGrid) return demandGrid
    const { landmarks, stations } = await load()
    const sources: DemandSource[] = landmarks
      .filter((l) => l.status === 'Active')
      .map((l) => ({ name: l.landmarkName, lat: l.centerLat, lng: l.centerLng, sigma: 40, weight: 1, profile: profileOfLandmark(l.landmarkName) }))
    // 站點車少的地方需求更強（借不到 YouBike 的人會找共享車）
    for (const st of stations) {
      const lack = st.capacity > 0 ? 1 - st.availableRentBikes / st.capacity : 0
      sources.push({ name: st.sna.replace(/^YouBike2\.0_/, ''), lat: st.latitude, lng: st.longitude, sigma: 30, weight: 0.5 * lack, profile: 'commute' })
    }
    const b = { south: 25.0105, north: 25.0245, west: 121.5325, east: 121.5475 }
    const dLat = CELL_M / M_PER_LAT
    const midLat = (b.south + b.north) / 2
    const dLng = CELL_M / (M_PER_LAT * Math.cos((midLat * Math.PI) / 180))
    const cells: DemandGrid['cells'] = []
    for (let lat = b.south + dLat / 2; lat < b.north; lat += dLat) {
      for (let lng = b.west + dLng / 2; lng < b.east; lng += dLng) {
        const k = sources.map((s) => {
          const dy = (lat - s.lat) * M_PER_LAT
          const dx = (lng - s.lng) * M_PER_LAT * Math.cos((lat * Math.PI) / 180)
          return Math.exp(-(dx * dx + dy * dy) / (2 * s.sigma * s.sigma))
        })
        if (k.some((v) => v > 0.05)) cells.push({ lat, lng, k })
      }
    }
    const grid: DemandGrid = { cells, sources, max: 0 }
    for (let h = 7; h <= 22; h += 0.5) for (const c of cells) grid.max = Math.max(grid.max, rawScore(grid, c.k, h))
    demandGrid = grid
    return grid
  }
  function rawScore(g: DemandGrid, k: number[], h: number) {
    let v = 0
    for (let i = 0; i < k.length; i++) v += g.sources[i].weight * profileAt(PROFILES[g.sources[i].profile], h) * k[i]
    return v
  }
  function describe(g: DemandGrid, k: number[], h: number): { name: string; lv: 0 | 1 | 2 | 3 | 4; prob: number; reason: string } {
    const nm = Math.min(1, rawScore(g, k, h) / g.max)
    const lv = (nm < 0.16 ? 0 : nm < 0.32 ? 1 : nm < 0.52 ? 2 : nm < 0.76 ? 3 : 4) as 0 | 1 | 2 | 3 | 4
    let bi = 0
    let bv = 0
    k.forEach((v, i) => {
      const c = g.sources[i].weight * profileAt(PROFILES[g.sources[i].profile], h) * v
      if (c > bv) {
        bv = c
        bi = i
      }
    })
    const src = g.sources[bi]
    return {
      name: lv === 0 ? '人流較少的位置' : `${src.name}附近`,
      lv,
      prob: Math.round(20 + 72 * nm),
      reason: lv === 0 ? '附近很少人借車，較不容易被借走' : PROFILES[src.profile].why,
    }
  }

  /** 指定時刻（0–24，半小時為單位）的需求熱力格與前三名，只回傳有需求的格子。 */
  async function getParkingDemand(hour: number): Promise<ParkingDemand> {
    const h = Math.min(22, Math.max(7, Math.round(hour * 2) / 2))
    const hit = demandCache.get(h)
    if (hit) return hit
    const g = await buildDemandGrid()
    const scored = g.cells.map((c) => ({ c, d: describe(g, c.k, h), sc: rawScore(g, c.k, h) })).filter((x) => x.d.lv > 0)
    const top: ParkingSpot[] = []
    const picked: { lat: number; lng: number }[] = []
    for (const x of scored.slice().sort((a, b) => b.sc - a.sc)) {
      if (top.length >= 3) break
      const near = picked.some((p) => Math.hypot((p.lat - x.c.lat) * M_PER_LAT, (p.lng - x.c.lng) * M_PER_LAT * Math.cos((x.c.lat * Math.PI) / 180)) <= 80)
      if (near) continue
      picked.push(x.c)
      top.push({ lat: x.c.lat, lng: x.c.lng, name: x.d.name, prob: x.d.prob, level: x.d.lv, reason: x.d.reason })
    }
    const out: ParkingDemand = { hour: h, cellMeters: CELL_M, cells: scored.map((x) => ({ lat: x.c.lat, lng: x.c.lng, level: x.d.lv as 1 | 2 | 3 | 4 })), top }
    demandCache.set(h, out)
    return out
  }

  /** 任一位置在指定時刻的需求評估（點選地圖任意處放置位置時使用）。 */
  async function getParkingScore(hour: number, lat: number, lng: number): Promise<ParkingSpot> {
    const h = Math.min(22, Math.max(7, Math.round(hour * 2) / 2))
    const g = await buildDemandGrid()
    const k = g.sources.map((s) => {
      const dy = (lat - s.lat) * M_PER_LAT
      const dx = (lng - s.lng) * M_PER_LAT * Math.cos((lat * Math.PI) / 180)
      return Math.exp(-(dx * dx + dy * dy) / (2 * s.sigma * s.sigma))
    })
    const d = describe(g, k, h)
    return { lat, lng, name: d.name, prob: d.prob, level: d.lv, reason: d.reason }
  }


  return { getParkingDemand, getParkingScore }
}
