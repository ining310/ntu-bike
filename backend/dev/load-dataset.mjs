// 把 data/generated/*.csv（data/data_generate.py 的輸出）轉成後端 schema 並載入。
// 可重複執行：會先清空所有資料表。
//
//   NTUBIKE_DATABASE_URL=postgresql://... NTUBIKE_LOCK_KEY=<64 hex> \
//   [NTUBIKE_MONGODB_URL=mongodb://127.0.0.1:27017] node backend/dev/load-dataset.mjs
//
// 轉換重點：USER → app_user（以 scrypt 雜湊展示密碼）、大鎖密碼 → 雜湊＋AES-GCM 加密、
// 相對日期的淨空排程平移到載入當天、依載入當下時間建立「進行中」的時段與租借（營運時間內才會建立）。
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { MongoClient } from 'mongodb'
import { encryptLockPassword, hashPassword } from '../security.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const dataDir = join(here, '..', '..', 'data')
const csvDir = join(dataDir, 'generated')
const demoPassword = process.env.NTUBIKE_DEMO_PASSWORD ?? 'demo1234'

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const input = text.replace(/^﻿/, '')
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { field += '"'; i++ } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  const [header, ...body] = rows
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] === '' ? null : r[i]])))
}

const table = (name) => parseCsv(readFileSync(join(csvDir, `${name}.csv`), 'utf8'))
const taipei = (value) => (value === null ? null : `${value}+08`)

async function bulk(client, name, columns, rows, size = 2000) {
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size)
    const cols = columns.map(([column]) => column).join(', ')
    const arrays = columns.map(([column, type]) => `$${columns.findIndex(([c]) => c === column) + 1}::${type}[]`)
    await client.query(`INSERT INTO ${name} (${cols}) SELECT * FROM unnest(${arrays.join(', ')})`,
      columns.map((_, index) => chunk.map((r) => r[index])))
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const index = next++
      out[index] = await fn(items[index])
    }
  }))
  return out
}

