export class ApiError extends Error {
  constructor(status, code, message, data) {
    super(message)
    this.status = status
    this.code = code
    this.data = data
  }
}

export const notFound = (message = '找不到此租借紀錄') => new ApiError(404, 'NOT_FOUND', message)

function camel(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value,
  ]))
}

function distanceMeters(lat1, lng1, lat2, lng2) {
  const radians = Math.PI / 180
  const a = Math.sin((lat2 - lat1) * radians / 2) ** 2
    + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin((lng2 - lng1) * radians / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, a)))
}

function validPosition(lat, lng) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180
}

export async function profile(db, userId) {
  const { rows } = await db.query('SELECT * FROM user_profile WHERE user_id = $1', [userId])
  return rows[0] ? camel(rows[0]) : null
}

const slotSelect = `
  SELECT
    to_jsonb(s) AS slot, to_jsonb(l) AS landmark, to_jsonb(o) AS owner,
    jsonb_build_object(
      'bikeId', b.bike_id, 'ownerId', b.owner_id, 'status', b.status,
      'lockPasswordUpdatedAt', b.lock_password_updated_at,
      'features', ARRAY(SELECT f.feature FROM bike_feature f WHERE f.bike_id = b.bike_id ORDER BY f.feature)
    ) AS bike,
    EXISTS (SELECT 1 FROM rental r WHERE r.slot_id = s.slot_id AND r.status IN ('Ongoing', 'Overdue')) AS in_use,
    s.return_deadline <= statement_timestamp() AS expired
  FROM available_slot s
  JOIN bike b USING (bike_id)
  JOIN landmark l USING (landmark_id)
  JOIN user_profile o ON o.user_id = b.owner_id`

function slotView(row, position) {
  const slot = camel(row.slot)
  if (row.expired && slot.status === 'Open') slot.status = row.in_use ? 'Unreturned' : 'Closed'
  return {
    slot, bike: row.bike, landmark: camel(row.landmark), owner: camel(row.owner),
    inUse: row.in_use,
    distanceM: position
      ? distanceMeters(position.lat, position.lng, slot.initLat, slot.initLng)
      : null,
  }
}

export function queryPosition(params) {
  const lat = params.get('lat')
  const lng = params.get('lng')
  if (lat === null && lng === null) return null
  if (!lat?.trim() || !lng?.trim() || !validPosition(Number(lat), Number(lng))) {
    throw new ApiError(400, 'INVALID', '定位格式不正確')
  }
  return { lat: Number(lat), lng: Number(lng) }
}

async function findSlot(db, slotId, position, publicOnly) {
  const { rows } = await db.query(`${slotSelect} WHERE s.slot_id = $1
    AND (NOT $2::boolean OR (o.status = 'Active' AND b.status = 'Available'))`, [slotId, publicOnly])
  if (!rows[0]) throw notFound('找不到此開放時段')
  return slotView(rows[0], position)
}

export function getSlot(db, slotId, position) {
  return findSlot(db, slotId, position, true)
}

export async function listSlots(db, userId, position) {
  const { rows } = await db.query(`${slotSelect}
    WHERE s.status = 'Open' AND s.open_at <= statement_timestamp()
      AND statement_timestamp() < s.return_deadline AND b.status = 'Available'
      AND o.status = 'Active' AND b.owner_id IS DISTINCT FROM $1
    ORDER BY s.slot_id`, [userId])
  return rows.map((row) => slotView(row, position))
    .filter((view) => !view.inUse)
    .sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0))
}

const rentalSelect = `
  SELECT to_jsonb(r) AS rental, b.owner_id
  FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)`

const rentalErrors = {
  UNAUTHENTICATED: [401, '請先登入'],
  NOT_FOUND: [404, '找不到此開放時段'],
  OWN_BIKE: [403, '無法借用自己的單車'],
  CREDIT_LOW: [403, '借車者信用評分低於門檻 3.5，暫停借車資格'],
  SLOT_CLOSED: [409, '此開放時段目前不可借用'],
  OUT_OF_HOURS: [409, '營運時間為 07:00 至 22:00'],
  BIKE_UNAVAILABLE: [409, '此單車目前無法借用'],
  SLOT_IN_USE: [409, '此單車已被其他同學借用，請稍後再試'],
  ALREADY_BORROWING: [409, '請先歸還目前借用中的單車'],
}

