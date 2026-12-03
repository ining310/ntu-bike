import pg from 'pg'
import { encryptLockPassword, hashPassword } from '../security.mjs'

const pool = new pg.Pool({ connectionString: process.env.NTUBIKE_DATABASE_URL })
const client = await pool.connect()
try {
  const accountIds = ['demo-owner', 'demo-borrower-a', 'demo-borrower-b']
  const hashes = await Promise.all(accountIds.map(() => hashPassword('demo1234')))
  const lock = encryptLockPassword('4826')
  await client.query('BEGIN')
  for (const [index, accountId] of accountIds.entries()) {
    const updated = await client.query(
      "UPDATE app_user SET password_hash = $1 WHERE user_id = $2 AND dept_id = 'DEMO'",
      [hashes[index], accountId],
    )
    if (updated.rowCount !== 1) throw new Error('Run backend/dev/seed_borrow.sql first')
  }
  const fixture = await client.query(
    "UPDATE bike SET lock_password_encrypted = $1 WHERE owner_id = 'demo-owner' AND lock_password_hash = 'demo-placeholder' RETURNING bike_id",
    [lock],
  )
  if (!fixture.rows.length) throw new Error('Run backend/dev/seed_borrow.sql first')
  for (const { bike_id } of fixture.rows) {
    await client.query(
      "INSERT INTO bike_feature (bike_id, feature) VALUES ($1, '黑色'), ($1, '前置物籃') ON CONFLICT DO NOTHING",
      [bike_id],
    )
  }
  await client.query('COMMIT')
  console.log('示範帳號已設定。密碼 demo1234。')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}
