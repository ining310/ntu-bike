import { MongoClient } from 'mongodb'
import { ApiError } from './rentals.mjs'

// 搜尋事件（MongoDB）：只新增、不修改。landmark_id 指向 PostgreSQL，分析時再以 id 連結。
//   type = landmark（搜尋地標）| keyword（其他關鍵字，例如車輛特徵）| area（地圖「搜尋此區域」）
//   area 才有 search_location（畫面中心，GeoJSON）與 radius_m（中心到畫面邊緣的距離）
export const defaultMongoUrl = 'mongodb://127.0.0.1:27017/ntu_bike'

export async function connectMongo(url = process.env.NTUBIKE_MONGODB_URL ?? defaultMongoUrl) {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 3000 })
  try {
    await client.connect()
    const searchLogs = client.db().collection('search_logs')
    await Promise.all([
      searchLogs.createIndex({ timestamp: -1 }),
      searchLogs.createIndex({ type: 1, landmark_id: 1 }),
      searchLogs.createIndex({ user_id: 1, timestamp: -1 }, { sparse: true }),
      searchLogs.createIndex({ search_location: '2dsphere' }),
    ])
    return { client, searchLogs }
  } catch (error) {
    await client.close().catch(() => {})
    throw new Error(`無法連線至 MongoDB（${url}）：${error.message}。請先安裝並啟動 MongoDB，或設定 NTUBIKE_MONGODB_URL。`)
  }
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export async function buildSearchEvent(db, userId, input) {
  const type = input?.type
  if (!['landmark', 'keyword', 'area'].includes(type)) throw new ApiError(400, 'INVALID', '搜尋類型不正確')
  const found = input.resultsFound
  if (!Number.isInteger(found) || found < 0 || found > 10000) throw new ApiError(400, 'INVALID', '搜尋結果數不正確')
  const event = {
    user_id: userId, type, timestamp: null, keyword: null, landmark_id: null,
    search_location: null, radius_m: null, results_found: found,
  }
  if (type === 'keyword') {
    const keyword = String(input.keyword ?? '').trim()
    if (!keyword || keyword.length > 50) throw new ApiError(400, 'INVALID', '搜尋關鍵字不正確')
    event.keyword = keyword
  } else if (type === 'landmark') {
    const id = input.landmarkId
    if (!Number.isInteger(id) || !(await db.query('SELECT 1 FROM landmark WHERE landmark_id = $1', [id])).rowCount) {
      throw new ApiError(400, 'INVALID', '地標不存在')
    }
    event.landmark_id = id
  } else {
    const lat = num(input.lat)
    const lng = num(input.lng)
    const radius = num(input.radiusM)
    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180 || radius === null || radius <= 0 || radius > 20000) {
      throw new ApiError(400, 'INVALID', '搜尋範圍不正確')
    }
    event.search_location = { type: 'Point', coordinates: [lng, lat] }
    event.radius_m = Math.round(radius)
  }
  // 與租借時間同一個時鐘（app_now），分析時才能比對
  event.timestamp = (await db.query('SELECT app_now() AS now')).rows[0].now
  return event
}

export async function logSearch(db, searchLogs, userId, input) {
  const event = await buildSearchEvent(db, userId, input)
  // 紀錄失敗不影響搜尋本身
  await searchLogs.insertOne(event).catch((error) => console.error('search_logs 寫入失敗：', error.message))
}

/* ---------------- 分析：Mongo 彙總，再以 id 連結 PostgreSQL ---------------- */

const CONVERT_WINDOW_MINUTES = 60

