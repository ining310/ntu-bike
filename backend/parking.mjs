import { ApiError } from './rentals.mjs'

// 推薦停放地點：以平日（週一至週五）的歷史算「這個時段、附近 60 公尺內平均每小時被借幾次」，
// 再依附近 150 公尺內 YouBike 站此時段沒車的比例最多加成 50%（借不到 YouBike 的人會找共享車）。
//   需求 = 每小時借車次數 × (1 + 0.5 × 缺車程度)；以 14 公尺格子表示，分 4 級
const CELL_M = 14
const NEAR_M = 60
const STATION_M = 150
const BOOST = 0.5
const LEVELS = [0.3, 0.7, 1.3, 2.0] // 需求達此值為 1、2、3、4 級
const CACHE_MS = 30 * 60_000
const SPACING_M = 80 // 前三名之間的最小距離

// 校園範圍左下角與每度換算的公尺（與前端 CAMPUS_BOUNDS 一致）
const GEO = `SELECT 25.0105::float8 AS south, 121.5325::float8 AS west, 111000.0::float8 AS m_lat,
                    111000.0 * cos(radians(25.0175)) AS m_lng`
const LOCAL_MIN = (column) => `(EXTRACT(hour FROM ${column} AT TIME ZONE 'Asia/Taipei') * 60 + EXTRACT(minute FROM ${column} AT TIME ZONE 'Asia/Taipei'))`
const weekday = (column) => `EXTRACT(isodow FROM ${column} AT TIME ZONE 'Asia/Taipei') <= 5`

// 各 YouBike 站在 [h-0.5, h+0.5) 的缺車比例（快照中可借車數為 0 的比例），換算成校園公尺座標
const SHORTAGE_CTES = `
  stp AS MATERIALIZED (
    SELECT (st.longitude - g.west) * g.m_lng AS x, (st.latitude - g.south) * g.m_lat AS y, sh.ratio
    FROM (SELECT h.sno, avg((h.available_rent_bikes = 0)::int)::float8 AS ratio
          FROM ybike_history h
          WHERE ${weekday('h.update_time')}
            AND ${LOCAL_MIN('h.update_time')} >= ($1::float8 - 0.5) * 60
            AND ${LOCAL_MIN('h.update_time')} <  ($1::float8 + 0.5) * 60
          GROUP BY h.sno HAVING avg((h.available_rent_bikes = 0)::int) > 0) sh
    JOIN ybike_station st USING (sno), g)`

const DAYS_CTE = `days AS (
    SELECT GREATEST(1, count(DISTINCT (start_at AT TIME ZONE 'Asia/Taipei')::date))::float8 AS n
    FROM rental WHERE ${weekday('start_at')})`

const RENTALS = 'rental r JOIN available_slot s USING (slot_id) CROSS JOIN g'
const IN_WINDOW = `${weekday('r.start_at')}
      AND ${LOCAL_MIN('r.start_at')} >= ($1::float8 - 0.5) * 60
      AND ${LOCAL_MIN('r.start_at')} <  ($1::float8 + 0.5) * 60`

const level = (score) => LEVELS.filter((t) => score >= t).length
const clampHour = (hour) => {
  if (!Number.isFinite(hour)) throw new ApiError(400, 'INVALID', '時段不正確')
  return Math.min(22, Math.max(7, Math.round(hour * 2) / 2))
}
const round1 = (v) => Math.round(v * 10) / 10

function reasonOf(perHour, shortage) {
  const base = `平日此時段附近平均每小時被借 ${round1(perHour)} 次`
  return shortage >= 0.5 ? `${base}，且附近 YouBike 站常沒車` : base
}

async function nameAt(db, lat, lng) {
  const { rows } = await db.query(`
    SELECT landmark_name,
           sqrt(power((center_lat - $1) * 111000, 2) + power((center_lng - $2) * 111000 * cos(radians($1)), 2)) AS m
    FROM landmark WHERE status = 'Active' ORDER BY m LIMIT 1`, [lat, lng])
  return rows[0] && rows[0].m <= 200 ? `${rows[0].landmark_name}附近` : '校園一角'
}

