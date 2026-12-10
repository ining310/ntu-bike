// 前端唯一的資料入口。目前為 mock 實作（見 store.ts）；函式簽章與回傳型別比照真實 API 設計，
// 後端定案後只需改寫本檔。商業規則的最終驗證在後端，此處模擬其行為以便前端展示。
import type {
  AdminUserView, AvailableSlot, Bike, BikeStatus, ClearanceAlert, ClearanceSchedule, Department, LastReturn, LeaderRow,
  Landmark, RaterRole, Rating, Rental, RentalView, Report, ReportType, ReportView, ReviewItem, ScheduleStatus, SlotView,
  StationView, User, UserProfile, UserStats, BikeView,
} from '../types'
import { commit, getDb, nextId, resetDb } from './store'
import { distanceMeters, inCampus } from '../lib/geo'
import { hoursBetween, toDateInput } from '../lib/format'
import { CLOSE_HOUR, CREDIT_THRESHOLD, MAX_RADIUS, MIN_RADIUS, OPEN_HOUR } from '../lib/config'
import { isDevMode } from '../lib/dev'

export class ApiError extends Error {
  code: string
  data?: Record<string, unknown>
  constructor(code: string, message: string, data?: Record<string, unknown>) {
    super(message)
    this.code = code
    this.data = data
  }
}

const wait = (ms = 160) => new Promise<void>((r) => setTimeout(r, ms))
const SESSION_KEY = 'ntu-bike-session'
export interface LatLng { lat: number; lng: number }

/* ---------------- 內部工具 ---------------- */

function sweep() {
  const db = getDb()
  const now = Date.now()
  let changed = false
  for (const s of db.slots) {
    if (s.status === 'Open' && new Date(s.returnDeadline).getTime() < now) {
      const ongoing = db.rentals.find((r) => r.slotId === s.slotId && r.status === 'Ongoing')
      if (ongoing) {
        s.status = 'Unreturned'
        ongoing.status = 'Overdue'
      } else {
        s.status = 'Closed'
      }
      changed = true
    }
  }
  if (changed) commit()
}

function sessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function requireMe(): User {
  const id = sessionUserId()
  const u = id ? getDb().users.find((x) => x.userId === id) : undefined
  if (!u || u.status !== 'Active') throw new ApiError('UNAUTHENTICATED', '請先登入')
  return u
}

