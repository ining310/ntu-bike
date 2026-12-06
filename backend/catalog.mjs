import { ApiError, camel } from './rentals.mjs'

export const landmarkColumns = `landmark_id::int AS "landmarkId", landmark_name AS "landmarkName",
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

// 榮譽榜：依車主貢獻時數（已歸還的租借）排名
export async function leaderboard(db, kind) {
  if (kind !== 'dept' && kind !== 'user') throw new ApiError(400, 'INVALID', '榜單類型不正確')
  const group = kind === 'user' ? 'u.user_id, u.user_name, d.dept_name' : 'd.dept_id, d.dept_name'
  const columns = kind === 'user' ? 'u.user_id AS id, u.user_name AS name, d.dept_name AS sub' : "d.dept_id AS id, d.dept_name AS name, '' AS sub"
  const { rows } = await db.query(`SELECT ${columns}, count(*)::int AS times,
      round(sum(extract(epoch FROM (r.actual_return_at - r.start_at))) / 3600, 1)::float8 AS hours
    FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
    JOIN app_user u ON u.user_id = b.owner_id JOIN department d USING (dept_id)
    WHERE r.status = 'Returned' AND u.role = 'User' ${kind === 'user' ? "AND u.status = 'Active'" : ''}
    GROUP BY ${group} ORDER BY hours DESC, times DESC, 1 LIMIT 100`)
  return rows
}
