// 型別依計畫書資料字典（ref/DB115-1_project_proposal.pdf §2.3），欄位名稱轉為 camelCase。
// 日期時間一律為 ISO 字串。

export type Role = 'User' | 'Admin'
export type UserStatus = 'Active' | 'Deleted'
export type BikeStatus = 'Available' | 'Maintenance' | 'Removed'
export type LandmarkStatus = 'Active' | 'Deleted'
export type ScheduleStatus = 'Planned' | 'Completed' | 'Cancelled'
export type SlotStatus = 'Open' | 'Closed' | 'Cancelled' | 'Unreturned'
export type RentalStatus = 'Ongoing' | 'Returned' | 'Overdue'
export type RaterRole = 'Owner' | 'Borrower'
export type ReportType = 'Abandoned' | 'Vandalism' | 'Password_Leak' | 'Other'
export type ReportStatus = 'Pending' | 'Upheld' | 'Rejected'

export interface Department {
  deptId: string
  deptName: string
}

export interface User {
  userId: string
  userName: string
  deptId: string
  role: Role
  status: UserStatus
}

export interface Bike {
  bikeId: number
  ownerId: string
  lockPassword: string // 實際系統以加密儲存（Lock_Password_Encrypted），借用成功後才顯示
  lockPasswordUpdatedAt: string
  status: BikeStatus
  features: string[] // BIKE_FEATURE
}

export interface Landmark {
  landmarkId: number
  landmarkName: string
  centerLat: number
  centerLng: number
  status: LandmarkStatus
}

export interface ClearanceSchedule {
  scheduleId: number
  landmarkId: number
  scheduledDate: string // YYYY-MM-DD
  startTime: string // HH:mm
  endTime: string // HH:mm
  status: ScheduleStatus
}

export interface AvailableSlot {
  slotId: number
  bikeId: number
  landmarkId: number
  openAt: string
  returnDeadline: string
  initLat: number
  initLng: number
  initPhoto: string
  allowedRadius: number
  status: SlotStatus
}

export interface Rental {
  rentalId: number
  borrowerId: string
  slotId: number
  startAt: string
  actualReturnAt: string | null
  returnLat: number | null
  returnLng: number | null
  returnPhoto: string | null
  status: RentalStatus
}

export interface Rating {
  rentalId: number
  raterRole: RaterRole
  score: number
  comment: string
  ratedAt: string
}

export interface Report {
  reportId: number
  reporterId: string
  targetId: string
  rentalId: number | null
  reportType: ReportType
  evidencePhoto: string | null
  status: ReportStatus
  createdAt: string
  resolvedAt: string | null
}

export interface YbikeStation {
  sno: string
  sna: string
  capacity: number
  latitude: number
  longitude: number
}

export interface YbikeHistory {
  sno: string
  updateTime: string
  availableRentBikes: number
  availableReturnBikes: number
}

/* ---------- API 回傳的組合檢視（衍生值由後端聚合） ---------- */

export interface UserStats {
  avgOwnerScore: number | null
  ownerRatingCount: number
  avgBorrowerScore: number | null
  borrowerRatingCount: number
  contributionTimes: number
  contributionHours: number
}

export interface UserProfile extends User {
  deptName: string
  stats: UserStats
}

export interface LastReturn {
  photo: string
  lat: number
  lng: number
  at: string
  byInitial: boolean // true 表示尚無借用紀錄，為車主初始停放資訊
}

export interface SlotView {
  slot: AvailableSlot
  bike: Bike
  landmark: Landmark
  owner: UserProfile
  distanceM: number | null
  inUse: boolean
}

export interface RentalView {
  rental: Rental
  slot: AvailableSlot
  bike: Bike
  landmark: Landmark
  owner: UserProfile
  borrower: UserProfile
  ownerRating: Rating | null // 車主對借車者的評價
  borrowerRating: Rating | null // 借車者對車主的評價
  lastReturn: LastReturn | null
}

export interface BikeView {
  bike: Bike
  activeSlot: AvailableSlot | null
  activeLandmark: Landmark | null
  activeRental: Rental | null
  borrowCount: number // 這台單車累計被借次數
  avgScore: number | null // 借車者對這台單車的平均評分，尚無評價為 null
}

export interface ReviewItem {
  rating: Rating
  raterName: string
  raterDept: string
  bikeTitle: string
}

export interface StationView extends YbikeStation {
  availableRentBikes: number
  availableReturnBikes: number
  updateTime: string
  turnoverPerHour: number // 衍生值：依歷史快照聚合
}

export interface ReportView extends Report {
  reporterName: string
  targetName: string
}

export interface AdminUserView extends UserProfile {
  borrowCount: number
  lendCount: number
  reportedCount: number
}

export interface LeaderRow {
  id: string
  name: string
  sub: string
  hours: number
  times: number
}

export interface ClearanceAlert {
  schedule: ClearanceSchedule
  landmarkName: string
}