function requireAdmin(): User {
  const u = requireMe()
  if (u.role !== 'Admin') throw new ApiError('FORBIDDEN', '無此權限')
  return u
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

function bikeOfSlot(slotId: number) {
  const db = getDb()
  const slot = db.slots.find((s) => s.slotId === slotId)!
  return db.bikes.find((b) => b.bikeId === slot.bikeId)!
}

function statsOf(userId: string): UserStats {
  const db = getDb()
  const ownerRatings: number[] = []
  const borrowerRatings: number[] = []
  let times = 0
  let hours = 0
  for (const r of db.rentals) {
    const bike = bikeOfSlot(r.slotId)
    const isOwner = bike.ownerId === userId
    const isBorrower = r.borrowerId === userId
    if (!isOwner && !isBorrower) continue
    for (const g of db.ratings) {
      if (g.rentalId !== r.rentalId) continue
      if (isOwner && g.raterRole === 'Borrower') ownerRatings.push(g.score)
      if (isBorrower && g.raterRole === 'Owner') borrowerRatings.push(g.score)
    }
    if (isOwner && r.status === 'Returned' && r.actualReturnAt) {
      times += 1
      hours += hoursBetween(r.startAt, r.actualReturnAt)
    }
  }
  return {
    avgOwnerScore: avg(ownerRatings), ownerRatingCount: ownerRatings.length,
    avgBorrowerScore: avg(borrowerRatings), borrowerRatingCount: borrowerRatings.length,
    contributionTimes: times, contributionHours: Math.round(hours * 10) / 10,
  }
}

function profileOf(userId: string): UserProfile {
  const db = getDb()
  const u = db.users.find((x) => x.userId === userId)
  if (!u) throw new ApiError('NOT_FOUND', '查無此使用者')
  const dept = db.departments.find((d) => d.deptId === u.deptId)
  return { ...u, deptName: dept?.deptName ?? u.deptId, stats: statsOf(userId) }
}

function isInUse(slotId: number) {
  return getDb().rentals.some((r) => r.slotId === slotId && (r.status === 'Ongoing' || r.status === 'Overdue'))
}

function slotViewOf(slot: AvailableSlot, pos?: LatLng): SlotView {
  const db = getDb()
  const bike = db.bikes.find((b) => b.bikeId === slot.bikeId)!
  return {
    slot, bike,
    landmark: db.landmarks.find((l) => l.landmarkId === slot.landmarkId)!,
    owner: profileOf(bike.ownerId),
    distanceM: pos ? distanceMeters(pos.lat, pos.lng, slot.initLat, slot.initLng) : null,
    inUse: isInUse(slot.slotId),
  }
}

function lastReturnOf(slot: AvailableSlot, beforeIso: string): LastReturn {
  const prev = getDb().rentals
    .filter((r) => r.slotId === slot.slotId && r.status === 'Returned' && r.actualReturnAt && r.actualReturnAt <= beforeIso)
    .sort((a, b) => (b.actualReturnAt! > a.actualReturnAt! ? 1 : -1))[0]
  if (prev && prev.returnPhoto && prev.returnLat != null && prev.returnLng != null) {
    return { photo: prev.returnPhoto, lat: prev.returnLat, lng: prev.returnLng, at: prev.actualReturnAt!, byInitial: false }
  }
  return { photo: slot.initPhoto, lat: slot.initLat, lng: slot.initLng, at: slot.openAt, byInitial: true }
}

function rentalViewOf(r: Rental): RentalView {
  const db = getDb()
  const slot = db.slots.find((s) => s.slotId === r.slotId)!
  const bike = db.bikes.find((b) => b.bikeId === slot.bikeId)!
  const ratings = db.ratings.filter((g) => g.rentalId === r.rentalId)
  return {
    rental: r, slot, bike,
    landmark: db.landmarks.find((l) => l.landmarkId === slot.landmarkId)!,
    owner: profileOf(bike.ownerId),
    borrower: profileOf(r.borrowerId),
    ownerRating: ratings.find((g) => g.raterRole === 'Owner') ?? null,
    borrowerRating: ratings.find((g) => g.raterRole === 'Borrower') ?? null,
    lastReturn: lastReturnOf(slot, r.startAt),
  }
}

function bikeTitle(b: Bike) {
  return b.features.slice(0, 2).join('') || `單車 #${b.bikeId}`
}

function assertOperatingTime(now: Date) {
  if (isDevMode()) return
  const h = now.getHours()
  if (h < OPEN_HOUR || h >= CLOSE_HOUR) {
    throw new ApiError('OUT_OF_HOURS', `營運時間為 ${String(OPEN_HOUR).padStart(2, '0')}:00 至 ${CLOSE_HOUR}:00，請於營運時間內操作`)
  }
}

/* ---------------- 認證 ---------------- */

export async function login(userId: string, password: string): Promise<UserProfile> {
  await wait()
  const db = getDb()
  const id = userId.trim()
  const u = db.users.find((x) => x.userId.toLowerCase() === id.toLowerCase())
  if (!u || db.passwords[u.userId] !== password) throw new ApiError('INVALID_CREDENTIALS', '學號或密碼錯誤')
  if (u.status !== 'Active') throw new ApiError('SUSPENDED', '此帳號已停權，如有疑問請聯絡業務經營團隊')
  localStorage.setItem(SESSION_KEY, u.userId)
  return profileOf(u.userId)
}

export async function register(input: { userId: string; userName: string; deptId: string; password: string }): Promise<UserProfile> {
  await wait()
  const db = getDb()
  const userId = input.userId.trim().toUpperCase()
  if (!/^[A-Z]\d{2}[A-Z0-9]{5,6}$/.test(userId)) throw new ApiError('INVALID', '請輸入正確的學號（例如 B12901001）')
  if (!input.userName.trim()) throw new ApiError('INVALID', '請輸入姓名')
  if (input.password.length < 6) throw new ApiError('INVALID', '密碼至少 6 個字元')
  if (db.users.some((u) => u.userId === userId)) throw new ApiError('DUPLICATE', '此學號已註冊')
  if (!db.departments.some((d) => d.deptId === input.deptId)) throw new ApiError('INVALID', '請選擇系所')
  db.users.push({ userId, userName: input.userName.trim(), deptId: input.deptId, role: 'User', status: 'Active' })
  db.passwords[userId] = input.password
  commit()
  localStorage.setItem(SESSION_KEY, userId)
  return profileOf(userId)
}

export async function logout(): Promise<void> {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

export async function getServerTime(): Promise<string> {
  return new Date().toISOString()
}

export async function getSessionUser(): Promise<UserProfile | null> {
  sweep()
  const id = sessionUserId()
  if (!id) return null
  const u = getDb().users.find((x) => x.userId === id)
  if (!u || u.status !== 'Active') return null
  return profileOf(id)
}

export async function listDepartments(): Promise<Department[]> {
  await wait(60)
  return getDb().departments
}

export async function getProfile(userId: string): Promise<UserProfile> {
  await wait()
  return profileOf(userId)
}

export async function lookupUserName(userId: string): Promise<string | null> {
  const u = getDb().users.find((x) => x.userId.toLowerCase() === userId.trim().toLowerCase() && x.role === 'User')
  return u ? u.userName : null
}

/* ---------------- 借車者 ---------------- */

export async function listLandmarks(includeDeleted = false): Promise<Landmark[]> {
  await wait(80)
  return getDb().landmarks.filter((l) => includeDeleted || l.status === 'Active')
}

export async function listOpenSlots(pos?: LatLng): Promise<SlotView[]> {
  await wait()
  sweep()
  const meId = sessionUserId() // 訪客可讀取
  const db = getDb()
  const now = Date.now()
  return db.slots
    .filter((s) => s.status === 'Open' && new Date(s.returnDeadline).getTime() > now)
    .map((s) => slotViewOf(s, pos))
    .filter((v) => v.bike.status === 'Available' && v.owner.status === 'Active' && v.bike.ownerId !== meId)
    .sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0))
}

export async function getSlotView(slotId: number, pos?: LatLng): Promise<SlotView> {
  await wait()
  sweep()
  const slot = getDb().slots.find((s) => s.slotId === slotId)
  if (!slot) throw new ApiError('NOT_FOUND', '找不到此開放時段')
  return slotViewOf(slot, pos)
}

