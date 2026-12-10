import { randomBytes } from 'node:crypto'
import { decryptLockPassword, tokenHash, verifyPassword } from './security.mjs'
import { listDepartments, lookupUserName, register } from './accounts.mjs'
import { createBike, getBikeDetail, getSlotForEdit, listMyBikes, updateBike } from './bikes.mjs'
import * as admin from './admin.mjs'
import { clearanceAlerts, leaderboard, listLandmarks, myClearanceAlerts } from './catalog.mjs'
import { parkingDemand, parkingScore } from './parking.mjs'
import { stations } from './ybike.mjs'
import { adminListReports, createReport, listMyReports, reportPhoto, resolveReport } from './reports.mjs'
import { closeSlot, updateSlot } from './slots.mjs'
import { analyzeSearches, logSearch } from './searchlogs.mjs'
import {
  ApiError, activeRental, borrow, createSlot, getRental, getSlot, getSlotPhoto, listSlots, notFound, profile, queryPosition,
  rate, rentalHistory, returnBike, returnPhoto, reviews,
} from './rentals.mjs'

const sessionSeconds = 8 * 60 * 60
const cookieName = 'ntubike_session'

// 查詢參數轉數字；缺少時為 NaN，由各功能回報參數不正確
const number = (value) => (value === null || value === '' ? NaN : Number(value))

function getToken(request) {
  return request.headers.cookie?.match(/(?:^|;\s*)ntubike_session=([a-f0-9]{64})(?:;|$)/)?.[1] ?? null
}

function cookie(response, value, maxAge) {
  const secure = process.env.NTUBIKE_SECURE_COOKIES === '1' ? '; Secure' : ''
  response.setHeader('Set-Cookie', `${cookieName}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`)
}

async function sessionUser(db, request) {
  const token = getToken(request)
  if (!token) return null
  const { rows } = await db.query(`SELECT u.user_id
    FROM app_session s JOIN app_user u USING (user_id)
    WHERE s.token_hash = $1 AND s.expires_at > app_now() AND u.status = 'Active'`, [tokenHash(token)])
  return rows[0]?.user_id ?? null
}

async function requireUser(db, request) {
  const userId = await sessionUser(db, request)
  if (!userId) throw new ApiError(401, 'UNAUTHENTICATED', '請先登入')
  return userId
}

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(data))
}

function jpeg(response, contents) {
  response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': contents.length })
  response.end(contents)
}

async function readBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 1_500_000) {
      request.resume()
      throw new ApiError(413, 'INVALID', '上傳內容超過大小限制')
    }
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyntaxError()
    return value
  } catch {
    throw new ApiError(400, 'INVALID', '請提供有效的 JSON 資料')
  }
}

function parseId(input) {
  const value = Number(input)
  if (!Number.isSafeInteger(value) || value < 1) throw new ApiError(400, 'INVALID', '編號格式不正確')
  return value
}

async function startSession(db, request, response, userId) {
  const token = randomBytes(32).toString('hex')
  const previousToken = getToken(request)
  await db.query('DELETE FROM app_session WHERE expires_at <= app_now() OR token_hash = $1',
    [previousToken ? tokenHash(previousToken) : null])
  await db.query(`INSERT INTO app_session (token_hash, user_id, expires_at)
    VALUES ($1, $2, app_now() + $3 * INTERVAL '1 second')`, [tokenHash(token), userId, sessionSeconds])
  cookie(response, token, sessionSeconds)
  json(response, 200, await profile(db, userId))
}

async function login(db, request, response) {
  const { userId, password } = await readBody(request)
  const invalid = new ApiError(401, 'INVALID_CREDENTIALS', '學號或密碼不正確')
  if (typeof userId !== 'string' || userId.trim().length > 20 || typeof password !== 'string' || password.length > 256) {
    throw invalid
  }
  const { rows } = await db.query(`SELECT user_id, password_hash, status FROM app_user
    WHERE lower(user_id) = lower($1)`, [userId.trim()])
  if (!rows[0] || !await verifyPassword(password, rows[0].password_hash)) throw invalid
  if (rows[0].status !== 'Active') throw new ApiError(403, 'SUSPENDED', '此帳號已停權，如有疑問請聯絡業務經營團隊')
  await startSession(db, request, response, rows[0].user_id)
}

