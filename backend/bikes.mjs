import { ApiError, camel, notFound, rentalView } from './rentals.mjs'
import { decryptLockPassword, encryptLockPassword } from './security.mjs'

const statuses = ['Available', 'Maintenance', 'Removed']
const bikeSelect = `SELECT b.bike_id, b.owner_id, b.status, b.lock_password_updated_at, b.lock_password_encrypted,
    ARRAY(SELECT f.feature FROM bike_feature f WHERE f.bike_id = b.bike_id ORDER BY f.feature) AS features
  FROM bike b`

function bikeObject(row) {
  return {
    bikeId: Number(row.bike_id), ownerId: row.owner_id, status: row.status, features: row.features,
    lockPasswordUpdatedAt: row.lock_password_updated_at,
    lockPassword: row.lock_password_encrypted ? decryptLockPassword(row.lock_password_encrypted) : '',
  }
}

async function bikeView(db, bike) {
  const { rows: [slot] } = await db.query(`SELECT to_jsonb(s) AS slot, to_jsonb(l) AS landmark FROM available_slot s
    JOIN landmark l USING (landmark_id) WHERE s.bike_id = $1 AND s.status IN ('Open', 'Unreturned')`, [bike.bikeId])
  let activeRental = null
  if (slot) {
    const { rows: [rental] } = await db.query(`SELECT to_jsonb(r) AS rental FROM rental r
      WHERE r.slot_id = $1 AND r.status IN ('Ongoing', 'Overdue')`, [slot.slot.slot_id])
    activeRental = rental ? camel(rental.rental) : null
  }
  // 這台單車累計被借次數，以及借車者（Borrower）給的平均評分
  const { rows: [stats] } = await db.query(`SELECT count(DISTINCT r.rental_id)::int AS borrow_count, round(avg(g.score), 1)::float8 AS avg_score
    FROM available_slot s JOIN rental r USING (slot_id)
    LEFT JOIN rating g ON g.rental_id = r.rental_id AND g.rater_role = 'Borrower'
    WHERE s.bike_id = $1`, [bike.bikeId])
  return {
    bike, activeSlot: slot ? camel(slot.slot) : null, activeLandmark: slot ? camel(slot.landmark) : null, activeRental,
    borrowCount: stats.borrow_count, avgScore: stats.avg_score,
  }
}

async function ownBike(db, bikeId, userId) {
  const { rows } = await db.query(`${bikeSelect} WHERE b.bike_id = $1 AND b.owner_id = $2`, [bikeId, userId])
  if (!rows[0]) throw notFound('找不到此單車')
  return bikeObject(rows[0])
}

export async function listMyBikes(db, userId) {
  const { rows } = await db.query(`${bikeSelect} WHERE b.owner_id = $1 AND b.status <> 'Removed' ORDER BY b.bike_id`, [userId])
  return Promise.all(rows.map((row) => bikeView(db, bikeObject(row))))
}

export async function getBikeDetail(db, bikeId, userId) {
  const bike = await ownBike(db, bikeId, userId)
  const view = await bikeView(db, bike)
  const { rows } = await db.query(`SELECT to_jsonb(r) AS rental FROM rental r JOIN available_slot s USING (slot_id)
    WHERE s.bike_id = $1 ORDER BY r.start_at DESC LIMIT 20`, [bikeId])
  const history = await Promise.all(rows.map((row) => rentalView(db, camel(row.rental))))
  let slotHasRentals = false
  if (view.activeSlot) {
    const { rowCount } = await db.query('SELECT 1 FROM rental WHERE slot_id = $1 LIMIT 1', [view.activeSlot.slotId])
    slotHasRentals = rowCount > 0
  }
  return { view, history, slotHasRentals }
}

function checkLockPassword(value) {
  if (typeof value !== 'string' || !/^\d{4,6}$/.test(value)) throw new ApiError(400, 'INVALID', '大鎖密碼請輸入 4 至 6 位數字')
}

function checkFeatures(value) {
  if (!Array.isArray(value) || value.length === 0) throw new ApiError(400, 'INVALID', '請至少選擇一項車輛特徵')
  const list = [...new Set(value.map((x) => (typeof x === 'string' ? x.trim() : '')))]
  if (list.length > 10 || list.some((x) => !x || x.length > 50)) throw new ApiError(400, 'INVALID', '車輛特徵格式不正確')
  return list
}

export async function createBike(db, userId, input) {
  const features = checkFeatures(input.features)
  checkLockPassword(input.lockPassword)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [row] } = await client.query(`INSERT INTO bike (owner_id, lock_password_encrypted,
        lock_password_updated_at, status) VALUES ($1, $2, app_now(), 'Available') RETURNING bike_id`,
    [userId, encryptLockPassword(input.lockPassword)])
    await client.query('INSERT INTO bike_feature (bike_id, feature) SELECT $1, unnest($2::text[])', [row.bike_id, features])
    await client.query('COMMIT')
    return ownBike(db, Number(row.bike_id), userId)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function updateBike(db, bikeId, userId, patch) {
  if (patch.lockPassword !== undefined) checkLockPassword(patch.lockPassword)
  const features = patch.features === undefined ? null : checkFeatures(patch.features)
  if (patch.status !== undefined && !statuses.includes(patch.status)) throw new ApiError(400, 'INVALID', '單車狀態不正確')
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [bike] } = await client.query(
      'SELECT status FROM bike WHERE bike_id = $1 AND owner_id = $2 FOR NO KEY UPDATE', [bikeId, userId])
    if (!bike) throw notFound('找不到此單車')
    if (patch.lockPassword !== undefined) {
      await client.query(`UPDATE bike SET lock_password_encrypted = $2,
        lock_password_updated_at = app_now() WHERE bike_id = $1`, [bikeId, encryptLockPassword(patch.lockPassword)])
    }
    if (features) {
      await client.query('DELETE FROM bike_feature WHERE bike_id = $1', [bikeId])
      await client.query('INSERT INTO bike_feature (bike_id, feature) SELECT $1, unnest($2::text[])', [bikeId, features])
    }
    if (patch.status !== undefined && patch.status !== bike.status) {
      const active = await client.query(`SELECT 1 FROM available_slot WHERE bike_id = $1 AND status IN ('Open', 'Unreturned')`, [bikeId])
      if (active.rowCount) throw new ApiError(409, 'SLOT_ACTIVE', '請先結束目前的開放時段')
      await client.query('UPDATE bike SET status = $2 WHERE bike_id = $1', [bikeId, patch.status])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
  return ownBike(db, bikeId, userId)
}

export async function getSlotForEdit(db, slotId, userId) {
  const { rows: [row] } = await db.query(`SELECT to_jsonb(s) AS slot, s.bike_id FROM available_slot s
    JOIN bike b USING (bike_id) WHERE s.slot_id = $1 AND b.owner_id = $2`, [slotId, userId])
  if (!row) throw notFound('找不到此開放時段')
  const bike = await ownBike(db, Number(row.bike_id), userId)
  const { rowCount } = await db.query('SELECT 1 FROM rental WHERE slot_id = $1 LIMIT 1', [slotId])
  return { slot: camel(row.slot), bike, hasRentals: rowCount > 0 }
}

