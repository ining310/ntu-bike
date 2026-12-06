export const OPEN_HOUR = 7
export const CLOSE_HOUR = 22
export const CREDIT_THRESHOLD = 3.5 // 借車者評價低於此分數暫停借車資格
export const TURNOVER_FAST = 30 // 換車率（輛／時）門檻，依 TDX 真實快照的分佈訂定
export const TURNOVER_MID = 12
export const MIN_RADIUS = 10
export const MAX_RADIUS = 500
export const DEFAULT_RADIUS = 50

export const CAMPUS_CENTER = { lat: 25.0173, lng: 121.5398 }
export const CAMPUS_BOUNDS = { south: 25.0105, north: 25.0245, west: 121.5325, east: 121.5475 }

export const FEATURE_PRESETS = ['黑色', '白色', '灰色', '藍色', '紅色', '公路車', '登山車', '淑女車', '折疊車', '前置物籃', '貼紙', '後座']

export const REPORT_TYPE_LABEL: Record<string, string> = {
  Abandoned: '亂停遭拖吊',
  Vandalism: '惡意破壞',
  Password_Leak: '密碼外流',
  Other: '其他',
}
