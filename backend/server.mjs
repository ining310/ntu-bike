import { createServer } from 'node:http'
import pg from 'pg'
import { createApiHandler } from './api.mjs'
import { connectMongo } from './mongo.mjs'
import { createParking } from './parking.mjs'
import { createSearches } from './searches.mjs'
import { createYbike } from './ybike.mjs'

const db = new pg.Pool({ connectionString: process.env.NTUBIKE_DATABASE_URL })
const port = Number(process.env.NTUBIKE_API_PORT ?? 3001)
db.on('error', (error) => console.error(error))

// MongoDB 為必要元件：未設定或連不上就不啟動
const mongo = await connectMongo()

// 資料庫端的應用程式時鐘偏移（開發／展示用，見 migration 005），YouBike 重播需與它一致。
const { rows: [{ offset_ms: offsetMs }] } = await db.query(
  'SELECT round(extract(epoch FROM (app_now() - clock_timestamp())) * 1000)::bigint AS offset_ms')
const ybike = createYbike(db, mongo.db, () => Number(offsetMs))
const searches = await createSearches(mongo.db)
const parking = createParking(db)
parking.warm().catch((error) => console.error('停放需求預先計算失敗', error))

createServer(createApiHandler(db, { ybike, searches, parking })).listen(port, '127.0.0.1', () => {
  console.log(`NTU Bike API listening on http://127.0.0.1:${port}`)
  console.log(`PostgreSQL + MongoDB（${mongo.db.databaseName}）已連線`)
})
setInterval(() => db.query('SELECT sweep_slots()').catch((error) => console.error(error)), 30_000).unref()
