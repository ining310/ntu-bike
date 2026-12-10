// 載入產生器的 SQL 後執行：把佔位的密碼換成可用的值（可重複執行）
//   使用者：password_hash 改為 demo1234 的 scrypt 雜湊（每人鹽不同）
//   單車：lock_password_encrypted 填入隨機 4 碼的加密值
//   照片：產生器只填檔名，改為後端路徑（沒有照片內容時由後端回傳示意照片）
import '../env.mjs'
import { randomInt } from 'node:crypto'
import pg from 'pg'
import { encryptLockPassword, hashPassword } from '../security.mjs'

if (!process.env.NTUBIKE_DATABASE_URL) throw new Error('請設定 NTUBIKE_DATABASE_URL')
const client = new pg.Client({ connectionString: process.env.NTUBIKE_DATABASE_URL })
await client.connect()
try {
  const users = (await client.query(
    "SELECT user_id FROM app_user WHERE password_hash NOT LIKE 'scrypt:%'")).rows
  const hashes = await Promise.all(users.map(() => hashPassword('demo1234')))
  const bikes = (await client.query(
    "SELECT bike_id FROM bike WHERE lock_password_encrypted = ''")).rows
  const locks = bikes.map(() => encryptLockPassword(String(randomInt(10000)).padStart(4, '0')))

  await client.query('BEGIN')
  await client.query(
    `UPDATE app_user u SET password_hash = v.hash
     FROM unnest($1::text[], $2::text[]) AS v(id, hash)
     WHERE u.user_id = v.id AND u.password_hash NOT LIKE 'scrypt:%'`,
    [users.map((u) => u.user_id), hashes])
  await client.query(
    `UPDATE bike b SET lock_password_encrypted = v.lock
     FROM unnest($1::bigint[], $2::text[]) AS v(id, lock)
     WHERE b.bike_id = v.id AND b.lock_password_encrypted = ''`,
    [bikes.map((b) => b.bike_id), locks])
  let photos = 0
  for (const sql of [
    `UPDATE available_slot SET init_photo = '/api/slots/' || slot_id || '/photo' WHERE init_photo NOT LIKE '/api/%'`,
    `UPDATE rental SET return_photo = '/api/rentals/' || rental_id || '/photo'
      WHERE return_photo IS NOT NULL AND return_photo NOT LIKE '/api/%'`,
    `UPDATE report SET evidence_photo = '/api/reports/' || report_id || '/photo'
      WHERE evidence_photo IS NOT NULL AND evidence_photo NOT LIKE '/api/%'`,
  ]) photos += (await client.query(sql)).rowCount
  await client.query('COMMIT')
  console.log(`已設定 ${users.length} 位使用者（密碼 demo1234）、${bikes.length} 台單車的大鎖密碼與 ${photos} 筆照片路徑`)
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  throw error
} finally {
  await client.end()
}
