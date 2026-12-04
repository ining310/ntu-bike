import { MongoClient } from 'mongodb'

/** MongoDB 為必要元件（YouBike 歷史快照、借車搜尋紀錄）；未設定或連不上時直接失敗。 */
export async function connectMongo(url = process.env.NTUBIKE_MONGODB_URL) {
  if (!url) {
    throw new Error('請設定 NTUBIKE_MONGODB_URL（例如 mongodb://127.0.0.1:27017），本系統的 NoSQL 場景需要 MongoDB')
  }
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
  } catch (error) {
    throw new Error(`無法連線至 MongoDB（${url}）：${error.message}`)
  }
  return { client, db: client.db(process.env.NTUBIKE_MONGODB_DB ?? 'ntu_bike') }
}
