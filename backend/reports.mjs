import { ApiError, camel, decodePhoto, notFound, placeholderPhoto } from './rentals.mjs'

const types = ['Abandoned', 'Vandalism', 'Password_Leak', 'Other']

const reportSelect = `SELECT jsonb_build_object(
      'reportId', r.report_id, 'reporterId', r.reporter_id, 'targetId', r.target_id, 'rentalId', r.rental_id,
      'reportType', r.report_type, 'evidencePhoto', r.evidence_photo, 'status', r.status,
      'createdAt', r.created_at, 'resolvedAt', r.resolved_at,
      'reporterName', reporter.user_name, 'targetName', target.user_name
    ) AS report
  FROM report r JOIN app_user reporter ON reporter.user_id = r.reporter_id
  JOIN app_user target ON target.user_id = r.target_id`

export async function createReport(db, userId, input) {
  const targetId = String(input.targetId ?? '').trim()
  if (!types.includes(input.reportType)) throw new ApiError(400, 'INVALID', '請選擇檢舉類型')
  const { rows: [target] } = await db.query(`SELECT user_id FROM app_user WHERE lower(user_id) = lower($1) AND role = 'User'`, [targetId])
  if (!target) throw new ApiError(400, 'INVALID', '查無此被檢舉者學號')
  if (target.user_id === userId) throw new ApiError(400, 'INVALID', '無法檢舉自己')
  let rentalId = null
  if (input.rentalId !== null && input.rentalId !== undefined) {
    if (!Number.isSafeInteger(input.rentalId) || input.rentalId < 1) throw new ApiError(400, 'INVALID', '租借編號不正確')
    const rental = await db.query(`SELECT 1 FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
      WHERE r.rental_id = $1 AND (r.borrower_id = $2 OR b.owner_id = $2)`, [input.rentalId, userId])
    if (!rental.rowCount) throw new ApiError(400, 'INVALID', '僅能針對自己參與的租借檢舉')
    rentalId = input.rentalId
  }
  const photo = input.evidencePhoto ? decodePhoto(input.evidencePhoto, '證據照片') : null
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [{ report_id: reportId }] } = await client.query(`INSERT INTO report (reporter_id, target_id, rental_id,
        report_type, status, created_at) VALUES ($1, $2, $3, $4, 'Pending', app_now()) RETURNING report_id`,
    [userId, target.user_id, rentalId, input.reportType])
    if (photo) {
      await client.query('UPDATE report SET evidence_photo = $2 WHERE report_id = $1', [reportId, `/api/reports/${reportId}/photo`])
      await client.query('INSERT INTO report_photo (report_id, contents) VALUES ($1, $2)', [reportId, photo])
    }
    const { rows } = await client.query(`${reportSelect} WHERE r.report_id = $1`, [reportId])
    await client.query('COMMIT')
    return camel(rows[0].report)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function listMyReports(db, userId) {
  const { rows } = await db.query(`${reportSelect} WHERE r.reporter_id = $1 ORDER BY r.created_at DESC`, [userId])
  return rows.map((row) => camel(row.report))
}

export async function adminListReports(db) {
  const { rows } = await db.query(`${reportSelect} ORDER BY (r.status = 'Pending') DESC, r.created_at DESC LIMIT 500`)
  return rows.map((row) => camel(row.report))
}

export async function reportPhoto(db, reportId, userId, isAdmin) {
  const { rows } = await db.query(`SELECT p.contents FROM report r LEFT JOIN report_photo p USING (report_id)
    WHERE r.report_id = $1 AND r.evidence_photo IS NOT NULL AND ($3::boolean OR r.reporter_id = $2)`, [reportId, userId, isAdmin])
  if (!rows[0]) throw notFound('找不到此證據照片')
  return rows[0].contents ?? placeholderPhoto
}

// 成立：被檢舉者停權並登出；駁回：僅結案
export async function resolveReport(db, reportId, result) {
  if (result !== 'Upheld' && result !== 'Rejected') throw new ApiError(400, 'INVALID', '處理結果不正確')
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [report] } = await client.query('SELECT status, target_id FROM report WHERE report_id = $1 FOR UPDATE', [reportId])
    if (!report) throw notFound('找不到此檢舉')
    if (report.status !== 'Pending') throw new ApiError(409, 'RESOLVED', '此檢舉已處理')
    await client.query('UPDATE report SET status = $2, resolved_at = app_now() WHERE report_id = $1', [reportId, result])
    if (result === 'Upheld') {
      await client.query(`UPDATE app_user SET status = 'Deleted' WHERE user_id = $1 AND role = 'User'`, [report.target_id])
      await client.query('DELETE FROM app_session WHERE user_id = $1', [report.target_id])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
