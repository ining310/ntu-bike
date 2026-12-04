// 對執行中的 API 做端對端檢查（需先載入資料並啟動後端）：
//   node backend/dev/smoke-test.mjs [http://127.0.0.1:3001] [應用程式時鐘偏移小時，預設 0]
// 涵蓋登入、單車、開放時段、兩會話同時搶車、還車、評價、檢舉與後台。
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const base = (process.argv[2] ?? 'http://127.0.0.1:3001') + '/api'
const offsetHours = Number(process.argv[3] ?? 0)
const photo = 'data:image/jpeg;base64,' + readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'placeholder.jpg')).toString('base64')
let failed = 0

function session() {
  let cookie = ''
  return async (method, path, body) => {
    const response = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = response.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const type = response.headers.get('content-type') ?? ''
    const data = type.includes('json') ? await response.json() : await response.arrayBuffer()
    return { status: response.status, data }
  }
}

function check(name, condition, detail = '') {
  if (!condition) failed++
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  ${JSON.stringify(detail)}`}`)
}

const owner = session()
const a = session()
const b = session()
const admin = session()
const stamp = Date.now().toString().slice(-6)

const login = async (s, userId) => (await s('POST', '/auth/login', { userId, password: 'demo1234' }))
check('登入車主', (await login(owner, 'B12901001')).status === 200)
check('錯誤密碼被拒', (await session()('POST', '/auth/login', { userId: 'B12901001', password: 'x' })).status === 401)

const reg = await session()('POST', '/auth/register', { userId: `B99${stamp}`.slice(0, 9), userName: '測試', deptId: '9020', password: 'secret1' })
check('註冊新帳號', reg.status === 200 && reg.data.userName === '測試', reg)
check('重複註冊被拒', (await session()('POST', '/auth/register', { userId: 'B12901001', userName: 'x', deptId: '9020', password: 'secret1' })).data.code === 'DUPLICATE')

// 單車與開放時段
const created = await owner('POST', '/bikes', { features: ['黑色', '有菜籃'], lockPassword: '4321' })
check('新增單車', created.status === 201 && created.data.lockPassword === '4321', created)
const bikeId = created.data.bikeId
check('改鎖密碼', (await owner('PATCH', `/bikes/${bikeId}`, { lockPassword: '8765' })).data.lockPassword === '8765')

const deadline = new Date(Date.now() + offsetHours * 3600e3 + 3 * 3600e3).toISOString()
const slotInput = { bikeId, landmarkId: 1, returnDeadline: deadline, initLat: 25.0175, initLng: 121.5409, initPhoto: photo, allowedRadius: 80 }
const slot = await owner('POST', '/slots', slotInput)
check('開放時段', slot.status === 201, slot.data)
const slotId = slot.data.slotId
check('重複上架被拒', (await owner('POST', '/slots', slotInput)).data.code === 'SLOT_EXISTS')
const edit = await owner('PATCH', `/slots/${slotId}`, { ...slotInput, allowedRadius: 120 })
check('修改時段', edit.status === 200 && edit.data.allowedRadius === 120, edit.data)
check('讀取編輯資料', (await owner('GET', `/slots/${slotId}/edit`)).data.hasRentals === false)
check('時段照片可讀', (await a('GET', `/slots/${slotId}/photo`)).status === 200)

// 兩個會話同時搶同一台車
await login(a, 'B12902002')
await login(b, 'B11901003')
const [ra, rb] = await Promise.all([a('POST', `/slots/${slotId}/borrow`), b('POST', `/slots/${slotId}/borrow`)])
const wins = [ra, rb].filter((r) => r.status === 201)
check('同時借車只有一人成功', wins.length === 1 && [ra, rb].some((r) => r.data.code === 'SLOT_IN_USE'), [ra.data, rb.data])
const winner = ra.status === 201 ? a : b
const rentalId = wins[0].data.rentalId
check('借用後可取得鎖密碼', (await winner('GET', `/rentals/${rentalId}/lock-password`)).data === '8765')
check('借用後不可修改時段', (await owner('PATCH', `/slots/${slotId}`, slotInput)).data.code === 'SLOT_LOCKED')
check('借用中不可結束', (await owner('POST', `/slots/${slotId}/close`, {})).data.code === 'SLOT_IN_USE')
check('借用中不可下架', (await owner('PATCH', `/bikes/${bikeId}`, { status: 'Maintenance' })).data.code === 'SLOT_ACTIVE')

// 還車：超出範圍被拒，範圍內成功
const far = await winner('POST', `/rentals/${rentalId}/return`, { lat: 25.0215, lng: 121.5409, photo })
check('超出範圍被拒', far.status === 422 && far.data.code === 'OUT_OF_RANGE', far.data)
const back = await winner('POST', `/rentals/${rentalId}/return`, { lat: 25.0175, lng: 121.5409, photo })
check('範圍內還車成功', back.status === 200 && back.data.status === 'Returned', back.data)
check('車主評借車者', (await owner('POST', `/rentals/${rentalId}/ratings`, { score: 5, comment: '準時' })).status === 201)
check('借車者評車主', (await winner('POST', `/rentals/${rentalId}/ratings`, { score: 4, comment: '好騎' })).status === 201)
check('重複評價被拒', (await winner('POST', `/rentals/${rentalId}/ratings`, { score: 4, comment: '' })).data.code === 'DUPLICATE')