export async function borrowSlot(slotId: number): Promise<Rental> {
  await wait(260)
  sweep()
  const me = requireMe()
  const db = getDb()
  const slot = db.slots.find((s) => s.slotId === slotId)
  if (!slot) throw new ApiError('NOT_FOUND', '找不到此開放時段')
  const bike = db.bikes.find((b) => b.bikeId === slot.bikeId)!
  if (bike.ownerId === me.userId) throw new ApiError('OWN_BIKE', '無法借用自己的單車')
  if (slot.status !== 'Open' || new Date(slot.returnDeadline).getTime() <= Date.now()) throw new ApiError('SLOT_CLOSED', '此開放時段已結束')
  if (bike.status !== 'Available') throw new ApiError('BIKE_UNAVAILABLE', '此單車目前無法借用')
  assertOperatingTime(new Date())
  // 併行控制：同一開放時段任一時刻最多一筆進行中的租借
  if (isInUse(slot.slotId)) throw new ApiError('SLOT_IN_USE', '此單車已被其他同學借用，請稍後再試')
  if (db.rentals.some((r) => r.borrowerId === me.userId && (r.status === 'Ongoing' || r.status === 'Overdue'))) {
    throw new ApiError('ALREADY_BORROWING', '請先歸還目前借用中的單車')
  }
  const score = statsOf(me.userId).avgBorrowerScore
  if (score != null && score < CREDIT_THRESHOLD) {
    throw new ApiError('CREDIT_LOW', `借車者信用評分 ${score.toFixed(1)} 低於門檻 ${CREDIT_THRESHOLD.toFixed(1)}，暫停借車資格`)
  }
  const rental: Rental = {
    rentalId: nextId('rental'), borrowerId: me.userId, slotId, startAt: new Date().toISOString(), actualReturnAt: null,
    returnLat: null, returnLng: null, returnPhoto: null, status: 'Ongoing',
  }
  db.rentals.push(rental)
  commit()
  return rental
}

export async function getActiveRental(): Promise<RentalView | null> {
  await wait(100)
  sweep()
  const meId = sessionUserId()
  if (!meId) return null
  const r = getDb().rentals.find((x) => x.borrowerId === meId && (x.status === 'Ongoing' || x.status === 'Overdue'))
  return r ? rentalViewOf(r) : null
}

export async function getRentalView(rentalId: number): Promise<RentalView> {
  await wait()
  sweep()
  const me = requireMe()
  const r = getDb().rentals.find((x) => x.rentalId === rentalId)
  if (!r) throw new ApiError('NOT_FOUND', '找不到此租借紀錄')
  const v = rentalViewOf(r)
  if (me.role !== 'Admin' && v.borrower.userId !== me.userId && v.owner.userId !== me.userId) throw new ApiError('FORBIDDEN', '無此權限')
  return v
}

/** 解鎖密碼：僅借用中的借車者或車主可取得 */
export async function getLockPassword(rentalId: number): Promise<string> {
  await wait(80)
  const me = requireMe()
  const db = getDb()
  const r = db.rentals.find((x) => x.rentalId === rentalId)
  if (!r) throw new ApiError('NOT_FOUND', '找不到此租借紀錄')
  const bike = bikeOfSlot(r.slotId)
  const isOwner = bike.ownerId === me.userId
  const isActiveBorrower = r.borrowerId === me.userId && (r.status === 'Ongoing' || r.status === 'Overdue')
  if (!isOwner && !isActiveBorrower) throw new ApiError('FORBIDDEN', '無此權限')
  return bike.lockPassword
}

export async function returnRental(rentalId: number, input: { lat: number; lng: number; photo: string | null }): Promise<Rental> {
  await wait(300)
  sweep()
  const me = requireMe()
  const db = getDb()
  const r = db.rentals.find((x) => x.rentalId === rentalId)
  if (!r || r.borrowerId !== me.userId) throw new ApiError('NOT_FOUND', '找不到此租借紀錄')
  if (r.status === 'Returned') throw new ApiError('ALREADY_RETURNED', '此單車已歸還')
  if (!input.photo) throw new ApiError('PHOTO_REQUIRED', '請上傳還車照片')
  const slot = db.slots.find((s) => s.slotId === r.slotId)!
  const d = distanceMeters(input.lat, input.lng, slot.initLat, slot.initLng)
  if (d > slot.allowedRadius) {
    throw new ApiError('OUT_OF_RANGE', `目前位置距停放點 ${Math.round(d)} 公尺，超出容許範圍 ${slot.allowedRadius} 公尺，請移動至指定範圍內`, { distance: d })
  }
  r.status = 'Returned'
  r.actualReturnAt = new Date().toISOString()
  r.returnLat = input.lat
  r.returnLng = input.lng
  r.returnPhoto = input.photo
  // 時段仍在期限內則繼續開放給下一位；已逾期則結束
  if (slot.status === 'Unreturned' || new Date(slot.returnDeadline).getTime() <= Date.now()) slot.status = 'Closed'
  commit()
  return r
}

export async function listMyRentals(as: 'borrower' | 'owner'): Promise<RentalView[]> {
  await wait()
  sweep()
  const me = requireMe()
  const db = getDb()
  return db.rentals
    .filter((r) => (as === 'borrower' ? r.borrowerId === me.userId : bikeOfSlot(r.slotId).ownerId === me.userId))
    .sort((a, b) => (b.startAt > a.startAt ? 1 : -1))
    .map(rentalViewOf)
}

export async function rateRental(rentalId: number, score: number, comment: string): Promise<Rating> {
  await wait()
  const me = requireMe()
  const db = getDb()
  const r = db.rentals.find((x) => x.rentalId === rentalId)
  if (!r) throw new ApiError('NOT_FOUND', '找不到此租借紀錄')
  if (r.status !== 'Returned') throw new ApiError('NOT_RETURNED', '歸還後才能評價')
  const bike = bikeOfSlot(r.slotId)
  const raterRole: RaterRole | null = bike.ownerId === me.userId ? 'Owner' : r.borrowerId === me.userId ? 'Borrower' : null
  if (!raterRole) throw new ApiError('FORBIDDEN', '無此權限')
  if (db.ratings.some((g) => g.rentalId === rentalId && g.raterRole === raterRole)) throw new ApiError('DUPLICATE', '已評價過')
  if (!(score >= 1 && score <= 5)) throw new ApiError('INVALID', '請選擇 1 至 5 顆星')
  const g: Rating = { rentalId, raterRole, score, comment: comment.trim(), ratedAt: new Date().toISOString() }
  db.ratings.push(g)
  commit()
  return g
}

