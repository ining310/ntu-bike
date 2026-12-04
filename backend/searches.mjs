// 借車搜尋紀錄：每位使用者最近 5 個不重複的關鍵字，存於 MongoDB 的 search_history 集合。
// 文件：{ userId, q, at }；(userId, q) 唯一，重複搜尋只更新時間。訪客不留紀錄。
const KEEP = 5

export async function createSearches(mongoDb) {
  const collection = mongoDb.collection('search_history')
  await collection.createIndex({ userId: 1, q: 1 }, { unique: true })
  await collection.createIndex({ userId: 1, at: -1 })

  return {
    async list(userId) {
      if (!userId) return []
      return (await collection.find({ userId }).sort({ at: -1 }).limit(KEEP).toArray()).map((d) => d.q)
    },
    async add(userId, input) {
      const q = typeof input === 'string' ? input.trim() : ''
      if (!userId || !q) return
      if (q.length > 50) return
      await collection.updateOne({ userId, q }, { $set: { at: new Date() } }, { upsert: true })
      const stale = await collection.find({ userId }, { projection: { _id: 1 } }).sort({ at: -1 }).skip(KEEP).toArray()
      if (stale.length) await collection.deleteMany({ _id: { $in: stale.map((d) => d._id) } })
    },
    async clear(userId) {
      if (userId) await collection.deleteMany({ userId })
    },
  }
}
