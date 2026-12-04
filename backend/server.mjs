import { createServer } from 'node:http'
import pg from 'pg'
import { createApiHandler } from './api.mjs'
import { createYbike } from './ybike.mjs'

const db = new pg.Pool({ connectionString: process.env.NTUBIKE_DATABASE_URL })
const port = Number(process.env.NTUBIKE_API_PORT ?? 3001)
db.on('error', (error) => console.error(error))

// 資料庫端的應用程式時鐘偏移（開發／展示用，見 migration 005），YouBike 重播需與它一致。
const { rows: [{ offset_ms: offsetMs }] } = await db.query(
  'SELECT round(extract(epoch FROM (app_now() - clock_timestamp())) * 1000)::bigint AS offset_ms')
const ybike = createYbike(db, process.env.NTUBIKE_MONGODB_URL, () => Number(offsetMs))

createServer(createApiHandler(db, ybike)).listen(port, '127.0.0.1', () => {
  console.log(`NTU Bike API listening on http://127.0.0.1:${port}`)
  console.log(`YouBike history: ${process.env.NTUBIKE_MONGODB_URL ? 'MongoDB' : 'PostgreSQL (fallback)'}`)
})
setInterval(() => db.query('SELECT sweep_slots()').catch((error) => console.error(error)), 30_000).unref()
