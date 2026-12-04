import { ApiError, distanceMeters, validPosition } from './rentals.mjs'
import { inCampus } from './slots.mjs'

// 建議停放地點：由資料庫的歷史租借與開放時段統計。
// - 借用熱度：各租借「取車地點」（時段停放位置）與時刻（台北時間）的分布，以高斯核平滑成 14 公尺格狀熱力，
//   同一時刻前後 1 小時的借用依距離時刻遠近加權。
// - 被借機率：歷史上「在這附近、涵蓋此時刻的開放時段」中，有多少比例在此時刻前後 30 分鐘內被借走（拉普拉斯平滑）。
const CELL_M = 14
const M_PER_LAT = 111000
const BOUNDS = { south: 25.0105, north: 25.0245, west: 121.5325, east: 121.5475 }
const SIGMA = 1.8 // 以格為單位，約 25 公尺
const RADIUS = 4
const NEAR_M = 60
const TTL_MS = 5 * 60_000
const HOURS = Array.from({ length: 31 }, (_, i) => 7 + i * 0.5)

const midLat = (BOUNDS.south + BOUNDS.north) / 2
const dLat = CELL_M / M_PER_LAT
const dLng = CELL_M / (M_PER_LAT * Math.cos((midLat * Math.PI) / 180))
const rows = Math.floor((BOUNDS.north - BOUNDS.south) / dLat)
const cols = Math.floor((BOUNDS.east - BOUNDS.west) / dLng)
const cellLat = (i) => BOUNDS.south + dLat / 2 + i * dLat
const cellLng = (j) => BOUNDS.west + dLng / 2 + j * dLng

const kernel = []
for (let di = -RADIUS; di <= RADIUS; di++) {
  for (let dj = -RADIUS; dj <= RADIUS; dj++) kernel.push([di, dj, Math.exp(-(di * di + dj * dj) / (2 * SIGMA * SIGMA))])
}

const snap = (hour) => Math.min(22, Math.max(7, Math.round(hour * 2) / 2))
const level = (nm) => (nm < 0.16 ? 0 : nm < 0.32 ? 1 : nm < 0.52 ? 2 : nm < 0.76 ? 3 : 4)