const history = await owner('GET', `/bikes/${bikeId}`)
check('單車詳情含借用紀錄', history.data.history.length === 1 && history.data.slotHasRentals === true, history.data)
check('結束開放', (await owner('POST', `/slots/${slotId}/close`, {})).status === 200)
check('下架單車', (await owner('PATCH', `/bikes/${bikeId}`, { status: 'Removed' })).data.status === 'Removed')

// 檢舉與後台
const report = await a('POST', '/reports', { targetId: 'B12901001', rentalId, reportType: 'Other', evidencePhoto: photo })
check('送出檢舉', report.status === 201 && report.data.status === 'Pending', report.data)
check('檢舉自己被拒', (await a('POST', '/reports', { targetId: 'B12902002', rentalId: null, reportType: 'Other', evidencePhoto: null })).status === 400)
check('一般使用者不可進後台', (await owner('GET', '/admin/reports')).status === 403)
await login(admin, 'admin01')
const pending = (await admin('GET', '/admin/reports')).data
check('後台檢舉列表', Array.isArray(pending) && pending.some((r) => r.reportId === report.data.reportId))
check('後台使用者列表', (await admin('GET', '/admin/users')).data.length > 900)
check('後台證據照片', (await admin('GET', `/reports/${report.data.reportId}/photo`)).status === 200)
check('駁回檢舉', (await admin('POST', `/admin/reports/${report.data.reportId}/resolve`, { result: 'Rejected' })).status === 200)
check('重複處理被拒', (await admin('POST', `/admin/reports/${report.data.reportId}/resolve`, { result: 'Rejected' })).data.code === 'RESOLVED')
const lm = await admin('POST', '/admin/landmarks', { landmarkName: `測試地標${stamp}`, centerLat: 25.017, centerLng: 121.54 })
check('新增地標', lm.status === 200 && lm.data.status === 'Active', lm.data)
check('地標下架', (await admin('POST', `/admin/landmarks/${lm.data.landmarkId}/status`, { status: 'Deleted' })).status === 200)
check('新增淨空排程', (await admin('POST', '/admin/schedules', { landmarkId: 1, scheduledDate: '2026-12-20', startTime: '08:00', endTime: '10:00' })).status === 200)
check('排程列表', (await admin('GET', '/admin/schedules')).data.length >= 6)

const suspended = await session()('POST', '/auth/login', { userId: 'B11501007', password: 'demo1234' })
check('登入低信用帳號', suspended.status === 200)
const low = session()
await login(low, 'B11501007')
const open = (await low('GET', '/slots')).data.find((v) => !v.inUse)
if (open) check('信用不足不可借車', (await low('POST', `/slots/${open.slot.slotId}/borrow`)).data.code === 'CREDIT_LOW')
const searcher = session()
await login(searcher, 'B12102008')
for (const q of ['總圖書館', '醉月湖', '總圖書館', '小福', '體育館', '博雅', '普通大樓']) await searcher('POST', '/searches', { q })
const recent = (await searcher('GET', '/searches')).data
check('搜尋紀錄：最近 5 筆、不重複、新到舊', recent.length === 5 && recent[0] === '普通大樓' && recent.filter((q) => q === '總圖書館').length === 1 && !recent.includes('醉月湖'), recent)
check('搜尋紀錄：依使用者分開', (await a('GET', '/searches')).data.length === 0)
check('搜尋紀錄：訪客為空', (await session()('GET', '/searches')).data.length === 0)
check('清除搜尋紀錄', (await searcher('DELETE', '/searches')).status === 200 && (await searcher('GET', '/searches')).data.length === 0)
const noon = (await session()('GET', '/parking/demand?hour=12')).data
const morning = (await session()('GET', '/parking/demand?hour=8')).data
check('建議停放：熱力格與前三名', noon.cells.length > 100 && noon.top.length === 3 && noon.top.every((t) => t.prob >= 3 && t.prob <= 97), noon.top)
check('建議停放：不同時段的熱點不同', noon.top[0].name !== morning.top[0].name || noon.cells.length !== morning.cells.length)
const cold = (await session()('GET', '/parking/score?hour=12&lat=25.0112&lng=121.5330')).data
const hot = (await session()('GET', '/parking/score?hour=12&lat=25.0175&lng=121.5409')).data
check('建議停放：熱門處機率高於冷門處', hot.prob > cold.prob && hot.level > cold.level, { hot, cold })
check('建議停放：校外位置被拒', (await session()('GET', '/parking/score?hour=12&lat=24&lng=121')).status === 400)
const stations = await session()('GET', '/stations')
check('YouBike 站點與換車率', stations.data.length === 162 && stations.data.some((s) => s.turnoverPerHour > 0))

console.log(failed ? `\n${failed} 項失敗` : '\n全部通過')
process.exit(failed ? 1 : 0)
