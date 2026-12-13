// 由 PostgreSQL 的租借與地標產生示範搜尋事件並載入 MongoDB（會先清空 search_logs，可重複執行）
//   亂數種子固定，且以 app_now() 為「現在」：同一份資料與同一個時鐘（db:clock）下，每次產生的事件相同
//   借車前 1–20 分鐘有一筆搜尋該地標；另加入無轉換的地標、關鍵字與「搜尋此區域」事件
import '../env.mjs'
import pg from 'pg'
import { connectMongo } from '../searchlogs.mjs'

if (!process.env.NTUBIKE_DATABASE_URL) throw new Error('請設定 NTUBIKE_DATABASE_URL')
const db = new pg.Client({ connectionString: process.env.NTUBIKE_DATABASE_URL })
await db.connect()
const { client, searchLogs } = await connectMongo()
let seed = 42
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const int = (a, b) => a + Math.floor(rand() * (b - a + 1))
const pick = (list) => list[Math.floor(rand() * list.length)]
const KEYWORDS = ['黑色', '白色', '藍色', '紅色', '有車籃', '摺疊', '淑女車', '登山車', '公路車', '有後座']

try {
  // 固定排序與以資料庫的應用程式時間（app_now，可用 npm run db:clock 設定）為「現在」，同一份資料每次產生的事件相同
  const landmarks = (await db.query("SELECT landmark_id, center_lat, center_lng FROM landmark WHERE status = 'Active' ORDER BY landmark_id")).rows
  const users = (await db.query("SELECT user_id FROM app_user WHERE role = 'User' AND status = 'Active' ORDER BY user_id")).rows.map((r) => r.user_id)
  const rentals = (await db.query(`SELECT r.borrower_id, r.start_at, s.landmark_id FROM rental r JOIN available_slot s USING (slot_id) ORDER BY r.rental_id`)).rows
  const hours = [8, 9, 12, 13, 17, 18] // 台北時間的搜尋高峰
  const events = []
  const base = { keyword: null, landmark_id: null, search_location: null, radius_m: null }

  for (const r of rentals) {
    events.push({ ...base, user_id: r.borrower_id, type: 'landmark', landmark_id: Number(r.landmark_id),
      timestamp: new Date(r.start_at.getTime() - int(1, 20) * 60_000), results_found: int(1, 5) })
  }
  const weight = new Map()
  for (const r of rentals) weight.set(Number(r.landmark_id), (weight.get(Number(r.landmark_id)) ?? 0) + 1)
  const hot = landmarks.map((l) => l.landmark_id).flatMap((id) => Array(1 + (weight.get(Number(id)) ?? 0)).fill(Number(id)))
  const now = (await db.query('SELECT app_now() AS now')).rows[0].now.getTime()
  const someTime = () => {
    const d = new Date(now - int(0, 29) * 86400_000)
    d.setUTCHours(pick(hours) - 8, int(0, 59), int(0, 59), 0) // 台北時間
    return d.getTime() > now ? new Date(d.getTime() - 86400_000) : d
  }
  for (let i = 0; i < Math.max(300, rentals.length * 2); i++) {
    events.push({ ...base, user_id: pick(users), type: 'landmark', landmark_id: pick(hot), timestamp: someTime(), results_found: int(0, 4) })
  }
  for (let i = 0; i < 200; i++) {
    events.push({ ...base, user_id: rand() < 0.9 ? pick(users) : null, type: 'keyword', keyword: pick(KEYWORDS), timestamp: someTime(), results_found: int(0, 5) })
  }
  for (let i = 0; i < 200; i++) {
    const l = pick(landmarks)
    events.push({ ...base, user_id: rand() < 0.9 ? pick(users) : null, type: 'area', timestamp: someTime(), results_found: int(0, 6),
      search_location: { type: 'Point', coordinates: [Number(l.center_lng) + (rand() - 0.5) * 0.002, Number(l.center_lat) + (rand() - 0.5) * 0.002] },
      radius_m: int(100, 400) })
  }
  await searchLogs.deleteMany({})
  await searchLogs.insertMany(events)
  console.log(`已載入 ${events.length} 筆搜尋事件`)
} finally {
  await client.close()
  await db.end()
}