export async function listReviews(userId: string, as: 'Owner' | 'Borrower'): Promise<ReviewItem[]> {
  await wait()
  const db = getDb()
  const out: ReviewItem[] = []
  for (const g of db.ratings) {
    const r = db.rentals.find((x) => x.rentalId === g.rentalId)!
    const bike = bikeOfSlot(r.slotId)
    // 車主身分的評價：借車者對車主的評價；借車者身分的評價：車主對借車者的評價
    const matches = as === 'Owner' ? g.raterRole === 'Borrower' && bike.ownerId === userId : g.raterRole === 'Owner' && r.borrowerId === userId
    if (!matches) continue
    const raterId = as === 'Owner' ? r.borrowerId : bike.ownerId
    const rater = profileOf(raterId)
    out.push({ rating: g, raterName: rater.userName, raterDept: rater.deptName, bikeTitle: bikeTitle(bike) })
  }
  return out.sort((a, b) => (b.rating.ratedAt > a.rating.ratedAt ? 1 : -1))
}

/* ---------------- 車主 ---------------- */

function bikeViewOf(bike: Bike): BikeView {
  const db = getDb()
  const slot = db.slots.find((s) => s.bikeId === bike.bikeId && (s.status === 'Open' || s.status === 'Unreturned')) ?? null
  const rental = slot ? db.rentals.find((r) => r.slotId === slot.slotId && (r.status === 'Ongoing' || r.status === 'Overdue')) ?? null : null
  return {
    bike, activeSlot: slot, activeRental: rental,
    activeLandmark: slot ? db.landmarks.find((l) => l.landmarkId === slot.landmarkId) ?? null : null,
  }
}

export async function listMyBikes(): Promise<BikeView[]> {
  await wait()
  sweep()
  const me = requireMe()
  return getDb().bikes.filter((b) => b.ownerId === me.userId && b.status !== 'Removed').map(bikeViewOf)
}

export async function getBikeDetail(bikeId: number): Promise<{ view: BikeView; history: RentalView[]; slotHasRentals: boolean }> {
  await wait()
  sweep()
  const me = requireMe()
  const db = getDb()
  const bike = db.bikes.find((b) => b.bikeId === bikeId)
  if (!bike || bike.ownerId !== me.userId) throw new ApiError('NOT_FOUND', '找不到此單車')
  const view = bikeViewOf(bike)
  const slotIds = db.slots.filter((s) => s.bikeId === bikeId).map((s) => s.slotId)
  const history = db.rentals.filter((r) => slotIds.includes(r.slotId)).sort((a, b) => (b.startAt > a.startAt ? 1 : -1)).map(rentalViewOf)
  const slotHasRentals = view.activeSlot ? db.rentals.some((r) => r.slotId === view.activeSlot!.slotId) : false
  return { view, history, slotHasRentals }
}

export async function createBike(input: { features: string[]; lockPassword: string }): Promise<Bike> {
  await wait()
  const me = requireMe()
  if (input.features.length === 0) throw new ApiError('INVALID', '請至少選擇一項車輛特徵')
  if (!/^\d{4,6}$/.test(input.lockPassword)) throw new ApiError('INVALID', '大鎖密碼請輸入 4 至 6 位數字')
  const bike: Bike = {
    bikeId: nextId('bike'), ownerId: me.userId, lockPassword: input.lockPassword, lockPasswordUpdatedAt: new Date().toISOString(),
    status: 'Available', features: input.features,
  }
  getDb().bikes.push(bike)
  commit()
  return bike
}

export async function updateBike(bikeId: number, patch: { lockPassword?: string; status?: BikeStatus; features?: string[] }): Promise<Bike> {
  await wait()
  sweep()
  const me = requireMe()
  const bike = getDb().bikes.find((b) => b.bikeId === bikeId)
  if (!bike || bike.ownerId !== me.userId) throw new ApiError('NOT_FOUND', '找不到此單車')
  if (patch.lockPassword !== undefined) {
    if (!/^\d{4,6}$/.test(patch.lockPassword)) throw new ApiError('INVALID', '大鎖密碼請輸入 4 至 6 位數字')
    bike.lockPassword = patch.lockPassword // 更改後立即生效
    bike.lockPasswordUpdatedAt = new Date().toISOString()
  }
  if (patch.features) bike.features = patch.features
  if (patch.status && patch.status !== bike.status) {
    if (bikeViewOf(bike).activeSlot) throw new ApiError('SLOT_ACTIVE', '請先結束目前的開放時段')
    bike.status = patch.status
  }
  commit()
  return bike
}

export interface SlotInput {
  bikeId?: number
  landmarkId: number
  openAt?: string | null // 未帶＝不變、null＝立即、字串＝指定開始時間（mock 不支援，一律立即）
  returnDeadline: string
  initLat: number
  initLng: number
  initPhoto: string | null
  allowedRadius: number
}

function validateSlotInput(input: SlotInput) {
  const db = getDb()
  const now = new Date()
  assertOperatingTime(now)
  const lm = db.landmarks.find((l) => l.landmarkId === input.landmarkId)
  if (!lm || lm.status !== 'Active') throw new ApiError('INVALID', '請選擇停放地標')
  const ddl = new Date(input.returnDeadline)
  if (isNaN(ddl.getTime()) || ddl.getTime() <= now.getTime() + 10 * 60000) throw new ApiError('INVALID', '歸還期限須晚於現在至少 10 分鐘')
  if (toDateInput(ddl) !== toDateInput(now)) throw new ApiError('INVALID', '歸還期限須為同一天')
  if (!isDevMode() && (ddl.getHours() > CLOSE_HOUR || (ddl.getHours() === CLOSE_HOUR && ddl.getMinutes() > 0))) {
    throw new ApiError('INVALID', `歸還期限最晚為 ${CLOSE_HOUR}:00`)
  }
  if (!(input.allowedRadius >= MIN_RADIUS && input.allowedRadius <= MAX_RADIUS)) {
    throw new ApiError('INVALID', `容許還車半徑須介於 ${MIN_RADIUS} 至 ${MAX_RADIUS} 公尺`)
  }
  if (!inCampus(input.initLat, input.initLng)) throw new ApiError('INVALID', '停放位置須在台大校園範圍內')
  if (!input.initPhoto) throw new ApiError('PHOTO_REQUIRED', '請上傳停放實景照片')
}

