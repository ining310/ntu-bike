import { MongoClient } from 'mongodb'

// YouBike 歷史快照（台大周邊 162 站、每分鐘）。有設定 NTUBIKE_MONGODB_URL 時存於 MongoDB，
// 否則使用 PostgreSQL 的 ybike_history 備援。資料是 2026-10-20 的一整天，
// 查詢時把「現在的台北時刻」對應到該日同一時刻（重播），讓換車資訊看起來是即時的。
const REPLAY_DATE = '2026-10-20'
const WINDOW_MINUTES = 120
const CACHE_MS = 30_000

const pad = (n) => String(n).padStart(2, '0')

function taipeiClock(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(now).map((p) => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

const stamp = (date, minutes) => `${date} ${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`

export function createYbike(db, mongoUrl, clockOffsetMs = () => 0) {
  let mongo = null
  let collection = null
  let cache = null

  async function mongoCollection() {
    if (!mongoUrl) return null
    if (!collection) {
      mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 3000 })
      await mongo.connect()
      collection = mongo.db(process.env.NTUBIKE_MONGODB_DB ?? 'ntu_bike').collection('ybike_history')
    }
    return collection
  }

  async function snapshots(from, to) {
    const col = await mongoCollection()
    if (col) {
      return (await col.find({ t: { $gte: from, $lte: to } }, { projection: { _id: 0 } }).sort({ sno: 1, t: 1 }).toArray())
        .map((d) => ({ sno: d.sno, t: d.t, rent: d.rent, ret: d.ret }))
    }
    const { rows } = await db.query(`SELECT sno, to_char(update_time, 'YYYY-MM-DD HH24:MI:SS') AS t,
        available_rent_bikes AS rent, available_return_bikes AS ret
      FROM ybike_history WHERE update_time BETWEEN $1 AND $2 ORDER BY sno, update_time`, [from, to])
    return rows
  }

  async function stations() {
    const now = new Date(Date.now() + clockOffsetMs())
    const clock = taipeiClock(now)
    const minute = Math.min(21 * 60 + 59, Math.max(7 * 60, clock.minutes))
    const key = `${clock.date}:${minute}`
    if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.rows

    const { rows: base } = await db.query(`SELECT sno, sna, capacity, latitude::float8 AS latitude, longitude::float8 AS longitude
      FROM ybike_station ORDER BY sno`)
    const data = await snapshots(stamp(REPLAY_DATE, Math.max(7 * 60, minute - WINDOW_MINUTES)), stamp(REPLAY_DATE, minute))
    const bySno = new Map()
    for (const row of data) {
      if (!bySno.has(row.sno)) bySno.set(row.sno, [])
      bySno.get(row.sno).push(row)
    }
    const updateTime = new Date(`${clock.date}T${pad(Math.floor(minute / 60))}:${pad(minute % 60)}:00+08:00`).toISOString()
    const rows = base.map((station) => {
      const list = bySno.get(station.sno) ?? []
      const latest = list.at(-1)
      let moves = 0
      for (let i = 1; i < list.length; i++) moves += Math.abs(list[i].rent - list[i - 1].rent)
      const spanHours = Math.max(0.5, list.length > 1 ? (list.length - 1) / 60 : 0.5)
      return {
        sno: station.sno, sna: station.sna, capacity: station.capacity, latitude: station.latitude, longitude: station.longitude,
        availableRentBikes: latest?.rent ?? 0, availableReturnBikes: latest?.ret ?? station.capacity,
        updateTime, turnoverPerHour: Math.round((moves / spanHours) * 10) / 10,
      }
    })
    cache = { key, at: Date.now(), rows }
    return rows
  }

  return { stations, close: () => mongo?.close() }
}
