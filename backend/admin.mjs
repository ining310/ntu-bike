import { ApiError, camel, notFound } from './rentals.mjs'
import { inCampus } from './slots.mjs'

export async function listUsers(db) {
  const { rows } = await db.query(`
    WITH owner_r AS (
      SELECT b.owner_id AS uid, avg(g.score) AS score, count(*) AS n
      FROM rating g JOIN rental r USING (rental_id) JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
      WHERE g.rater_role = 'Borrower' GROUP BY 1
    ), borrower_r AS (
      SELECT r.borrower_id AS uid, avg(g.score) AS score, count(*) AS n
      FROM rating g JOIN rental r USING (rental_id) WHERE g.rater_role = 'Owner' GROUP BY 1
    ), lend AS (
      SELECT b.owner_id AS uid, count(*) AS n,
             count(*) FILTER (WHERE r.status = 'Returned') AS done,
             sum(extract(epoch FROM (r.actual_return_at - r.start_at))) FILTER (WHERE r.status = 'Returned') / 3600 AS hours
      FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id) GROUP BY 1
    ), borrow AS (
      SELECT borrower_id AS uid, count(*) AS n FROM rental GROUP BY 1
    ), reported AS (
      SELECT target_id AS uid, count(*) AS n FROM report GROUP BY 1
    )
    SELECT u.user_id, u.user_name, u.dept_id, u.role, u.status, d.dept_name,
      jsonb_build_object(
        'avgOwnerScore', owner_r.score, 'ownerRatingCount', COALESCE(owner_r.n, 0),
        'avgBorrowerScore', borrower_r.score, 'borrowerRatingCount', COALESCE(borrower_r.n, 0),
        'contributionTimes', COALESCE(lend.done, 0), 'contributionHours', round(COALESCE(lend.hours, 0)::numeric, 1)
      ) AS stats,
      COALESCE(borrow.n, 0)::int AS borrow_count, COALESCE(lend.n, 0)::int AS lend_count, COALESCE(reported.n, 0)::int AS reported_count
    FROM app_user u JOIN department d USING (dept_id)
    LEFT JOIN owner_r ON owner_r.uid = u.user_id LEFT JOIN borrower_r ON borrower_r.uid = u.user_id
    LEFT JOIN lend ON lend.uid = u.user_id LEFT JOIN borrow ON borrow.uid = u.user_id LEFT JOIN reported ON reported.uid = u.user_id
    WHERE u.role = 'User' ORDER BY u.user_id`)
  return rows.map(camel)
}

export async function suspendUser(db, userId) {
  const { rowCount } = await db.query(`UPDATE app_user SET status = 'Deleted' WHERE user_id = $1 AND role = 'User'`, [userId])
  if (!rowCount) throw notFound('找不到此使用者')
  await db.query('DELETE FROM app_session WHERE user_id = $1', [userId])
}

export async function saveLandmark(db, input) {
  const name = String(input.landmarkName ?? '').trim()
  const { centerLat, centerLng, landmarkId } = input
  if (!name || name.length > 50) throw new ApiError(400, 'INVALID', '請輸入地標名稱')
  if (!inCampus(centerLat, centerLng)) throw new ApiError(400, 'INVALID', '地標須在台大校園範圍內')
  try {
    const { rows } = landmarkId
      ? await db.query(`UPDATE landmark SET landmark_name = $2, center_lat = $3, center_lng = $4 WHERE landmark_id = $1
          RETURNING to_jsonb(landmark) AS landmark`, [landmarkId, name, centerLat, centerLng])
      : await db.query(`INSERT INTO landmark (landmark_name, center_lat, center_lng, status) VALUES ($1, $2, $3, 'Active')
          RETURNING to_jsonb(landmark) AS landmark`, [name, centerLat, centerLng])
    if (!rows[0]) throw notFound('找不到此地標')
    return camel(rows[0].landmark)
  } catch (error) {
    if (error.code === '23505') throw new ApiError(409, 'DUPLICATE', '地標名稱已存在')
    throw error
  }
}

export async function setLandmarkStatus(db, landmarkId, status) {
  if (status !== 'Active' && status !== 'Deleted') throw new ApiError(400, 'INVALID', '地標狀態不正確')
  const { rowCount } = await db.query('UPDATE landmark SET status = $2 WHERE landmark_id = $1', [landmarkId, status])
  if (!rowCount) throw notFound('找不到此地標')
}

const scheduleSelect = `SELECT jsonb_build_object(
      'scheduleId', c.schedule_id, 'landmarkId', c.landmark_id, 'landmarkName', l.landmark_name,
      'scheduledDate', to_char(c.scheduled_date, 'YYYY-MM-DD'),
      'startTime', to_char(c.start_time, 'HH24:MI'), 'endTime', to_char(c.end_time, 'HH24:MI'), 'status', c.status
    ) AS schedule
  FROM clearance_schedule c JOIN landmark l USING (landmark_id)`

export async function listSchedules(db) {
  const { rows } = await db.query(`${scheduleSelect} ORDER BY c.scheduled_date DESC, c.start_time DESC`)
  return rows.map((row) => row.schedule)
}

export async function saveSchedule(db, input) {
  const { scheduleId, landmarkId, scheduledDate, startTime, endTime } = input
  if (!Number.isSafeInteger(landmarkId) || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate ?? '')
      || !/^\d{2}:\d{2}$/.test(startTime ?? '') || !/^\d{2}:\d{2}$/.test(endTime ?? '')) {
    throw new ApiError(400, 'INVALID', '請填寫完整資料')
  }
  if (startTime >= endTime) throw new ApiError(400, 'INVALID', '結束時間須晚於開始時間')
  try {
    const result = scheduleId
      ? await db.query(`UPDATE clearance_schedule SET landmark_id = $2, scheduled_date = $3, start_time = $4, end_time = $5
          WHERE schedule_id = $1`, [scheduleId, landmarkId, scheduledDate, startTime, endTime])
      : await db.query(`INSERT INTO clearance_schedule (landmark_id, scheduled_date, start_time, end_time, status)
          VALUES ($1, $2, $3, $4, 'Planned')`, [landmarkId, scheduledDate, startTime, endTime])
    if (!result.rowCount) throw notFound('找不到此排程')
  } catch (error) {
    if (error.code === '23503') throw new ApiError(400, 'INVALID', '請選擇地標')
    if (error.code === '22008' || error.code === '22007') throw new ApiError(400, 'INVALID', '日期格式不正確')
    throw error
  }
}

export async function setScheduleStatus(db, scheduleId, status) {
  if (!['Planned', 'Completed', 'Cancelled'].includes(status)) throw new ApiError(400, 'INVALID', '排程狀態不正確')
  const { rowCount } = await db.query('UPDATE clearance_schedule SET status = $2 WHERE schedule_id = $1', [scheduleId, status])
  if (!rowCount) throw notFound('找不到此排程')
}
