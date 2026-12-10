// 公開的 API 入口：包裝 impl.ts，回傳值一律複製，行為等同真實 API（呼叫端拿到的是快照，不會被後續操作即時改動）。
import * as mock from './impl'
import * as http from './http'

export const usingBackend = import.meta.env.VITE_API !== 'mock'
const impl: typeof mock = usingBackend ? http : mock

export { ApiError, bikeTitle } from './impl'
export type { LatLng, SlotInput, ParkingCell, ParkingDemand, ParkingSpot, ParkingStation } from './impl'

export const login: typeof impl.login = ((...a: Parameters<typeof impl.login>) => impl.login(...a).then((r) => structuredClone(r))) as typeof impl.login
export const register: typeof impl.register = ((...a: Parameters<typeof impl.register>) => impl.register(...a).then((r) => structuredClone(r))) as typeof impl.register
export const logout: typeof impl.logout = ((...a: Parameters<typeof impl.logout>) => impl.logout(...a).then((r) => structuredClone(r))) as typeof impl.logout
export const getServerTime: typeof impl.getServerTime = ((...a: Parameters<typeof impl.getServerTime>) => impl.getServerTime(...a).then((r) => structuredClone(r))) as typeof impl.getServerTime
export const getSessionUser: typeof impl.getSessionUser = ((...a: Parameters<typeof impl.getSessionUser>) => impl.getSessionUser(...a).then((r) => structuredClone(r))) as typeof impl.getSessionUser
export const listDepartments: typeof impl.listDepartments = ((...a: Parameters<typeof impl.listDepartments>) => impl.listDepartments(...a).then((r) => structuredClone(r))) as typeof impl.listDepartments
export const getProfile: typeof impl.getProfile = ((...a: Parameters<typeof impl.getProfile>) => impl.getProfile(...a).then((r) => structuredClone(r))) as typeof impl.getProfile
export const lookupUserName: typeof impl.lookupUserName = ((...a: Parameters<typeof impl.lookupUserName>) => impl.lookupUserName(...a).then((r) => structuredClone(r))) as typeof impl.lookupUserName
export const listLandmarks: typeof impl.listLandmarks = ((...a: Parameters<typeof impl.listLandmarks>) => impl.listLandmarks(...a).then((r) => structuredClone(r))) as typeof impl.listLandmarks
export const listOpenSlots: typeof impl.listOpenSlots = ((...a: Parameters<typeof impl.listOpenSlots>) => impl.listOpenSlots(...a).then((r) => structuredClone(r))) as typeof impl.listOpenSlots
export const getSlotView: typeof impl.getSlotView = ((...a: Parameters<typeof impl.getSlotView>) => impl.getSlotView(...a).then((r) => structuredClone(r))) as typeof impl.getSlotView
export const borrowSlot: typeof impl.borrowSlot = ((...a: Parameters<typeof impl.borrowSlot>) => impl.borrowSlot(...a).then((r) => structuredClone(r))) as typeof impl.borrowSlot
export const getActiveRental: typeof impl.getActiveRental = ((...a: Parameters<typeof impl.getActiveRental>) => impl.getActiveRental(...a).then((r) => structuredClone(r))) as typeof impl.getActiveRental
export const getRentalView: typeof impl.getRentalView = ((...a: Parameters<typeof impl.getRentalView>) => impl.getRentalView(...a).then((r) => structuredClone(r))) as typeof impl.getRentalView
export const getLockPassword: typeof impl.getLockPassword = ((...a: Parameters<typeof impl.getLockPassword>) => impl.getLockPassword(...a).then((r) => structuredClone(r))) as typeof impl.getLockPassword
export const returnRental: typeof impl.returnRental = ((...a: Parameters<typeof impl.returnRental>) => impl.returnRental(...a).then((r) => structuredClone(r))) as typeof impl.returnRental
export const listMyRentals: typeof impl.listMyRentals = ((...a: Parameters<typeof impl.listMyRentals>) => impl.listMyRentals(...a).then((r) => structuredClone(r))) as typeof impl.listMyRentals
export const rateRental: typeof impl.rateRental = ((...a: Parameters<typeof impl.rateRental>) => impl.rateRental(...a).then((r) => structuredClone(r))) as typeof impl.rateRental
export const listReviews: typeof impl.listReviews = ((...a: Parameters<typeof impl.listReviews>) => impl.listReviews(...a).then((r) => structuredClone(r))) as typeof impl.listReviews
export const listMyBikes: typeof impl.listMyBikes = ((...a: Parameters<typeof impl.listMyBikes>) => impl.listMyBikes(...a).then((r) => structuredClone(r))) as typeof impl.listMyBikes
export const getBikeDetail: typeof impl.getBikeDetail = ((...a: Parameters<typeof impl.getBikeDetail>) => impl.getBikeDetail(...a).then((r) => structuredClone(r))) as typeof impl.getBikeDetail
export const createBike: typeof impl.createBike = ((...a: Parameters<typeof impl.createBike>) => impl.createBike(...a).then((r) => structuredClone(r))) as typeof impl.createBike
export const updateBike: typeof impl.updateBike = ((...a: Parameters<typeof impl.updateBike>) => impl.updateBike(...a).then((r) => structuredClone(r))) as typeof impl.updateBike
export const createSlot: typeof impl.createSlot = ((...a: Parameters<typeof impl.createSlot>) => impl.createSlot(...a).then((r) => structuredClone(r))) as typeof impl.createSlot
export const getSlotForEdit: typeof impl.getSlotForEdit = ((...a: Parameters<typeof impl.getSlotForEdit>) => impl.getSlotForEdit(...a).then((r) => structuredClone(r))) as typeof impl.getSlotForEdit
export const updateSlot: typeof impl.updateSlot = ((...a: Parameters<typeof impl.updateSlot>) => impl.updateSlot(...a).then((r) => structuredClone(r))) as typeof impl.updateSlot
export const closeSlot: typeof impl.closeSlot = ((...a: Parameters<typeof impl.closeSlot>) => impl.closeSlot(...a).then((r) => structuredClone(r))) as typeof impl.closeSlot
export const getClearanceAlerts: typeof impl.getClearanceAlerts = ((...a: Parameters<typeof impl.getClearanceAlerts>) => impl.getClearanceAlerts(...a).then((r) => structuredClone(r))) as typeof impl.getClearanceAlerts
export const listMyClearanceAlerts: typeof impl.listMyClearanceAlerts = ((...a: Parameters<typeof impl.listMyClearanceAlerts>) => impl.listMyClearanceAlerts(...a).then((r) => structuredClone(r))) as typeof impl.listMyClearanceAlerts
export const listStations: typeof impl.listStations = ((...a: Parameters<typeof impl.listStations>) => impl.listStations(...a).then((r) => structuredClone(r))) as typeof impl.listStations
export const createReport: typeof impl.createReport = ((...a: Parameters<typeof impl.createReport>) => impl.createReport(...a).then((r) => structuredClone(r))) as typeof impl.createReport
export const listMyReports: typeof impl.listMyReports = ((...a: Parameters<typeof impl.listMyReports>) => impl.listMyReports(...a).then((r) => structuredClone(r))) as typeof impl.listMyReports
export const getLeaderboard: typeof impl.getLeaderboard = ((...a: Parameters<typeof impl.getLeaderboard>) => impl.getLeaderboard(...a).then((r) => structuredClone(r))) as typeof impl.getLeaderboard
export const adminListReports: typeof impl.adminListReports = ((...a: Parameters<typeof impl.adminListReports>) => impl.adminListReports(...a).then((r) => structuredClone(r))) as typeof impl.adminListReports
export const adminResolveReport: typeof impl.adminResolveReport = ((...a: Parameters<typeof impl.adminResolveReport>) => impl.adminResolveReport(...a).then((r) => structuredClone(r))) as typeof impl.adminResolveReport
export const adminListUsers: typeof impl.adminListUsers = ((...a: Parameters<typeof impl.adminListUsers>) => impl.adminListUsers(...a).then((r) => structuredClone(r))) as typeof impl.adminListUsers
export const adminSuspendUser: typeof impl.adminSuspendUser = ((...a: Parameters<typeof impl.adminSuspendUser>) => impl.adminSuspendUser(...a).then((r) => structuredClone(r))) as typeof impl.adminSuspendUser
export const adminSaveLandmark: typeof impl.adminSaveLandmark = ((...a: Parameters<typeof impl.adminSaveLandmark>) => impl.adminSaveLandmark(...a).then((r) => structuredClone(r))) as typeof impl.adminSaveLandmark
export const adminSetLandmarkStatus: typeof impl.adminSetLandmarkStatus = ((...a: Parameters<typeof impl.adminSetLandmarkStatus>) => impl.adminSetLandmarkStatus(...a).then((r) => structuredClone(r))) as typeof impl.adminSetLandmarkStatus
export const adminListSchedules: typeof impl.adminListSchedules = ((...a: Parameters<typeof impl.adminListSchedules>) => impl.adminListSchedules(...a).then((r) => structuredClone(r))) as typeof impl.adminListSchedules
export const adminSaveSchedule: typeof impl.adminSaveSchedule = ((...a: Parameters<typeof impl.adminSaveSchedule>) => impl.adminSaveSchedule(...a).then((r) => structuredClone(r))) as typeof impl.adminSaveSchedule
export const adminSetScheduleStatus: typeof impl.adminSetScheduleStatus = ((...a: Parameters<typeof impl.adminSetScheduleStatus>) => impl.adminSetScheduleStatus(...a).then((r) => structuredClone(r))) as typeof impl.adminSetScheduleStatus
export const devResetData: typeof impl.devResetData = ((...a: Parameters<typeof impl.devResetData>) => impl.devResetData(...a).then((r) => structuredClone(r))) as typeof impl.devResetData
export const listRecentSearches: typeof impl.listRecentSearches = ((...a: Parameters<typeof impl.listRecentSearches>) => impl.listRecentSearches(...a).then((r) => structuredClone(r))) as typeof impl.listRecentSearches
export const addRecentSearch: typeof impl.addRecentSearch = ((...a: Parameters<typeof impl.addRecentSearch>) => impl.addRecentSearch(...a).then((r) => structuredClone(r))) as typeof impl.addRecentSearch
export const clearRecentSearches: typeof impl.clearRecentSearches = ((...a: Parameters<typeof impl.clearRecentSearches>) => impl.clearRecentSearches(...a).then((r) => structuredClone(r))) as typeof impl.clearRecentSearches
export const getParkingDemand: typeof impl.getParkingDemand = ((...a: Parameters<typeof impl.getParkingDemand>) => impl.getParkingDemand(...a).then((r) => structuredClone(r))) as typeof impl.getParkingDemand
export const getParkingScore: typeof impl.getParkingScore = ((...a: Parameters<typeof impl.getParkingScore>) => impl.getParkingScore(...a).then((r) => structuredClone(r))) as typeof impl.getParkingScore