async function lockPassword(db, rentalId, userId) {
  const { rows } = await db.query(`SELECT b.lock_password_encrypted
    FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
    WHERE r.rental_id = $1 AND (
      b.owner_id = $2 OR (r.borrower_id = $2 AND r.status IN ('Ongoing', 'Overdue'))
    )`, [rentalId, userId])
  if (!rows[0]) throw notFound()
  if (!rows[0].lock_password_encrypted) throw new ApiError(409, 'LOCK_NOT_SET', '車主尚未設定大鎖密碼')
  return decryptLockPassword(rows[0].lock_password_encrypted)
}

async function isAdmin(db, userId) {
  if (!userId) return false
  return (await db.query("SELECT 1 FROM app_user WHERE user_id = $1 AND role = 'Admin'", [userId])).rowCount > 0
}

async function requireAdmin(db, request) {
  const userId = await requireUser(db, request)
  if (!await isAdmin(db, userId)) throw new ApiError(403, 'FORBIDDEN', '無此權限')
  return userId
}

export function createApiHandler(db, searchLogs) {
  let lastSweep = 0
  // 逾期處理：一般請求最多每 3 秒做一次；force 用於依賴時段狀態的寫入
  async function sweep(force = false) {
    if (!force && Date.now() - lastSweep < 3000) return
    lastSweep = Date.now()
    await db.query('SELECT sweep_slots()')
  }

  const routes = [
    ['POST', /^\/api\/auth\/login$/, (request, response) => login(db, request, response)],
    ['POST', /^\/api\/auth\/logout$/, async (request, response) => {
      const token = getToken(request)
      if (token) await db.query('DELETE FROM app_session WHERE token_hash = $1', [tokenHash(token)])
      cookie(response, '', 0)
      json(response, 200, null)
    }],
    ['GET', /^\/api\/auth\/session$/, async (request, response) => {
      const userId = await sessionUser(db, request)
      json(response, 200, userId ? await profile(db, userId) : null)
    }],
    ['POST', /^\/api\/search-logs$/, async (request, response) => {
      await logSearch(db, searchLogs, await sessionUser(db, request), await readBody(request))
      json(response, 200, null)
    }],
    ['GET', /^\/api\/admin\/analytics\/searches$/, async (request, response, url) => {
      await requireAdmin(db, request)
      const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30))
      json(response, 200, await analyzeSearches(db, searchLogs, { days }))
    }],
    ['GET', /^\/api\/parking\/demand$/, async (request, response, url) => {
      await requireUser(db, request)
      json(response, 200, await parkingDemand(db, number(url.searchParams.get('hour'))))
    }],
    ['GET', /^\/api\/parking\/score$/, async (request, response, url) => {
      await requireUser(db, request)
      const { searchParams: q } = url
      json(response, 200, await parkingScore(db, number(q.get('hour')), number(q.get('lat')), number(q.get('lng'))))
    }],
    ['GET', /^\/api\/stations$/, async (_request, response) => json(response, 200, await stations(db))],
    ['GET', /^\/api\/time$/, async (_request, response) => {
      json(response, 200, { now: (await db.query('SELECT app_now() AS now')).rows[0].now })
    }],
    ['GET', /^\/api\/slots$/, async (request, response, url) => {
      json(response, 200, await listSlots(db, await sessionUser(db, request), queryPosition(url.searchParams)))
    }],
    ['POST', /^\/api\/slots$/, async (request, response) => {
      const userId = await requireUser(db, request)
      await sweep(true)
      json(response, 201, await createSlot(db, userId, await readBody(request)))
    }],
    ['GET', /^\/api\/slots\/(\d+)$/, async (_request, response, url, id) => {
      json(response, 200, await getSlot(db, parseId(id), queryPosition(url.searchParams)))
    }],
    ['GET', /^\/api\/slots\/(\d+)\/photo$/, async (request, response, _url, id) => {
      jpeg(response, await getSlotPhoto(db, parseId(id), await sessionUser(db, request)))
    }],
    ['POST', /^\/api\/slots\/(\d+)\/borrow$/, async (request, response, _url, id) => {
      json(response, 201, await borrow(db, parseId(id), await requireUser(db, request)))
    }],
    ['GET', /^\/api\/slots\/(\d+)\/edit$/, async (request, response, _url, id) => {
      json(response, 200, await getSlotForEdit(db, parseId(id), await requireUser(db, request)))
    }],
    ['PATCH', /^\/api\/slots\/(\d+)$/, async (request, response, _url, id) => {
      const userId = await requireUser(db, request)
      await sweep(true)
      json(response, 200, await updateSlot(db, parseId(id), userId, await readBody(request)))
    }],
    ['POST', /^\/api\/slots\/(\d+)\/close$/, async (request, response, _url, id) => {
      const userId = await requireUser(db, request)
      await sweep(true)
      await closeSlot(db, parseId(id), userId)
      json(response, 200, null)
    }],
    ['GET', /^\/api\/bikes$/, async (request, response) => json(response, 200, await listMyBikes(db, await requireUser(db, request)))],
    ['POST', /^\/api\/bikes$/, async (request, response) => {
      json(response, 201, await createBike(db, await requireUser(db, request), await readBody(request)))
    }],
    ['GET', /^\/api\/bikes\/(\d+)$/, async (request, response, _url, id) => {
      json(response, 200, await getBikeDetail(db, parseId(id), await requireUser(db, request)))
    }],
    ['PATCH', /^\/api\/bikes\/(\d+)$/, async (request, response, _url, id) => {
      json(response, 200, await updateBike(db, parseId(id), await requireUser(db, request), await readBody(request)))
    }],
    ['POST', /^\/api\/reports$/, async (request, response) => {
      json(response, 201, await createReport(db, await requireUser(db, request), await readBody(request)))
    }],
    ['GET', /^\/api\/reports$/, async (request, response) => json(response, 200, await listMyReports(db, await requireUser(db, request)))],
    ['GET', /^\/api\/reports\/(\d+)\/photo$/, async (request, response, _url, id) => {
      const userId = await requireUser(db, request)
      jpeg(response, await reportPhoto(db, parseId(id), userId, await isAdmin(db, userId)))
    }],
    ['GET', /^\/api\/leaderboard$/, async (_request, response, url) => {
      json(response, 200, await leaderboard(db, url.searchParams.get('kind')))
    }],
    ['GET', /^\/api\/admin\/reports$/, async (request, response) => {
      await requireAdmin(db, request)
      json(response, 200, await adminListReports(db))
    }],
    ['POST', /^\/api\/admin\/reports\/(\d+)\/resolve$/, async (request, response, _url, id) => {
      await requireAdmin(db, request)
      await resolveReport(db, parseId(id), (await readBody(request)).result)
      json(response, 200, null)
    }],
    ['GET', /^\/api\/admin\/users$/, async (request, response) => {
      await requireAdmin(db, request)
      json(response, 200, await admin.listUsers(db))
    }],
    ['POST', /^\/api\/admin\/users\/([a-z0-9-]{1,20})\/suspend$/i, async (request, response, _url, id) => {
      await requireAdmin(db, request)
      await admin.suspendUser(db, id)
      json(response, 200, null)
    }],
    ['POST', /^\/api\/admin\/landmarks$/, async (request, response) => {
      await requireAdmin(db, request)
      json(response, 200, await admin.saveLandmark(db, await readBody(request)))
    }],
    ['POST', /^\/api\/admin\/landmarks\/(\d+)\/status$/, async (request, response, _url, id) => {
      await requireAdmin(db, request)
      await admin.setLandmarkStatus(db, parseId(id), (await readBody(request)).status)
      json(response, 200, null)
    }],
    ['GET', /^\/api\/admin\/schedules$/, async (request, response) => {
      await requireAdmin(db, request)
      json(response, 200, await admin.listSchedules(db))
    }],
    ['POST', /^\/api\/admin\/schedules$/, async (request, response) => {
      await requireAdmin(db, request)
      await admin.saveSchedule(db, await readBody(request))
      json(response, 200, null)
    }],
    ['POST', /^\/api\/admin\/schedules\/(\d+)\/status$/, async (request, response, _url, id) => {
      await requireAdmin(db, request)
      await admin.setScheduleStatus(db, parseId(id), (await readBody(request)).status)
      json(response, 200, null)
    }],
    ['GET', /^\/api\/rentals\/active$/, async (request, response) => {
      json(response, 200, await activeRental(db, await sessionUser(db, request)))
    }],
    ['GET', /^\/api\/rentals$/, async (request, response, url) => {
      const role = url.searchParams.get('as')
      if (role !== 'owner' && role !== 'borrower') throw new ApiError(400, 'INVALID', '租借角色不正確')
      json(response, 200, await rentalHistory(db, await requireUser(db, request), role))
    }],
    ['GET', /^\/api\/rentals\/(\d+)$/, async (request, response, _url, id) => {
      json(response, 200, await getRental(db, parseId(id), await requireUser(db, request)))
    }],
    ['GET', /^\/api\/rentals\/(\d+)\/lock-password$/, async (request, response, _url, id) => {
      json(response, 200, await lockPassword(db, parseId(id), await requireUser(db, request)))
    }],
    ['POST', /^\/api\/rentals\/(\d+)\/return$/, async (request, response, _url, id) => {
      json(response, 200, await returnBike(db, parseId(id), await requireUser(db, request), await readBody(request)))
    }],
    ['GET', /^\/api\/rentals\/(\d+)\/photo$/, async (request, response, _url, id) => {
      jpeg(response, await returnPhoto(db, parseId(id), await requireUser(db, request)))
    }],
    ['POST', /^\/api\/rentals\/(\d+)\/ratings$/, async (request, response, _url, id) => {
      json(response, 201, await rate(db, parseId(id), await requireUser(db, request), await readBody(request)))
    }],
    ['POST', /^\/api\/auth\/register$/, async (request, response) => {
      await startSession(db, request, response, await register(db, await readBody(request)))
    }],
    ['GET', /^\/api\/departments$/, async (_request, response) => json(response, 200, await listDepartments(db))],
    ['GET', /^\/api\/landmarks$/, async (request, response, url) => {
      const includeDeleted = url.searchParams.get('includeDeleted') === '1' && await isAdmin(db, await sessionUser(db, request))
      json(response, 200, await listLandmarks(db, includeDeleted))
    }],
    ['GET', /^\/api\/landmarks\/(\d+)\/clearance-alerts$/, async (_request, response, _url, id) => {
      json(response, 200, await clearanceAlerts(db, parseId(id)))
    }],
    ['GET', /^\/api\/clearance-alerts$/, async (request, response) => {
      json(response, 200, await myClearanceAlerts(db, await requireUser(db, request)))
    }],
    ['GET', /^\/api\/lookup\/user-name$/, async (request, response, url) => {
      await requireUser(db, request)
      json(response, 200, await lookupUserName(db, url.searchParams.get('userId')))
    }],
    ['GET', /^\/api\/users\/([a-z0-9-]{1,20})$/i, async (_request, response, _url, id) => {
      const user = await profile(db, id)
      if (!user || user.status !== 'Active') throw notFound('查無此使用者')
      json(response, 200, user)
    }],
    ['GET', /^\/api\/users\/([a-z0-9-]{1,20})\/reviews$/i, async (_request, response, url, id) => {
      const role = url.searchParams.get('as')
      if (role !== 'Owner' && role !== 'Borrower') throw new ApiError(400, 'INVALID', '評價角色不正確')
      json(response, 200, await reviews(db, id, role))
    }],
  ]

  return async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      if (request.method === 'POST' || request.method === 'PATCH') {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
          throw new ApiError(415, 'INVALID', '請使用 JSON 格式')
        }
        const { origin, host } = request.headers
        if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
          throw new ApiError(403, 'FORBIDDEN', '請由系統網站發出請求')
        }
      }
      await sweep()
      const url = new URL(request.url, 'http://local.invalid')
      for (const [method, pattern, handler] of routes) {
        if (request.method !== method) continue
        const match = pattern.exec(url.pathname)
        if (!match) continue
        await handler(request, response, url, ...match.slice(1))
        return
      }
      throw notFound('找不到此 API')
    } catch (error) {
      if (error instanceof ApiError) {
        json(response, error.status, { code: error.code, message: error.message, data: error.data })
      } else {
        console.error(error)
        json(response, 500, { code: 'INTERNAL', message: '系統暫時無法處理請求' })
      }
    }
  }
}
