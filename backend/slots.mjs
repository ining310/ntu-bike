import { ApiError, camel, decodePhoto, deadlineFormat, notFound, parseOpenAt, slotTimes, validPosition } from './rentals.mjs'

export const inCampus = (lat, lng) => validPosition(lat, lng) && lat >= 25.0105 && lat <= 25.0245 && lng >= 121.5325 && lng <= 121.5475

// 尚未被借用的開放時段可修改；開始被借用後不可再改。
// openAt：未帶＝不變；null＝立即；字串＝指定時刻（時段已開始則不可改開始時間）
export async function updateSlot(db, slotId, userId, input) {
  const { landmarkId, returnDeadline, initLat, initLng, initPhoto, allowedRadius } = input
  const openAt = parseOpenAt(input.openAt)
  if (!Number.isSafeInteger(landmarkId) || landmarkId < 1) throw new ApiError(400, 'INVALID', '請選擇停放地標')
  if (typeof returnDeadline !== 'string' || !deadlineFormat.test(returnDeadline)) {
    throw new ApiError(400, 'INVALID', '歸還期限須為含時區的 ISO 8601 日期時間')
  }
  if (!Number.isInteger(allowedRadius) || allowedRadius < 10 || allowedRadius > 500) {
    throw new ApiError(400, 'INVALID', '容許還車半徑須介於 10 至 500 公尺')
  }
  if (!inCampus(initLat, initLng)) throw new ApiError(400, 'INVALID', '停放位置須在台大校園範圍內')
  const newPhoto = typeof initPhoto === 'string' && initPhoto.startsWith('data:') ? decodePhoto(initPhoto, '停放實景照片') : null
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [slot] } = await client.query(`SELECT s.status, s.open_at, s.open_at <= app_now() AS started, s.return_deadline <= app_now() AS expired
      FROM available_slot s JOIN bike b USING (bike_id) WHERE s.slot_id = $1 AND b.owner_id = $2 FOR UPDATE OF s`,
    [slotId, userId])
    if (!slot) throw notFound('找不到此開放時段')
    if (slot.status !== 'Open' || slot.expired) throw new ApiError(409, 'SLOT_LOCKED', '此開放時段已結束，無法修改')
    const used = await client.query('SELECT 1 FROM rental WHERE slot_id = $1 LIMIT 1', [slotId])
    if (used.rowCount) throw new ApiError(409, 'SLOT_LOCKED', '此時段已被借用，無法再修改')
    const landmark = await client.query("SELECT 1 FROM landmark WHERE landmark_id = $1 AND status = 'Active'", [landmarkId])
    if (!landmark.rowCount) throw new ApiError(400, 'INVALID', '請選擇可用的停放地標')
    const reschedule = input.openAt !== undefined && !slot.started
    let times = null
    if (reschedule) {
      times = await slotTimes(client, returnDeadline, openAt)
    } else {
      const { rows: [check] } = await client.query(`SELECT
          $1::timestamptz >= app_now() + INTERVAL '10 minutes' AS enough_time,
          ($1::timestamptz AT TIME ZONE 'Asia/Taipei')::date = ($2::timestamptz AT TIME ZONE 'Asia/Taipei')::date AS same_day,
          ($1::timestamptz AT TIME ZONE 'Asia/Taipei')::time <= TIME '22:00' AS before_close`, [returnDeadline, slot.open_at])
      if (!check.same_day) throw new ApiError(400, 'INVALID', '歸還期限須與開始時間同一天（台北時間）')
      if (!check.before_close) throw new ApiError(400, 'INVALID', '歸還期限最晚為 22:00')
      if (!check.enough_time) throw new ApiError(400, 'INVALID', '歸還期限須晚於現在至少 10 分鐘')
    }
    const { rows: [updated] } = await client.query(`UPDATE available_slot SET landmark_id = $2, return_deadline = $3,
        init_lat = $4, init_lng = $5, allowed_radius = $6, open_at = COALESCE($7::timestamptz, open_at)
        WHERE slot_id = $1 RETURNING to_jsonb(available_slot) AS slot`,
    [slotId, landmarkId, returnDeadline, initLat, initLng, allowedRadius, times?.open_at ?? null])
    if (newPhoto) {
      await client.query(`INSERT INTO slot_photo (slot_id, contents) VALUES ($1, $2)
        ON CONFLICT (slot_id) DO UPDATE SET contents = EXCLUDED.contents`, [slotId, newPhoto])
    }
    await client.query('COMMIT')
    return camel(updated.slot)
  } catch (error) {
    await client.query('ROLLBACK')
    if (error.code === '22007' || error.code === '22008') throw new ApiError(400, 'INVALID', '歸還期限不正確')
    throw error
  } finally {
    client.release()
  }
}

// 結束開放：無人借過則取消，有借用紀錄則關閉；借用中不可結束
export async function closeSlot(db, slotId, userId) {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [slot] } = await client.query(`SELECT s.status FROM available_slot s JOIN bike b USING (bike_id)
      WHERE s.slot_id = $1 AND b.owner_id = $2 FOR UPDATE OF s`, [slotId, userId])
    if (!slot) throw notFound('找不到此開放時段')
    const active = await client.query(`SELECT 1 FROM rental WHERE slot_id = $1 AND status IN ('Ongoing', 'Overdue')`, [slotId])
    if (active.rowCount) throw new ApiError(409, 'SLOT_IN_USE', '目前有借車者使用中，需待歸還後才能結束開放')
    if (slot.status !== 'Open') throw new ApiError(409, 'SLOT_CLOSED', '此開放時段已結束')
    const used = await client.query('SELECT 1 FROM rental WHERE slot_id = $1 LIMIT 1', [slotId])
    await client.query('UPDATE available_slot SET status = $2 WHERE slot_id = $1', [slotId, used.rowCount ? 'Closed' : 'Cancelled'])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
