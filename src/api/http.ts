// 真實後端實作：與 impl.ts（mock）函式簽章相同，以 fetch 呼叫 /api（開發時由 Vite proxy 轉到後端）。
// 商業規則由後端驗證；此處只負責呼叫、錯誤轉換與型別對應。
import type {
  AdminUserView, AvailableSlot, Bike, BikeStatus, BikeView, ClearanceAlert, ClearanceSchedule, Department, LeaderRow, Landmark,
  Rating, Rental, RentalView, Report, ReportType, ReportView, ReviewItem, ScheduleStatus, SlotView, StationView, UserProfile,
} from '../types'
import { ApiError, bikeTitle } from './impl'
import type { LatLng, ParkingDemand, ParkingSpot, SlotInput } from './impl'

const BASE = import.meta.env.VITE_API_BASE ?? '/api'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(BASE + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('NETWORK', '無法連線至伺服器，請確認網路後再試')
  }
  const text = await response.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!response.ok) {
    const err = (data ?? {}) as { code?: string; message?: string; data?: Record<string, unknown> }
    throw new ApiError(err.code ?? 'INTERNAL', err.message ?? '系統暫時無法處理請求', err.data)
  }
  return data as T
}

const query = (params: Record<string, string | number | undefined | null>) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}
const position = (pos?: LatLng) => query({ lat: pos?.lat, lng: pos?.lng })

/* ---------------- 認證 ---------------- */

export async function login(userId: string, password: string): Promise<UserProfile> {
  return call<UserProfile>('POST', '/auth/login', { userId, password })
}

export async function register(input: { userId: string; userName: string; deptId: string; password: string }): Promise<UserProfile> {
  return call<UserProfile>('POST', '/auth/register', input)
}

export async function logout(): Promise<void> {
  await call<null>('POST', '/auth/logout', {})
}

export async function getSessionUser(): Promise<UserProfile | null> {
  return call<UserProfile | null>('GET', '/auth/session')
}

export const listDepartments = () => call<Department[]>('GET', '/departments')
export const getProfile = (userId: string) => call<UserProfile>('GET', `/users/${encodeURIComponent(userId)}`)

export async function lookupUserName(userId: string): Promise<string | null> {
  try {
    return await call<string | null>('GET', `/lookup/user-name${query({ userId })}`)
  } catch {
    return null
  }
}

/* ---------------- 借車者 ---------------- */

export const listLandmarks = (includeDeleted = false) => call<Landmark[]>('GET', `/landmarks${query({ includeDeleted: includeDeleted ? 1 : undefined })}`)
export const listOpenSlots = (pos?: LatLng) => call<SlotView[]>('GET', `/slots${position(pos)}`)
export const getSlotView = (slotId: number, pos?: LatLng) => call<SlotView>('GET', `/slots/${slotId}${position(pos)}`)
export const borrowSlot = (slotId: number) => call<Rental>('POST', `/slots/${slotId}/borrow`, {})
export const getActiveRental = () => call<RentalView | null>('GET', '/rentals/active')
export const getRentalView = (rentalId: number) => call<RentalView>('GET', `/rentals/${rentalId}`)
export const getLockPassword = (rentalId: number) => call<string>('GET', `/rentals/${rentalId}/lock-password`)
export const returnRental = (rentalId: number, input: { lat: number; lng: number; photo: string | null }) =>
  call<Rental>('POST', `/rentals/${rentalId}/return`, { lat: input.lat, lng: input.lng, photo: input.photo ?? '' })
export const listMyRentals = (as: 'borrower' | 'owner') => call<RentalView[]>('GET', `/rentals${query({ as })}`)
export const rateRental = (rentalId: number, score: number, comment: string) => call<Rating>('POST', `/rentals/${rentalId}/ratings`, { score, comment })
export const listReviews = (userId: string, as: 'Owner' | 'Borrower') => call<ReviewItem[]>('GET', `/users/${encodeURIComponent(userId)}/reviews${query({ as })}`)

/* ---------------- 車主 ---------------- */