export async function createSlot(input: SlotInput & { bikeId: number }): Promise<AvailableSlot> {
  await wait(260)
  sweep()
  const me = requireMe()
  const db = getDb()
  const bike = db.bikes.find((b) => b.bikeId === input.bikeId)
  if (!bike || bike.ownerId !== me.userId) throw new ApiError('NOT_FOUND', '找不到此單車')
  if (bike.status !== 'Available') throw new ApiError('BIKE_UNAVAILABLE', '此單車目前無法開放借用')
  if (bikeViewOf(bike).activeSlot) throw new ApiError('SLOT_EXISTS', '此單車已有進行中的開放時段，請等待目前時段結束後再上架')
  validateSlotInput(input)
  const slot: AvailableSlot = {
    slotId: nextId('slot'), bikeId: bike.bikeId, landmarkId: input.landmarkId, openAt: new Date().toISOString(),
    returnDeadline: input.returnDeadline, initLat: input.initLat, initLng: input.initLng, initPhoto: input.initPhoto!,
    allowedRadius: input.allowedRadius, status: 'Open',
  }
  db.slots.push(slot)
  commit()
  return slot
}

export async function getSlotForEdit(slotId: number): Promise<{ slot: AvailableSlot; bike: Bike; hasRentals: boolean }> {
  await wait()
  sweep()
  const me = requireMe()
  const db = getDb()
  const slot = db.slots.find((s) => s.slotId === slotId)
  const bike = slot && db.bikes.find((b) => b.bikeId === slot.bikeId)
  if (!slot || !bike || bike.ownerId !== me.userId) throw new ApiError('NOT_FOUND', '找不到此開放時段')
  return { slot, bike, hasRentals: db.rentals.some((r) => r.slotId === slotId) }
}

export async function updateSlot(slotId: number, input: SlotInput): Promise<AvailableSlot> {
  await wait(260)
  sweep()
  const { slot, hasRentals } = await getSlotForEdit(slotId)
  if (slot.status !== 'Open') throw new ApiError('SLOT_LOCKED', '此開放時段已結束，無法修改')
  if (hasRentals) throw new ApiError('SLOT_LOCKED', '此時段已被借用，無法再修改')
  validateSlotInput(input)
  Object.assign(slot, {
    landmarkId: input.landmarkId, returnDeadline: input.returnDeadline, initLat: input.initLat, initLng: input.initLng,
    initPhoto: input.initPhoto!, allowedRadius: input.allowedRadius,
  })
  commit()
  return slot
}

export async function closeSlot(slotId: number): Promise<void> {
  await wait()
  sweep()
  const { slot, hasRentals } = await getSlotForEdit(slotId)
  if (isInUse(slotId)) throw new ApiError('SLOT_IN_USE', '目前有借車者使用中，需待歸還後才能結束開放')
  if (slot.status !== 'Open') throw new ApiError('SLOT_CLOSED', '此開放時段已結束')
  slot.status = hasRentals ? 'Closed' : 'Cancelled'
  commit()
}

export async function getClearanceAlerts(landmarkId: number): Promise<ClearanceAlert[]> {
  await wait(60)
  const db = getDb()
  const now = new Date()
  const limit = new Date(now.getTime() + 3 * 86400000)
  const lm = db.landmarks.find((l) => l.landmarkId === landmarkId)
  return db.schedules
    .filter((s) => s.landmarkId === landmarkId && s.status === 'Planned')
    .filter((s) => {
      const end = new Date(`${s.scheduledDate}T${s.endTime}:00`)
      const start = new Date(`${s.scheduledDate}T${s.startTime}:00`)
      return end > now && start < limit
    })
    .sort((a, b) => (`${a.scheduledDate}${a.startTime}` > `${b.scheduledDate}${b.startTime}` ? 1 : -1))
    .map((s) => ({ schedule: s, landmarkName: lm?.landmarkName ?? '' }))
}

/** 我的單車目前開放時段所在地標的淨空提醒（我的單車頁用） */
export async function listMyClearanceAlerts(): Promise<ClearanceAlert[]> {
  const bikes = await listMyBikes()
  const ids = [...new Set(bikes.filter((b) => b.activeLandmark).map((b) => b.activeLandmark!.landmarkId))]
  const all = await Promise.all(ids.map((id) => getClearanceAlerts(id)))
  return all.flat()
}

/* ---------------- YouBike ---------------- */

export async function listStations(): Promise<StationView[]> {
  await wait()
  const db = getDb()
  return db.stations.map((s) => {
    const snaps = db.history.filter((h) => h.sno === s.sno).sort((a, b) => (a.updateTime > b.updateTime ? 1 : -1))
    const latest = snaps[snaps.length - 1]
    const recent = snaps.slice(-5) // 近 2 小時（每 30 分鐘一筆）
    let moves = 0
    for (let i = 1; i < recent.length; i++) moves += Math.abs(recent[i].availableRentBikes - recent[i - 1].availableRentBikes)
    const spanH = Math.max(0.5, (recent.length - 1) * 0.5)
    return {
      ...s, availableRentBikes: latest.availableRentBikes, availableReturnBikes: latest.availableReturnBikes,
      updateTime: latest.updateTime, turnoverPerHour: Math.round((moves / spanH) * 4 * 10) / 10, // 30 分鐘一筆會低估，放大以貼近真實量級
    }
  })
}