export async function borrow(db, slotId, userId) {
  try {
    const { rows } = await db.query('SELECT to_jsonb(r) AS rental FROM borrow_slot($1, $2) r', [slotId, userId])
    return camel(rows[0].rental)
  } catch (error) {
    const conflicts = {
      rental_one_active_per_slot: 'SLOT_IN_USE',
      rental_one_active_per_borrower: 'ALREADY_BORROWING',
    }
    const code = error.code === '23505' ? conflicts[error.constraint] : error.code === 'P0001' ? error.message : null
    if (!code || !Object.hasOwn(rentalErrors, code)) throw error
    const [status, message] = rentalErrors[code]
    throw new ApiError(status, code, message)
  }
}

export async function rentalRecord(db, rentalId, userId) {
  const { rows } = await db.query(`${rentalSelect}
    WHERE r.rental_id = $1 AND (r.borrower_id = $2 OR b.owner_id = $2)`, [rentalId, userId])
  if (!rows[0]) throw notFound()
  return { rental: camel(rows[0].rental), ownerId: rows[0].owner_id }
}

async function rentalView(db, rental) {
  const [slotData, borrower, ratings, previous] = await Promise.all([
    findSlot(db, rental.slotId, null, false),
    profile(db, rental.borrowerId),
    db.query('SELECT to_jsonb(g) AS rating FROM rating g WHERE g.rental_id = $1', [rental.rentalId]),
    db.query(`SELECT
        return_photo AS photo, return_lat::float8 AS lat, return_lng::float8 AS lng, actual_return_at AS at
      FROM rental
      WHERE slot_id = $1 AND status = 'Returned' AND rental_id <> $2 AND actual_return_at <= $3
      ORDER BY actual_return_at DESC, rental_id DESC LIMIT 1`, [rental.slotId, rental.rentalId, rental.startAt]),
  ])
  const { slot, bike, landmark, owner } = slotData
  if (rental.status === 'Ongoing' && slot.status === 'Unreturned') rental.status = 'Overdue'
  const entries = ratings.rows.map((row) => camel(row.rating))
  const before = previous.rows[0]
  return {
    rental, slot, bike, landmark, owner, borrower,
    ownerRating: entries.find((entry) => entry.raterRole === 'Owner') ?? null,
    borrowerRating: entries.find((entry) => entry.raterRole === 'Borrower') ?? null,
    lastReturn: before ? { ...before, byInitial: false } : {
      photo: slot.initPhoto, lat: slot.initLat, lng: slot.initLng, at: slot.openAt, byInitial: true,
    },
  }
}

export async function getRental(db, rentalId, userId) {
  return rentalView(db, (await rentalRecord(db, rentalId, userId)).rental)
}

export async function activeRental(db, userId) {
  if (!userId) return null
  const { rows } = await db.query(`${rentalSelect}
    WHERE r.borrower_id = $1 AND r.status IN ('Ongoing', 'Overdue')`, [userId])
  return rows[0] ? rentalView(db, camel(rows[0].rental)) : null
}

export async function rentalHistory(db, userId, role) {
  const owner = role === 'owner'
  const { rows } = await db.query(`${rentalSelect}
    WHERE ${owner ? 'b.owner_id' : 'r.borrower_id'} = $1 ORDER BY r.start_at DESC`, [userId])
  return Promise.all(rows.map((row) => rentalView(db, camel(row.rental))))
}

function decodePhoto(photo) {
  const match = typeof photo === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo)
  if (!match) throw new ApiError(400, 'PHOTO_REQUIRED', '請上傳 JPEG 還車照片')
  const bytes = Buffer.from(match[1], 'base64')
  if (bytes.length < 4 || bytes.length > 1024 * 1024 || bytes.readUInt16BE(0) !== 0xffd8
      || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
    throw new ApiError(400, 'INVALID', '還車照片格式不正確或超過 1 MB')
  }
  return bytes
}