export const listMyBikes = () => call<BikeView[]>('GET', '/bikes')
export const getBikeDetail = (bikeId: number) => call<{ view: BikeView; history: RentalView[]; slotHasRentals: boolean }>('GET', `/bikes/${bikeId}`)
export const createBike = (input: { features: string[]; lockPassword: string }) => call<Bike>('POST', '/bikes', input)
export const updateBike = (bikeId: number, patch: { lockPassword?: string; status?: BikeStatus; features?: string[] }) => call<Bike>('PATCH', `/bikes/${bikeId}`, patch)
export const createSlot = (input: SlotInput & { bikeId: number }) => call<AvailableSlot>('POST', '/slots', input)
export const getSlotForEdit = (slotId: number) => call<{ slot: AvailableSlot; bike: Bike; hasRentals: boolean }>('GET', `/slots/${slotId}/edit`)
export const updateSlot = (slotId: number, input: SlotInput) => call<AvailableSlot>('PATCH', `/slots/${slotId}`, input)
export const closeSlot = async (slotId: number): Promise<void> => {
  await call<null>('POST', `/slots/${slotId}/close`, {})
}
export const getClearanceAlerts = (landmarkId: number) => call<ClearanceAlert[]>('GET', `/landmarks/${landmarkId}/clearance-alerts`)
export const listMyClearanceAlerts = () => call<ClearanceAlert[]>('GET', '/clearance-alerts')

/* ---------------- YouBike、檢舉、榜單 ---------------- */

export const listStations = () => call<StationView[]>('GET', '/stations')
export const createReport = (input: { targetId: string; rentalId: number | null; reportType: ReportType; evidencePhoto: string | null }) => call<Report>('POST', '/reports', input)
export const listMyReports = () => call<ReportView[]>('GET', '/reports')
export const getLeaderboard = (kind: 'dept' | 'user') => call<LeaderRow[]>('GET', `/leaderboard${query({ kind })}`)

/* ---------------- Admin ---------------- */

export const adminListReports = () => call<ReportView[]>('GET', '/admin/reports')
export const adminResolveReport = async (reportId: number, result: 'Upheld' | 'Rejected'): Promise<void> => {
  await call<null>('POST', `/admin/reports/${reportId}/resolve`, { result })
}
export const adminListUsers = () => call<AdminUserView[]>('GET', '/admin/users')
export const adminSuspendUser = async (userId: string): Promise<void> => {
  await call<null>('POST', `/admin/users/${encodeURIComponent(userId)}/suspend`, {})
}
export const adminSaveLandmark = (input: { landmarkId?: number; landmarkName: string; centerLat: number; centerLng: number }) => call<Landmark>('POST', '/admin/landmarks', input)
export const adminSetLandmarkStatus = async (landmarkId: number, status: 'Active' | 'Deleted'): Promise<void> => {
  await call<null>('POST', `/admin/landmarks/${landmarkId}/status`, { status })
}
export const adminListSchedules = () => call<(ClearanceSchedule & { landmarkName: string })[]>('GET', '/admin/schedules')
export const adminSaveSchedule = async (input: { scheduleId?: number; landmarkId: number; scheduledDate: string; startTime: string; endTime: string }): Promise<void> => {
  await call<null>('POST', '/admin/schedules', input)
}
export const adminSetScheduleStatus = async (scheduleId: number, status: ScheduleStatus): Promise<void> => {
  await call<null>('POST', `/admin/schedules/${scheduleId}/status`, { status })
}

/* ---------------- 開發用 ---------------- */

export async function devResetData(): Promise<void> {
  throw new ApiError('UNSUPPORTED', '已連線至真實後端，請改用 npm run db:load 重置資料')
}

/* ---------------- 搜尋紀錄（後端 MongoDB） ---------------- */

export const listRecentSearches = () => call<string[]>('GET', '/searches').catch(() => [] as string[])
export const addRecentSearch = async (q: string): Promise<void> => {
  if (!q.trim()) return
  await call<null>('POST', '/searches', { q }).catch(() => undefined)
}
export const clearRecentSearches = async (): Promise<void> => {
  await call<null>('DELETE', '/searches').catch(() => undefined)
}

/* ---------------- 建議停放地點（後端由歷史租借與時段統計） ---------------- */

export const getParkingDemand = (hour: number) => call<ParkingDemand>('GET', `/parking/demand${query({ hour })}`)
export const getParkingScore = (hour: number, lat: number, lng: number) => call<ParkingSpot>('GET', `/parking/score${query({ hour, lat, lng })}`)

export { ApiError, bikeTitle }
