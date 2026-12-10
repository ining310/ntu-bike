import { ApiError } from './rentals.mjs'
import { hashPassword } from './security.mjs'

export async function listDepartments(db) {
  const { rows } = await db.query('SELECT dept_id AS "deptId", dept_name AS "deptName" FROM department ORDER BY dept_id')
  return rows
}

// 學士班學號：B＋入學年（10–15）＋系所代碼前 3 碼＋3 碼流水號
const studentId = /^B(1[0-5])([0-9A-Z]{3})\d{3}$/

export async function register(db, input) {
  const userId = String(input.userId ?? '').trim().toUpperCase()
  const userName = String(input.userName ?? '').trim()
  const deptId = String(input.deptId ?? '')
  const password = input.password
  const idMatch = studentId.exec(userId)
  if (!idMatch) throw new ApiError(400, 'INVALID', '請輸入正確的學號（例如 B12901001）')
  if (!userName || userName.length > 50) throw new ApiError(400, 'INVALID', '請輸入姓名')
  if (typeof password !== 'string' || password.length < 6 || password.length > 256) {
    throw new ApiError(400, 'INVALID', '密碼至少 6 個字元')
  }
  if (!(await db.query('SELECT 1 FROM department WHERE dept_id = $1', [deptId])).rowCount) {
    throw new ApiError(400, 'INVALID', '請選擇系所')
  }
  if (!deptId.startsWith(idMatch[2])) throw new ApiError(400, 'INVALID', '學號與所選系所不符')
  try {
    await db.query(`INSERT INTO app_user (user_id, user_name, password_hash, role, dept_id, status)
      VALUES ($1, $2, $3, 'User', $4, 'Active')`, [userId, userName, await hashPassword(password), deptId])
  } catch (error) {
    if (error.code === '23505') throw new ApiError(409, 'DUPLICATE', '此學號已註冊')
    throw error
  }
  return userId
}

export async function lookupUserName(db, userId) {
  const { rows } = await db.query(`SELECT user_name FROM app_user WHERE lower(user_id) = lower($1) AND role = 'User'`,
    [String(userId ?? '').trim()])
  return rows[0]?.user_name ?? null
}
