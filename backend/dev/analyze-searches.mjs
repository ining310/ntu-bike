// 搜尋紀錄分析（MongoDB 彙總，以 id 連結 PostgreSQL）：npm run analyze:searches -- [天數]
import '../env.mjs'
import pg from 'pg'
import { analyzeSearches, connectMongo } from '../searchlogs.mjs'

if (!process.env.NTUBIKE_DATABASE_URL) throw new Error('請設定 NTUBIKE_DATABASE_URL')
const db = new pg.Pool({ connectionString: process.env.NTUBIKE_DATABASE_URL })
const { client, searchLogs } = await connectMongo()
try {
  const r = await analyzeSearches(db, searchLogs, { days: Number(process.argv[2]) || 30 })
  console.log(`近 ${r.days} 天搜尋 ${r.total} 筆\n`)
  console.log('熱門搜尋地標'); console.table(r.hotLandmarks)
  console.log('熱門關鍵字'); console.table(r.hotKeywords)
  console.log('搜尋無結果'); console.table(r.noResult)
  console.log('「搜尋此區域」無車的熱點（地標 300 公尺內）'); console.table(r.unmetByLandmark)
  console.log(`搜了有車但未在 ${r.conversion.windowMinutes} 分鐘內借車：${r.conversion.searches - r.conversion.rented} / ${r.conversion.searches}`)
  console.log('借車轉換率最低的地標（至少 5 次搜尋）'); console.table(r.conversion.lowestByLandmark)
} finally {
  await client.close()
  await db.end()
}