/* ---------------- 檢舉 ---------------- */

function reportViewOf(r: Report): ReportView {
  const db = getDb()
  return {
    ...r,
    reporterName: db.users.find((u) => u.userId === r.reporterId)?.userName ?? r.reporterId,
    targetName: db.users.find((u) => u.userId === r.targetId)?.userName ?? r.targetId,
  }
}

export async function createReport(input: { targetId: string; rentalId: number | null; reportType: ReportType; evidencePhoto: string | null }): Promise<Report> {
  await wait()
  const me = requireMe()
  const db = getDb()
  const target = db.users.find((u) => u.userId.toLowerCase() === input.targetId.trim().toLowerCase() && u.role === 'User')
  if (!target) throw new ApiError('INVALID', '查無此被檢舉者學號')
  if (target.userId === me.userId) throw new ApiError('INVALID', '無法檢舉自己')
  const report: Report = {
    reportId: nextId('report'), reporterId: me.userId, targetId: target.userId, rentalId: input.rentalId, reportType: input.reportType,
    evidencePhoto: input.evidencePhoto, status: 'Pending', createdAt: new Date().toISOString(), resolvedAt: null,
  }
  db.reports.push(report)
  commit()
  return report
}

export async function listMyReports(): Promise<ReportView[]> {
  await wait()
  const me = requireMe()
  return getDb().reports.filter((r) => r.reporterId === me.userId).sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)).map(reportViewOf)
}

/* ---------------- 榮譽榜 ---------------- */

export async function getLeaderboard(kind: 'dept' | 'user'): Promise<LeaderRow[]> {
  await wait()
  const db = getDb()
  const rows: LeaderRow[] = []
  if (kind === 'user') {
    for (const u of db.users.filter((x) => x.role === 'User' && x.status === 'Active')) {
      const s = statsOf(u.userId)
      if (s.contributionTimes > 0) {
        rows.push({ id: u.userId, name: u.userName, sub: db.departments.find((d) => d.deptId === u.deptId)?.deptName ?? '', hours: s.contributionHours, times: s.contributionTimes })
      }
    }
  } else {
    for (const d of db.departments) {
      let hours = 0
      let times = 0
      for (const u of db.users.filter((x) => x.deptId === d.deptId && x.role === 'User')) {
        const s = statsOf(u.userId)
        hours += s.contributionHours
        times += s.contributionTimes
      }
      if (times > 0) rows.push({ id: d.deptId, name: d.deptName, sub: '', hours: Math.round(hours * 10) / 10, times })
    }
  }
  return rows.sort((a, b) => b.hours - a.hours)
}

/* ---------------- Admin ---------------- */

export async function adminListReports(): Promise<ReportView[]> {
  await wait()
  requireAdmin()
  return getDb().reports.slice().sort((a, b) => (a.status === b.status ? (b.createdAt > a.createdAt ? 1 : -1) : a.status === 'Pending' ? -1 : 1)).map(reportViewOf)
}

export async function adminResolveReport(reportId: number, result: 'Upheld' | 'Rejected'): Promise<void> {
  await wait()
  requireAdmin()
  const db = getDb()
  const r = db.reports.find((x) => x.reportId === reportId)
  if (!r) throw new ApiError('NOT_FOUND', '找不到此檢舉')
  if (r.status !== 'Pending') throw new ApiError('RESOLVED', '此檢舉已處理')
  r.status = result
  r.resolvedAt = new Date().toISOString()
  if (result === 'Upheld') {
    const t = db.users.find((u) => u.userId === r.targetId)
    if (t && t.role === 'User') t.status = 'Deleted' // 軟刪除（停權）
  }
  commit()
}

export async function adminListUsers(): Promise<AdminUserView[]> {
  await wait()
  requireAdmin()
  const db = getDb()
  return db.users.filter((u) => u.role === 'User').map((u) => ({
    ...profileOf(u.userId),
    borrowCount: db.rentals.filter((r) => r.borrowerId === u.userId).length,
    lendCount: db.rentals.filter((r) => bikeOfSlot(r.slotId).ownerId === u.userId).length,
    reportedCount: db.reports.filter((r) => r.targetId === u.userId).length,
  }))
}

export async function adminSuspendUser(userId: string): Promise<void> {
  await wait()
  requireAdmin()
  const u = getDb().users.find((x) => x.userId === userId)
  if (!u || u.role !== 'User') throw new ApiError('NOT_FOUND', '找不到此使用者')
  u.status = 'Deleted'
  commit()
}

export async function adminSaveLandmark(input: { landmarkId?: number; landmarkName: string; centerLat: number; centerLng: number }): Promise<Landmark> {
  await wait()
  requireAdmin()
  const db = getDb()
  const name = input.landmarkName.trim()
  if (!name) throw new ApiError('INVALID', '請輸入地標名稱')
  if (!inCampus(input.centerLat, input.centerLng)) throw new ApiError('INVALID', '地標須在台大校園範圍內')
  if (db.landmarks.some((l) => l.landmarkName === name && l.landmarkId !== input.landmarkId)) throw new ApiError('DUPLICATE', '地標名稱已存在')
  if (input.landmarkId) {
    const l = db.landmarks.find((x) => x.landmarkId === input.landmarkId)!
    Object.assign(l, { landmarkName: name, centerLat: input.centerLat, centerLng: input.centerLng })
    commit()
    return l
  }
  const l: Landmark = { landmarkId: nextId('landmark'), landmarkName: name, centerLat: input.centerLat, centerLng: input.centerLng, status: 'Active' }
  db.landmarks.push(l)
  commit()
  return l
}