export async function analyzeSearches(db, searchLogs, { days = 30, top = 10 } = {}) {
  const since = new Date((await db.query('SELECT app_now() AS now')).rows[0].now.getTime() - days * 86400_000)
  const recent = { timestamp: { $gte: since } }
  const names = new Map((await db.query('SELECT landmark_id, landmark_name, center_lat, center_lng FROM landmark')).rows
    .map((r) => [Number(r.landmark_id), r]))
  const landmarkName = (id) => names.get(Number(id))?.landmark_name ?? `#${id}`

  const hotLandmarks = (await searchLogs.aggregate([
    { $match: { ...recent, type: 'landmark' } },
    { $group: { _id: '$landmark_id', searches: { $sum: 1 }, users: { $addToSet: '$user_id' } } },
    { $project: { searches: 1, users: { $size: '$users' } } },
    { $sort: { searches: -1 } },
    { $limit: top },
  ]).toArray()).map((r) => ({ landmarkId: r._id, landmarkName: landmarkName(r._id), searches: r.searches, users: r.users }))

  const hotKeywords = (await searchLogs.aggregate([
    { $match: { ...recent, type: 'keyword' } },
    { $group: { _id: '$keyword', searches: { $sum: 1 } } },
    { $sort: { searches: -1 } },
    { $limit: top },
  ]).toArray()).map((r) => ({ keyword: r._id, searches: r.searches }))

  const noResult = (await searchLogs.aggregate([
    { $match: { ...recent, type: { $in: ['landmark', 'keyword'] }, results_found: 0 } },
    { $group: { _id: { landmark: '$landmark_id', keyword: '$keyword' }, searches: { $sum: 1 } } },
    { $sort: { searches: -1 } },
    { $limit: top },
  ]).toArray()).map((r) => ({
    target: r._id.landmark !== null ? landmarkName(r._id.landmark) : r._id.keyword, searches: r.searches,
  }))

  // 地標周邊 300 公尺內「搜尋此區域卻沒有車」的次數（2dsphere 地理查詢）
  const unmetByLandmark = []
  for (const [id, l] of names) {
    const count = await searchLogs.countDocuments({
      ...recent, type: 'area', results_found: 0,
      search_location: { $geoWithin: { $centerSphere: [[Number(l.center_lng), Number(l.center_lat)], 300 / 6378100] } },
    })
    if (count) unmetByLandmark.push({ landmarkId: id, landmarkName: l.landmark_name, searches: count })
  }
  unmetByLandmark.sort((a, b) => b.searches - a.searches)

  // 搜了沒借車：搜尋後 1 小時內，同一使用者沒有任何租借
  const members = await searchLogs.find({ ...recent, user_id: { $ne: null }, results_found: { $gt: 0 } },
    { projection: { user_id: 1, timestamp: 1, landmark_id: 1, type: 1 } }).toArray()
  let converted = new Set()
  if (members.length) {
    const { rows } = await db.query(`
      SELECT v.i FROM unnest($1::text[], $2::timestamptz[]) WITH ORDINALITY AS v(user_id, at, i)
      WHERE EXISTS (SELECT 1 FROM rental r WHERE r.borrower_id = v.user_id
        AND r.start_at >= v.at AND r.start_at < v.at + make_interval(mins => $3))`,
    [members.map((m) => m.user_id), members.map((m) => m.timestamp), CONVERT_WINDOW_MINUTES])
    converted = new Set(rows.map((r) => Number(r.i) - 1))
  }
  const byLandmark = new Map()
  members.forEach((m, i) => {
    if (m.type !== 'landmark') return
    const s = byLandmark.get(m.landmark_id) ?? { searches: 0, rented: 0 }
    s.searches += 1
    if (converted.has(i)) s.rented += 1
    byLandmark.set(m.landmark_id, s)
  })
  const notRented = [...byLandmark].filter(([, s]) => s.searches >= 5)
    .map(([id, s]) => ({ landmarkName: landmarkName(id), searches: s.searches, rented: s.rented, rate: Math.round((100 * s.rented) / s.searches) }))
    .sort((a, b) => a.rate - b.rate).slice(0, top)

  return {
    days, total: await searchLogs.countDocuments(recent), hotLandmarks, hotKeywords, noResult, unmetByLandmark: unmetByLandmark.slice(0, top),
    conversion: { windowMinutes: CONVERT_WINDOW_MINUTES, searches: members.length, rented: converted.size, lowestByLandmark: notRented },
  }
}