async function computeDemand(db, hour) {
  // near：每個有借車紀錄的格子，擴散到 60 公尺內的格子；stn：格子附近 YouBike 缺車程度（0–1）
  const { rows } = await db.query(`
    WITH g AS (${GEO}),
    ${DAYS_CTE},
    src AS (
      SELECT floor(((s.init_lng - g.west) * g.m_lng) / ${CELL_M})::int AS cx,
             floor(((s.init_lat - g.south) * g.m_lat) / ${CELL_M})::int AS cy, count(*) AS n
      FROM ${RENTALS} WHERE ${IN_WINDOW} GROUP BY 1, 2),
    near AS (
      SELECT src.cx + dx AS cx, src.cy + dy AS cy, sum(src.n) AS n
      FROM src, generate_series(-5, 5) dx, generate_series(-5, 5) dy
      WHERE sqrt(dx * dx + dy * dy) * ${CELL_M} <= ${NEAR_M}
      GROUP BY 1, 2),
    ${SHORTAGE_CTES},
    stn AS (
      SELECT n.cx, n.cy, n.n,
             COALESCE(max(stp.ratio * (1 - d.m / ${STATION_M})) FILTER (WHERE d.m < ${STATION_M}), 0) AS s
      FROM near n
      LEFT JOIN stp ON abs(stp.x - (n.cx + 0.5) * ${CELL_M}) < ${STATION_M} AND abs(stp.y - (n.cy + 0.5) * ${CELL_M}) < ${STATION_M}
      CROSS JOIN LATERAL (SELECT sqrt(power((n.cx + 0.5) * ${CELL_M} - stp.x, 2) + power((n.cy + 0.5) * ${CELL_M} - stp.y, 2)) AS m) d
      GROUP BY n.cx, n.cy, n.n)
    SELECT (25.0105 + (cy + 0.5) * ${CELL_M} / 111000.0)::float8 AS lat,
           (121.5325 + (cx + 0.5) * ${CELL_M} / (111000.0 * cos(radians(25.0175))))::float8 AS lng,
           (stn.n / days.n)::float8 AS per_hour, s::float8 AS shortage
    FROM stn, days`, [hour])

  const scored = rows
    .map((r) => ({ lat: r.lat, lng: r.lng, perHour: r.per_hour, shortage: r.shortage, score: r.per_hour * (1 + BOOST * r.shortage) }))
    .map((c) => ({ ...c, level: level(c.score) }))
    .filter((c) => c.level > 0)

  const top = []
  const mPerLng = 111000 * Math.cos((25.0175 * Math.PI) / 180)
  for (const c of scored.slice().sort((a, b) => b.score - a.score)) {
    if (top.length >= 3) break
    if (top.some((t) => Math.hypot((t.lat - c.lat) * 111000, (t.lng - c.lng) * mPerLng) < SPACING_M)) continue
    top.push(c)
  }
  const spots = await Promise.all(top.map(async (c) => ({
    lat: c.lat, lng: c.lng, name: await nameAt(db, c.lat, c.lng), perHour: round1(c.perHour), level: c.level, reason: reasonOf(c.perHour, c.shortage),
  })))

  const stations = (await db.query(`
    WITH g AS (${GEO})
    SELECT st.sno, st.sna, st.latitude::float8 AS lat, st.longitude::float8 AS lng, COALESCE(sh.ratio, 0) AS shortage
    FROM ybike_station st
    LEFT JOIN (SELECT h.sno, avg((h.available_rent_bikes = 0)::int)::float8 AS ratio FROM ybike_history h
               WHERE ${weekday('h.update_time')}
                 AND ${LOCAL_MIN('h.update_time')} >= ($1::float8 - 0.5) * 60
                 AND ${LOCAL_MIN('h.update_time')} <  ($1::float8 + 0.5) * 60 GROUP BY h.sno) sh USING (sno)
    ORDER BY st.sno`, [hour])).rows

  return {
    hour,
    cellMeters: CELL_M,
    cells: scored.map((c) => ({ lat: c.lat, lng: c.lng, level: c.level })),
    top: spots,
    stations: stations.map((s) => ({ sno: s.sno, name: s.sna.replace(/^YouBike2\.0_/, ''), lat: s.lat, lng: s.lng, shortage: round1(s.shortage * 10) / 10 })),
  }
}

const cache = new Map()
export function parkingDemand(db, hourInput) {
  const hour = clampHour(Number(hourInput))
  const hit = cache.get(hour)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value
  const value = computeDemand(db, hour)
  cache.set(hour, { at: Date.now(), value })
  value.catch(() => cache.delete(hour))
  return value
}

export async function parkingScore(db, hourInput, lat, lng) {
  const hour = clampHour(Number(hourInput))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 25.0105 || lat > 25.0245 || lng < 121.5325 || lng > 121.5475) {
    throw new ApiError(400, 'INVALID', '位置不在校園範圍內')
  }
  // 與熱力格相同的算法：位置先對齊所在格子的中心，數值才會與格子、前三名一致
  const { rows } = await db.query(`
    WITH g AS (${GEO}),
    ${DAYS_CTE},
    pt AS (SELECT floor(($3::float8 - g.west) * g.m_lng / ${CELL_M})::int AS cx, floor(($2::float8 - g.south) * g.m_lat / ${CELL_M})::int AS cy,
                  (floor(($3::float8 - g.west) * g.m_lng / ${CELL_M}) + 0.5) * ${CELL_M} AS x,
                  (floor(($2::float8 - g.south) * g.m_lat / ${CELL_M}) + 0.5) * ${CELL_M} AS y FROM g),
    src AS (
      SELECT floor(((s.init_lng - g.west) * g.m_lng) / ${CELL_M})::int AS cx,
             floor(((s.init_lat - g.south) * g.m_lat) / ${CELL_M})::int AS cy, count(*) AS n
      FROM ${RENTALS} WHERE ${IN_WINDOW} GROUP BY 1, 2),
    rent AS (
      SELECT COALESCE(sum(src.n), 0)::float8 AS n FROM src, pt
      WHERE sqrt(power(src.cx - pt.cx, 2) + power(src.cy - pt.cy, 2)) * ${CELL_M} <= ${NEAR_M}),
    ${SHORTAGE_CTES}
    SELECT rent.n / days.n AS per_hour,
           COALESCE((SELECT max(stp.ratio * (1 - sqrt(power(stp.x - pt.x, 2) + power(stp.y - pt.y, 2)) / ${STATION_M}))
                     FROM stp, pt WHERE sqrt(power(stp.x - pt.x, 2) + power(stp.y - pt.y, 2)) < ${STATION_M}), 0) AS shortage
    FROM rent, days`, [hour, lat, lng])
  const perHour = rows[0].per_hour
  const shortage = rows[0].shortage
  const lv = level(perHour * (1 + BOOST * shortage))
  return {
    lat, lng, name: await nameAt(db, lat, lng), perHour: round1(perHour), level: lv,
    reason: lv === 0 ? '此時段附近很少人借車，較不容易被借走' : reasonOf(perHour, shortage),
  }
}