export function createParking(db) {
  let cache = null

  async function load() {
    if (cache && Date.now() - cache.at < TTL_MS) return cache
    const [{ rows: rentals }, { rows: slots }, { rows: landmarks }] = await Promise.all([
      db.query(`SELECT s.init_lat::float8 AS lat, s.init_lng::float8 AS lng,
          (extract(hour FROM r.start_at AT TIME ZONE 'Asia/Taipei') + extract(minute FROM r.start_at AT TIME ZONE 'Asia/Taipei') / 60)::float8 AS h
        FROM rental r JOIN available_slot s USING (slot_id)`),
      db.query(`SELECT s.init_lat::float8 AS lat, s.init_lng::float8 AS lng,
          (extract(hour FROM s.open_at AT TIME ZONE 'Asia/Taipei') + extract(minute FROM s.open_at AT TIME ZONE 'Asia/Taipei') / 60)::float8 AS open_h,
          (extract(hour FROM s.return_deadline AT TIME ZONE 'Asia/Taipei') + extract(minute FROM s.return_deadline AT TIME ZONE 'Asia/Taipei') / 60)::float8 AS end_h,
          COALESCE(array_agg((extract(hour FROM r.start_at AT TIME ZONE 'Asia/Taipei') + extract(minute FROM r.start_at AT TIME ZONE 'Asia/Taipei') / 60)::float8)
            FILTER (WHERE r.rental_id IS NOT NULL), '{}') AS starts
        FROM available_slot s LEFT JOIN rental r USING (slot_id)
        WHERE s.status IN ('Closed', 'Unreturned') GROUP BY s.slot_id`),
      db.query(`SELECT landmark_name AS name, center_lat::float8 AS lat, center_lng::float8 AS lng FROM landmark WHERE status = 'Active'`),
    ])

    const grids = new Map()
    const positives = []
    for (const h of HOURS) {
      const grid = new Float32Array(rows * cols)
      for (const r of rentals) {
        const w = 1 - Math.abs(r.h - h) / 1.5
        if (w <= 0) continue
        const i = Math.round((r.lat - BOUNDS.south - dLat / 2) / dLat)
        const j = Math.round((r.lng - BOUNDS.west - dLng / 2) / dLng)
        for (const [di, dj, k] of kernel) {
          const ii = i + di
          const jj = j + dj
          if (ii >= 0 && ii < rows && jj >= 0 && jj < cols) grid[ii * cols + jj] += w * k
        }
      }
      for (const v of grid) if (v > 0.05) positives.push(v)
      grids.set(h, grid)
    }
    positives.sort((a, b) => a - b)
    const scale = positives[Math.floor(positives.length * 0.995)] || 1
    // 全校的基準被借機率（任一時段、前後 30 分鐘內有人借），作為資料稀少處的先驗
    let covered = 0
    let hit = 0
    for (const s of slots) {
      for (const h of HOURS) {
        if (s.open_h <= h && h < s.end_h) {
          covered++
          if (s.starts.some((t) => Math.abs(t - h) <= 0.5)) hit++
        }
      }
    }
    const base = covered ? hit / covered : 0.5
    cache = { at: Date.now(), rentals, slots, landmarks, grids, max: scale, base }
    return cache
  }

  const nearestLandmark = (data, lat, lng) => {
    let best = null
    for (const l of data.landmarks) {
      const d = distanceMeters(lat, lng, l.lat, l.lng)
      if (!best || d < best.d) best = { name: l.name, d }
    }
    return best && best.d <= 150 ? best.name : null
  }

  function describe(data, hour, lat, lng, score) {
    const lv = level(Math.min(1, score / data.max))
    const near = data.rentals.filter((r) => Math.abs(r.h - hour) <= 1 && distanceMeters(lat, lng, r.lat, r.lng) <= NEAR_M).length
    const around = data.slots.filter((s) => s.open_h <= hour && hour < s.end_h && distanceMeters(lat, lng, s.lat, s.lng) <= NEAR_M)
    const taken = around.filter((s) => s.starts.some((h) => Math.abs(h - hour) <= 0.5)).length
    // 資料稀少處以「全校基準 × 該處熱度」為先驗：熱度低的地方先驗也低，不會因為沒有資料就被估成容易被借
    const prior = data.base * (0.4 + 0.6 * Math.min(1, score / data.max))
    const prob = Math.round(Math.min(0.97, Math.max(0.03, (taken + prior * 6) / (around.length + 6))) * 100)
    const place = nearestLandmark(data, lat, lng)
    return {
      lat, lng, level: lv, prob,
      name: lv === 0 || !place ? '人流較少的位置' : `${place}附近`,
      reason: lv === 0 ? `此時段附近的借用紀錄很少（${near} 筆）` : `過去在這個時段，附近已有 ${near} 筆借用`,
    }
  }

  const scoreAt = (data, hour, lat, lng) => {
    const i = Math.min(rows - 1, Math.max(0, Math.round((lat - BOUNDS.south - dLat / 2) / dLat)))
    const j = Math.min(cols - 1, Math.max(0, Math.round((lng - BOUNDS.west - dLng / 2) / dLng)))
    return data.grids.get(hour)[i * cols + j]
  }

  return {
    warm: () => load().then(() => undefined),
    async demand(rawHour) {
      const hour = snap(rawHour)
      const data = await load()
      const grid = data.grids.get(hour)
      const cells = []
      const ranked = []
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const score = grid[i * cols + j]
          const lv = level(Math.min(1, score / data.max))
          if (lv > 0) {
            cells.push({ lat: cellLat(i), lng: cellLng(j), level: lv })
            ranked.push({ i, j, score })
          }
        }
      }
      ranked.sort((a, b) => b.score - a.score)
      const top = []
      for (const c of ranked) {
        if (top.length >= 3) break
        const lat = cellLat(c.i)
        const lng = cellLng(c.j)
        if (top.some((t) => distanceMeters(lat, lng, t.lat, t.lng) <= 80)) continue
        top.push(describe(data, hour, lat, lng, c.score))
      }
      return { hour, cellMeters: CELL_M, cells, top }
    },
    async score(rawHour, lat, lng) {
      if (!validPosition(lat, lng) || !inCampus(lat, lng)) throw new ApiError(400, 'INVALID', '位置須在台大校園範圍內')
      const hour = snap(rawHour)
      const data = await load()
      return describe(data, hour, lat, lng, scoreAt(data, hour, lat, lng))
    },
  }
}