export async function adminSetLandmarkStatus(landmarkId: number, status: 'Active' | 'Deleted'): Promise<void> {
  await wait()
  requireAdmin()
  const l = getDb().landmarks.find((x) => x.landmarkId === landmarkId)
  if (!l) throw new ApiError('NOT_FOUND', '找不到此地標')
  l.status = status
  commit()
}

export async function adminListSchedules(): Promise<(ClearanceSchedule & { landmarkName: string })[]> {
  await wait()
  requireAdmin()
  const db = getDb()
  return db.schedules
    .slice()
    .sort((a, b) => (`${b.scheduledDate}${b.startTime}` > `${a.scheduledDate}${a.startTime}` ? 1 : -1))
    .map((s) => ({ ...s, landmarkName: db.landmarks.find((l) => l.landmarkId === s.landmarkId)?.landmarkName ?? '' }))
}

export async function adminSaveSchedule(input: { scheduleId?: number; landmarkId: number; scheduledDate: string; startTime: string; endTime: string }): Promise<void> {
  await wait()
  requireAdmin()
  const db = getDb()
  if (!input.landmarkId || !input.scheduledDate || !input.startTime || !input.endTime) throw new ApiError('INVALID', '請填寫完整資料')
  if (input.startTime >= input.endTime) throw new ApiError('INVALID', '結束時間須晚於開始時間')
  if (input.scheduleId) {
    const s = db.schedules.find((x) => x.scheduleId === input.scheduleId)!
    Object.assign(s, input)
  } else {
    db.schedules.push({ scheduleId: nextId('schedule'), status: 'Planned', ...input } as ClearanceSchedule)
  }
  commit()
}

export async function adminSetScheduleStatus(scheduleId: number, status: ScheduleStatus): Promise<void> {
  await wait()
  requireAdmin()
  const s = getDb().schedules.find((x) => x.scheduleId === scheduleId)
  if (!s) throw new ApiError('NOT_FOUND', '找不到此排程')
  s.status = status
  commit()
}

/* ---------------- 開發用 ---------------- */

export async function devResetData(): Promise<void> {
  resetDb()
}



/* ---------------- 推薦停放地點：需求熱力格 ---------------- */

export interface ParkingCell {
  lat: number
  lng: number
  level: 1 | 2 | 3 | 4 // 需求階層（無需求的格子不回傳）
}
export interface ParkingSpot {
  lat: number
  lng: number
  name: string
  perHour: number // 平日此時段附近平均每小時被借幾次
  level: 0 | 1 | 2 | 3 | 4
  reason: string
}
export interface ParkingStation {
  sno: string
  name: string
  lat: number
  lng: number
  shortage: number // 此時段平日快照中沒有可借車輛的比例（0–1）
}
export interface ParkingDemand {
  hour: number
  cellMeters: number
  cells: ParkingCell[]
  top: ParkingSpot[] // 前三名（彼此相距 80 公尺以上）
  stations: ParkingStation[]
}

type Bump = [number, number, number] // 中心時刻、寬度（小時）、振幅
const PROFILES: Record<string, { base: number; bumps: Bump[]; why: string }> = {
  class: { base: 0.1, bumps: [[8.5, 0.6, 0.7], [10.2, 0.6, 0.8], [12.2, 0.6, 0.9], [15.2, 0.7, 0.8], [17.2, 0.6, 0.7]], why: '下課時多棟教學館同時放人' },
  meal: { base: 0.1, bumps: [[12.5, 0.9, 1], [18.5, 1, 0.8]], why: '午餐與晚餐時段人流多' },
  study: { base: 0.15, bumps: [[10, 1.2, 0.6], [14.5, 1.5, 0.7], [19.5, 1.8, 0.8]], why: '自習人潮進出' },
  commute: { base: 0.2, bumps: [[8, 0.8, 1], [12.2, 0.7, 0.7], [17.5, 1, 0.9], [21, 1, 0.5]], why: '通勤與下課後出站的人潮' },
}
const CELL_M = 14
const M_PER_LAT = 111000
const profileAt = (p: (typeof PROFILES)[string], h: number) => p.base + p.bumps.reduce((a, [c, w, m]) => a + m * Math.exp(-(((h - c) / w) ** 2) / 2), 0)
const profileOfLandmark = (name: string) => (/圖書館/.test(name) ? 'study' : /小福|餐|活動中心/.test(name) ? 'meal' : /校門|路口|捷運/.test(name) ? 'commute' : 'class')

interface DemandSource {
  name: string
  lat: number
  lng: number
  sigma: number
  weight: number
  profile: string
}
interface DemandGrid {
  cells: { lat: number; lng: number; k: number[] }[]
  sources: DemandSource[]
  max: number
}
let demandGrid: DemandGrid | null = null
const demandCache = new Map<number, ParkingDemand>()