export async function returnBike(db, rentalId, userId, { lat, lng, photo }) {
  if (!validPosition(lat, lng)) throw new ApiError(400, 'INVALID', '定位格式不正確')
  const contents = decodePhoto(photo)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [slot] } = await client.query(`SELECT s.slot_id, s.init_lat, s.init_lng, s.allowed_radius
      FROM rental r JOIN available_slot s USING (slot_id)
      WHERE r.rental_id = $1 AND r.borrower_id = $2 FOR UPDATE OF s`, [rentalId, userId])
    if (!slot) throw notFound()
    const { rows: [rental] } = await client.query('SELECT status FROM rental WHERE rental_id = $1', [rentalId])
    if (rental.status === 'Returned') throw new ApiError(409, 'ALREADY_RETURNED', '此單車已歸還')
    const distance = distanceMeters(lat, lng, Number(slot.init_lat), Number(slot.init_lng))
    if (distance > slot.allowed_radius) {
      throw new ApiError(422, 'OUT_OF_RANGE', `目前位置距停放點 ${Math.round(distance)} 公尺，請移動至指定範圍內`, { distance })
    }
    await client.query('INSERT INTO rental_photo (rental_id, contents) VALUES ($1, $2)', [rentalId, contents])
    const { rows } = await client.query(`UPDATE rental SET status = 'Returned', actual_return_at = clock_timestamp(),
      return_lat = $2, return_lng = $3, return_photo = $4 WHERE rental_id = $1 RETURNING to_jsonb(rental) AS rental`,
    [rentalId, lat, lng, `/api/rentals/${rentalId}/photo`])
    await client.query(`UPDATE available_slot SET status = 'Closed' WHERE slot_id = $1 AND
      (status = 'Unreturned' OR return_deadline <= (SELECT actual_return_at FROM rental WHERE rental_id = $2))`, [slot.slot_id, rentalId])
    await client.query('COMMIT')
    return camel(rows[0].rental)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function returnPhoto(db, rentalId, userId) {
  const { rows } = await db.query(`SELECT photo.contents
    FROM rental_photo photo JOIN rental r USING (rental_id)
    JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
    WHERE r.rental_id = $1 AND (b.owner_id = $2 OR r.borrower_id = $2 OR EXISTS (
      SELECT 1 FROM rental viewer
      WHERE viewer.slot_id = r.slot_id AND viewer.borrower_id = $2 AND viewer.start_at >= r.actual_return_at
    ))`, [rentalId, userId])
  if (!rows[0]) throw notFound('找不到此還車照片')
  return rows[0].contents
}

export async function rate(db, rentalId, userId, { score, comment }) {
  const { rental, ownerId } = await rentalRecord(db, rentalId, userId)
  if (rental.status !== 'Returned') throw new ApiError(409, 'NOT_RETURNED', '歸還後才能評價')
  if (!Number.isInteger(score) || score < 1 || score > 5 || typeof comment !== 'string' || comment.length > 255) {
    throw new ApiError(400, 'INVALID', '請選擇 1 至 5 顆星，並輸入不超過 255 字的評語')
  }
  const role = ownerId === userId ? 'Owner' : 'Borrower'
  const { rows } = await db.query(`INSERT INTO rating (rental_id, rater_role, score, comment, rated_at)
    VALUES ($1, $2, $3, $4, clock_timestamp()) ON CONFLICT DO NOTHING RETURNING to_jsonb(rating) AS rating`,
  [rentalId, role, score, comment.trim()])
  if (!rows[0]) throw new ApiError(409, 'DUPLICATE', '已評價過')
  return camel(rows[0].rating)
}

export async function reviews(db, userId, role) {
  const { rows } = await db.query(`SELECT to_jsonb(g) AS rating, author.user_name AS rater_name, d.dept_name AS rater_dept,
      COALESCE((SELECT string_agg(f.feature, '' ORDER BY f.feature) FROM (
        SELECT feature FROM bike_feature WHERE bike_id = b.bike_id ORDER BY feature LIMIT 2
      ) f), '單車 #' || b.bike_id) AS bike_title
    FROM rating g JOIN rental r USING (rental_id) JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
    JOIN app_user author ON author.user_id = CASE WHEN g.rater_role = 'Owner' THEN b.owner_id ELSE r.borrower_id END
    JOIN department d USING (dept_id)
    WHERE ($2 = 'Owner' AND b.owner_id = $1 AND g.rater_role = 'Borrower')
       OR ($2 = 'Borrower' AND r.borrower_id = $1 AND g.rater_role = 'Owner')
    ORDER BY g.rated_at DESC`, [userId, role])
  return rows.map((row) => ({ ...camel(row), rating: camel(row.rating) }))
}
