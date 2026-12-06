import { camel } from './rentals.mjs'

const landmarkColumns = `landmark_id::int AS "landmarkId", landmark_name AS "landmarkName",
  center_lat::float8 AS "centerLat", center_lng::float8 AS "centerLng", status`

export async function listLandmarks(db, includeDeleted) {
  const { rows } = await db.query(`SELECT ${landmarkColumns} FROM landmark
    WHERE $1::boolean OR status = 'Active' ORDER BY landmark_id`, [includeDeleted])
  return rows
}

const alertSelect = `SELECT jsonb_build_object(
      'scheduleId', c.schedule_id, 'landmarkId', c.landmark_id,
      'scheduledDate', to_char(c.scheduled_date, 'YYYY-MM-DD'),
      'startTime', to_char(c.start_time, 'HH24:MI'), 'endTime', to_char(c.end_time, 'HH24:MI'), 'status', c.status
    ) AS schedule, l.landmark_name
  FROM clearance_schedule c JOIN landmark l USING (landmark_id)`

// 尚未結束、且 3 天內開始的預定淨空
const soon = `c.status = 'Planned'
    AND (c.scheduled_date + c.end_time) > (app_now() AT TIME ZONE 'Asia/Taipei')
    AND (c.scheduled_date + c.start_time) < (app_now() AT TIME ZONE 'Asia/Taipei') + INTERVAL '3 days'`

export async function clearanceAlerts(db, landmarkId) {
  const { rows } = await db.query(`${alertSelect} WHERE c.landmark_id = $1 AND ${soon}
    ORDER BY c.scheduled_date, c.start_time`, [landmarkId])
  return rows.map(camel)
}

export async function myClearanceAlerts(db, userId) {
  const { rows } = await db.query(`${alertSelect} WHERE ${soon} AND c.landmark_id IN (
      SELECT s.landmark_id FROM available_slot s JOIN bike b USING (bike_id)
      WHERE b.owner_id = $1 AND s.status IN ('Open', 'Unreturned')
    ) ORDER BY c.scheduled_date, c.start_time`, [userId])
  return rows.map(camel)
}