// 可重現的亂數（mulberry32）
function rng(seed) {
  let a = seed
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

async function main() {
  if (!process.env.NTUBIKE_DATABASE_URL) throw new Error('請設定 NTUBIKE_DATABASE_URL')
  const db = new pg.Pool({ connectionString: process.env.NTUBIKE_DATABASE_URL, max: 4 })
  const client = await db.connect()
  const random = rng(20261204)
  const pick = (list) => list[Math.floor(random() * list.length)]
  const count = {}
  try {
    console.log('雜湊展示密碼與大鎖密碼 ...')
    const sharedHash = await hashPassword(demoPassword)
    const bikes = table('BIKE')
    const lockHashes = await pool(bikes, 8, (b) => hashPassword(b.Lock_Password_Hash))

    await client.query('BEGIN')
    await client.query(`TRUNCATE app_session, rating, rental_photo, rental, slot_photo, report, available_slot,
      bike_feature, bike, clearance_schedule, landmark, app_user, department, ybike_history, ybike_station RESTART IDENTITY CASCADE`)

    const { rows: [{ today, minutes }] } = await client.query(`SELECT
      to_char(app_now() AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD') AS today,
      (extract(hour FROM app_now() AT TIME ZONE 'Asia/Taipei') * 60 + extract(minute FROM app_now() AT TIME ZONE 'Asia/Taipei'))::int AS minutes`)

    const departments = table('DEPARTMENT')
    await bulk(client, 'department', [['dept_id', 'text'], ['dept_name', 'text']], departments.map((d) => [d.Dept_id, d.Dept_Name]))
    count.department = departments.length

    const users = table('USER')
    await bulk(client, 'app_user', [['user_id', 'text'], ['user_name', 'text'], ['password_hash', 'text'], ['role', 'text'], ['dept_id', 'text'], ['status', 'text']],
      users.map((u) => [u.User_id, u.User_Name, sharedHash, u.Role, u.Dept_id, u.Status]))
    count.app_user = users.length

    await bulk(client, 'bike', [['bike_id', 'bigint'], ['owner_id', 'text'], ['lock_password_hash', 'text'], ['lock_password_encrypted', 'text'], ['lock_password_updated_at', 'timestamptz'], ['status', 'text']],
      bikes.map((b, i) => [b.Bike_id, b.Owner_id, lockHashes[i], encryptLockPassword(b.Lock_Password_Hash), taipei(b.Lock_Password_Updated_At), b.Status]))
    count.bike = bikes.length

    const features = table('BIKE_FEATURE')
    await bulk(client, 'bike_feature', [['bike_id', 'bigint'], ['feature', 'text']], features.map((f) => [f.Bike_id, f.Feature]))
    count.bike_feature = features.length

    const landmarks = table('LANDMARK')
    await bulk(client, 'landmark', [['landmark_id', 'bigint'], ['landmark_name', 'text'], ['center_lat', 'numeric'], ['center_lng', 'numeric'], ['status', 'text']],
      landmarks.map((l) => [l.Landmark_id, l.Landmark_Name, l.Center_Lat, l.Center_Lng, l.Status]))
    count.landmark = landmarks.length

    const schedules = table('CLEARANCE_SCHEDULE')
    await bulk(client, 'clearance_schedule', [['schedule_id', 'bigint'], ['landmark_id', 'bigint'], ['scheduled_date', 'date'], ['start_time', 'time'], ['end_time', 'time'], ['status', 'text']],
      schedules.map((s) => [s.Schedule_id, s.Landmark_id, new Date(Date.parse(`${today}T00:00:00Z`) + Number(s.Scheduled_Date) * 86400000).toISOString().slice(0, 10), s.Start_Time, s.End_Time, s.Status]))
    count.clearance_schedule = schedules.length

    const slots = table('AVAILABLE_SLOT')
    await bulk(client, 'available_slot', [['slot_id', 'bigint'], ['bike_id', 'bigint'], ['landmark_id', 'bigint'], ['open_at', 'timestamptz'], ['return_deadline', 'timestamptz'],
      ['init_lat', 'numeric'], ['init_lng', 'numeric'], ['init_photo', 'text'], ['allowed_radius', 'int'], ['status', 'text']],
    slots.map((s) => [s.Slot_id, s.Bike_id, s.Landmark_id, taipei(s.Open_At), taipei(s.Return_Deadline), s.Init_Lat, s.Init_Lng, `/api/slots/${s.Slot_id}/photo`, s.Allowed_Radius, s.Status]))
    count.available_slot = slots.length

    const rentals = table('RENTAL')
    await bulk(client, 'rental', [['rental_id', 'bigint'], ['borrower_id', 'text'], ['slot_id', 'bigint'], ['start_at', 'timestamptz'], ['actual_return_at', 'timestamptz'],
      ['return_lat', 'numeric'], ['return_lng', 'numeric'], ['return_photo', 'text'], ['status', 'text']],
    rentals.map((r) => [r.Rental_id, r.Borrower_id, r.Slot_id, taipei(r.Start_At), taipei(r.Actual_Return_At), r.Return_Lat, r.Return_Lng,
      r.Status === 'Returned' ? `/api/rentals/${r.Rental_id}/photo` : null, r.Status]))
    count.rental = rentals.length

    const ratings = table('RATING')
    await bulk(client, 'rating', [['rental_id', 'bigint'], ['rater_role', 'text'], ['score', 'int'], ['comment', 'text'], ['rated_at', 'timestamptz']],
      ratings.map((g) => [g.Rental_id, g.Rater_Role, g.Score, g.Comment, taipei(g.Rated_At)]))
    count.rating = ratings.length

    const reports = table('REPORT')
    await bulk(client, 'report', [['report_id', 'bigint'], ['reporter_id', 'text'], ['target_id', 'text'], ['rental_id', 'bigint'], ['report_type', 'text'],
      ['status', 'text'], ['created_at', 'timestamptz'], ['resolved_at', 'timestamptz']],
    reports.map((r) => [r.Report_id, r.Reporter_id, r.Target_id, r.Rental_id, r.Report_Type, r.Status, taipei(r.Created_At), taipei(r.Resolved_At)]))
    count.report = reports.length

    const stations = table('YBIKE_STATION')
    await bulk(client, 'ybike_station', [['sno', 'text'], ['sna', 'text'], ['capacity', 'int'], ['latitude', 'numeric'], ['longitude', 'numeric']],
      stations.map((s) => [s.Sno, s.Sna, s.Capacity, s.Latitude, s.Longitude]))
    count.ybike_station = stations.length

    for (const [name, key] of [['bike', 'bike_id'], ['landmark', 'landmark_id'], ['available_slot', 'slot_id'], ['rental', 'rental_id'],
      ['report', 'report_id'], ['clearance_schedule', 'schedule_id']]) {
      await client.query(`SELECT setval(pg_get_serial_sequence('${name}', '${key}'), (SELECT max(${key}) FROM ${name}))`)
    }

    const live = await seedLive(client, { today, minutes, random, pick, landmarks, bikes })
    await client.query('COMMIT')
    Object.assign(count, live)

    // YouBike 歷史快照
    const history = table('YBIKE_HISTORY')
    if (process.env.NTUBIKE_MONGODB_URL) {
      const mongo = new MongoClient(process.env.NTUBIKE_MONGODB_URL)
      await mongo.connect()
      const col = mongo.db(process.env.NTUBIKE_MONGODB_DB ?? 'ntu_bike').collection('ybike_history')
      await col.deleteMany({})
      for (let i = 0; i < history.length; i += 20000) {
        await col.insertMany(history.slice(i, i + 20000).map((h) => ({
          sno: h.Sno, t: h.Update_Time, rent: Number(h.Available_Rent_Bikes), ret: Number(h.Available_Return_Bikes),
        })), { ordered: false })
      }
      await col.createIndex({ t: 1, sno: 1 })
      await mongo.close()
      count['ybike_history (MongoDB)'] = history.length
    } else {
      await bulk(db, 'ybike_history', [['sno', 'text'], ['update_time', 'timestamp'], ['available_rent_bikes', 'int'], ['available_return_bikes', 'int']],
        history.map((h) => [h.Sno, h.Update_Time, h.Available_Rent_Bikes, h.Available_Return_Bikes]), 5000)
      count['ybike_history (PostgreSQL)'] = history.length
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
    await db.end()
  }
  console.table(count)
  console.log(`展示帳號密碼：${demoPassword}（B12901001、B11501007、admin01 等）`)
}

/** 依載入當下（應用程式時鐘）建立進行中的開放時段、借用中與逾期未還的租借。 */
async function seedLive(client, { today, minutes, random, pick, landmarks, bikes }) {
  if (minutes < 7 * 60 + 5 || minutes > 21 * 60 + 15) {
    console.log('目前不在營運時間內（07:00–22:00），略過進行中資料；營運時間內重新執行載入器即可建立。')
    return { 'live open slots': 0, 'live ongoing rentals': 0, 'live overdue rentals': 0 }
  }
  const placeholder = readFileSync(join(here, 'placeholder.jpg'))
  const stamp = (m) => `${today} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00+08`
  const { rows: candidates } = await client.query(`SELECT b.bike_id FROM bike b JOIN app_user u ON u.user_id = b.owner_id
    WHERE b.status = 'Available' AND u.status = 'Active' AND u.role = 'User' AND b.bike_id > 0
      AND NOT EXISTS (SELECT 1 FROM available_slot s WHERE s.bike_id = b.bike_id AND s.status IN ('Open', 'Unreturned'))
    ORDER BY b.bike_id`)
  const demoOpen = candidates.filter((b) => Number(b.bike_id) <= 10 && Number(b.bike_id) % 2 === 1).map((b) => Number(b.bike_id))
  const others = candidates.map((b) => Number(b.bike_id)).filter((id) => id > 10)
  for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]] }
  const chosen = [...demoOpen, ...others.slice(0, 70)]

  const { rows: borrowers } = await client.query(`SELECT u.user_id FROM app_user u
    WHERE u.role = 'User' AND u.status = 'Active'
      AND u.user_id NOT IN ('B12901001', 'B12902002', 'B11901003', 'B11501007', 'B12102008', 'B11902009')
      AND COALESCE((SELECT avg(g.score) FROM rating g JOIN rental r USING (rental_id)
                    WHERE r.borrower_id = u.user_id AND g.rater_role = 'Owner'), 5) >= 3.5
    ORDER BY u.user_id`)
  const free = borrowers.map((b) => b.user_id)

  let open = 0
  let ongoing = 0
  let overdue = 0
  for (const [index, bikeId] of chosen.entries()) {
    const landmark = pick(landmarks)
    const lat = Number(landmark.Center_Lat) + (random() - 0.5) * 0.0006
    const lng = Number(landmark.Center_Lng) + (random() - 0.5) * 0.0006
    const radius = pick([30, 50, 50, 80, 100, 150])
    const lateCase = index >= chosen.length - 3 && minutes >= 8 * 60 + 30
    const deadlineMinutes = lateCase ? minutes - 20 : Math.min(22 * 60, Math.ceil((minutes + 45 + Math.floor(random() * 240)) / 15) * 15)
    if (!lateCase && deadlineMinutes <= minutes + 10) continue
    const { rows: [slot] } = await client.query(`INSERT INTO available_slot (bike_id, landmark_id, open_at, return_deadline, init_lat, init_lng,
        init_photo, allowed_radius, status) VALUES ($1, $2, $3, $4, $5, $6, '', $7, $8) RETURNING slot_id`,
    [bikeId, landmark.Landmark_id, stamp(7 * 60), stamp(deadlineMinutes), lat.toFixed(6), lng.toFixed(6), radius, lateCase ? 'Unreturned' : 'Open'])
    await client.query('UPDATE available_slot SET init_photo = $2 WHERE slot_id = $1', [slot.slot_id, `/api/slots/${slot.slot_id}/photo`])
    await client.query('INSERT INTO slot_photo (slot_id, contents) VALUES ($1, $2)', [slot.slot_id, placeholder])
    open++
    const wantsRental = lateCase || (index >= 10 && index < 28)
    if (wantsRental && free.length) {
      const borrower = free.splice(Math.floor(random() * free.length), 1)[0]
      const start = lateCase ? 7 * 60 + 30 + Math.floor(random() * 30) : Math.max(7 * 60 + 1, minutes - 5 - Math.floor(random() * 35))
      await client.query(`INSERT INTO rental (borrower_id, slot_id, start_at, status) VALUES ($1, $2, $3, $4)`,
        [borrower, slot.slot_id, stamp(start), lateCase ? 'Overdue' : 'Ongoing'])
      if (lateCase) overdue++
      else ongoing++
    }
  }
  return { 'live open slots': open, 'live ongoing rentals': ongoing, 'live overdue rentals': overdue }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