async function buildDemandGrid(): Promise<DemandGrid> {
  if (demandGrid) return demandGrid
  const db = getDb()
  const sources: DemandSource[] = db.landmarks
    .filter((l) => l.status === 'Active')
    .map((l) => ({ name: l.landmarkName, lat: l.centerLat, lng: l.centerLng, sigma: 40, weight: 1, profile: profileOfLandmark(l.landmarkName) }))
  // 站點車少的地方需求更強（借不到 YouBike 的人會找共享車）
  for (const st of await listStations()) {
    const lack = st.capacity > 0 ? 1 - st.availableRentBikes / st.capacity : 0
    sources.push({ name: st.sna.replace(/^YouBike2\.0_/, ''), lat: st.latitude, lng: st.longitude, sigma: 30, weight: 0.5 * lack, profile: 'commute' })
  }
  const b = { south: 25.0105, north: 25.0245, west: 121.5325, east: 121.5475 }
  const dLat = CELL_M / M_PER_LAT
  const midLat = (b.south + b.north) / 2
  const dLng = CELL_M / (M_PER_LAT * Math.cos((midLat * Math.PI) / 180))
  const cells: DemandGrid['cells'] = []
  for (let lat = b.south + dLat / 2; lat < b.north; lat += dLat) {
    for (let lng = b.west + dLng / 2; lng < b.east; lng += dLng) {
      const k = sources.map((s) => {
        const dy = (lat - s.lat) * M_PER_LAT
        const dx = (lng - s.lng) * M_PER_LAT * Math.cos((lat * Math.PI) / 180)
        return Math.exp(-(dx * dx + dy * dy) / (2 * s.sigma * s.sigma))
      })
      if (k.some((v) => v > 0.05)) cells.push({ lat, lng, k })
    }
  }
  const grid: DemandGrid = { cells, sources, max: 0 }
  for (let h = 7; h <= 22; h += 0.5) for (const c of cells) grid.max = Math.max(grid.max, rawScore(grid, c.k, h))
  demandGrid = grid
  return grid
}
function rawScore(g: DemandGrid, k: number[], h: number) {
  let v = 0
  for (let i = 0; i < k.length; i++) v += g.sources[i].weight * profileAt(PROFILES[g.sources[i].profile], h) * k[i]
  return v
}
function describe(g: DemandGrid, k: number[], h: number): { name: string; lv: 0 | 1 | 2 | 3 | 4; perHour: number; reason: string } {
  const nm = Math.min(1, rawScore(g, k, h) / g.max)
  const lv = (nm < 0.16 ? 0 : nm < 0.32 ? 1 : nm < 0.52 ? 2 : nm < 0.76 ? 3 : 4) as 0 | 1 | 2 | 3 | 4
  let bi = 0
  let bv = 0
  k.forEach((v, i) => {
    const c = g.sources[i].weight * profileAt(PROFILES[g.sources[i].profile], h) * v
    if (c > bv) {
      bv = c
      bi = i
    }
  })
  const src = g.sources[bi]
  return {
    name: lv === 0 ? '人流較少的位置' : `${src.name}附近`,
    lv,
    perHour: Math.round(nm * 30) / 10,
    reason: lv === 0 ? '附近很少人借車，較不容易被借走' : PROFILES[src.profile].why,
  }
}

/** 指定時刻（0–24，半小時為單位）的需求熱力格與前三名，只回傳有需求的格子。 */
export async function getParkingDemand(hour: number): Promise<ParkingDemand> {
  await wait(60)
  const h = Math.min(22, Math.max(7, Math.round(hour * 2) / 2))
  const hit = demandCache.get(h)
  if (hit) return hit
  const g = await buildDemandGrid()
  const scored = g.cells.map((c) => ({ c, d: describe(g, c.k, h), sc: rawScore(g, c.k, h) })).filter((x) => x.d.lv > 0)
  const top: ParkingSpot[] = []
  const picked: { lat: number; lng: number }[] = []
  for (const x of scored.slice().sort((a, b) => b.sc - a.sc)) {
    if (top.length >= 3) break
    const near = picked.some((p) => Math.hypot((p.lat - x.c.lat) * M_PER_LAT, (p.lng - x.c.lng) * M_PER_LAT * Math.cos((x.c.lat * Math.PI) / 180)) <= 80)
    if (near) continue
    picked.push(x.c)
    top.push({ lat: x.c.lat, lng: x.c.lng, name: x.d.name, perHour: x.d.perHour, level: x.d.lv, reason: x.d.reason })
  }
  const out: ParkingDemand = { hour: h, cellMeters: CELL_M, cells: scored.map((x) => ({ lat: x.c.lat, lng: x.c.lng, level: x.d.lv as 1 | 2 | 3 | 4 })), top, stations: [] }
  demandCache.set(h, out)
  return out
}

/** 任一位置在指定時刻的需求評估（點選地圖任意處放置位置時使用）。 */
export async function getParkingScore(hour: number, lat: number, lng: number): Promise<ParkingSpot> {
  await wait(30)
  const h = Math.min(22, Math.max(7, Math.round(hour * 2) / 2))
  const g = await buildDemandGrid()
  const k = g.sources.map((s) => {
    const dy = (lat - s.lat) * M_PER_LAT
    const dx = (lng - s.lng) * M_PER_LAT * Math.cos((lat * Math.PI) / 180)
    return Math.exp(-(dx * dx + dy * dy) / (2 * s.sigma * s.sigma))
  })
  const d = describe(g, k, h)
  return { lat, lng, name: d.name, perHour: d.perHour, level: d.lv, reason: d.reason }
}

/* ---------------- 借車搜尋紀錄（對應 NoSQL 場景） ---------------- */

const RECENT_KEY = 'ntu-bike-recent-search'
const recentKey = () => `${RECENT_KEY}:${sessionUserId() ?? 'guest'}`

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey()) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** 最近的搜尋關鍵字（新到舊，最多 5 筆）。真實系統存於 NoSQL 的搜尋紀錄集合。 */
export async function listRecentSearches(): Promise<string[]> {
  await wait(40)
  return readRecent()
}

export async function addRecentSearch(q: string): Promise<void> {
  const v = q.trim()
  if (!v) return
  try {
    localStorage.setItem(recentKey(), JSON.stringify([v, ...readRecent().filter((x) => x !== v)].slice(0, 5)))
  } catch {
    /* ignore */
  }
}

export async function clearRecentSearches(): Promise<void> {
  try {
    localStorage.removeItem(recentKey())
  } catch {
    /* ignore */
  }
}

export { bikeTitle }
