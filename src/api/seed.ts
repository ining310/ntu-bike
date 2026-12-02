import type { DB } from './store'
import type {
  AvailableSlot, Bike, ClearanceSchedule, Landmark, Rating, Rental, Report, User, YbikeHistory, YbikeStation,
} from '../types'
import { placeholderPhoto } from '../lib/photo'
import { toDateInput } from '../lib/format'

function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const NOW = () => Date.now()
const at = (offsetMin: number) => new Date(NOW() + offsetMin * 60000).toISOString()

export const DEMO_PASSWORD = 'demo1234'

export function buildSeed(day: string): DB {
  const rand = rng(20261121)
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)]

  const departments = [
    ['CSIE', '資訊工程學系'], ['ME', '機械工程學系'], ['EE', '電機工程學系'], ['FOR', '森林環境暨資源學系'],
    ['ECON', '經濟學系'], ['PSY', '心理學系'], ['CIE', '土木工程學系'], ['FL', '外國語文學系'],
  ].map(([deptId, deptName]) => ({ deptId, deptName }))

  const names: [string, string, string][] = [
    ['B12901001', '王小明', 'CSIE'], ['B12902002', '林雅婷', 'ME'], ['B11901003', '陳柏宇', 'EE'],
    ['B12305004', '張怡君', 'FOR'], ['B11303005', '李承翰', 'ECON'], ['B12207006', '黃詩涵', 'PSY'],
    ['B11501007', '吳冠廷', 'CIE'], ['B12102008', '劉宇軒', 'FL'], ['B11902009', '蔡佩珊', 'CSIE'],
    ['B12901010', '鄭家豪', 'EE'], ['B11305011', '許惠婷', 'ECON'], ['B12202012', '謝宗翰', 'ME'],
    ['B12207013', '楊曉涵', 'PSY'], ['B11501014', '周立安', 'CIE'],
  ]
  const users: User[] = names.map(([userId, userName, deptId]) => ({ userId, userName, deptId, role: 'User', status: 'Active' }))
  users.push({ userId: 'admin01', userName: '業務經營者', deptId: 'CSIE', role: 'Admin', status: 'Active' })
  const passwords: Record<string, string> = {}
  users.forEach((u) => (passwords[u.userId] = DEMO_PASSWORD))

  // 示意座標，非精確位置
  const landmarks: Landmark[] = [
    ['總圖書館', 25.01745, 121.5407], ['校門口', 25.0156, 121.53975], ['學生活動中心', 25.0186, 121.5387],
    ['醉月湖', 25.019, 121.5418], ['小福樓', 25.0185, 121.5374], ['體育館', 25.0215, 121.5378],
    ['普通大樓', 25.0172, 121.5416], ['資訊大樓', 25.0198, 121.5428], ['第二學生活動中心', 25.0168, 121.5385],
    ['舟山路口', 25.0205, 121.5398],
  ].map(([landmarkName, centerLat, centerLng], i) => ({
    landmarkId: i + 1, landmarkName: landmarkName as string, centerLat: centerLat as number, centerLng: centerLng as number, status: 'Active' as const,
  }))
  const lm = (id: number) => landmarks.find((l) => l.landmarkId === id)!

  const featureSets = [
    ['灰色', '公路車', '貼紙'], ['白色', '折疊車'], ['黑色', '登山車', '前置物籃'], ['藍色', '淑女車', '前置物籃'],
    ['紅色', '公路車'], ['黑色', '折疊車', '後座'], ['白色', '淑女車'], ['灰色', '登山車'],
    ['藍色', '公路車', '貼紙'], ['黑色', '淑女車', '後座'], ['紅色', '折疊車'], ['白色', '登山車', '前置物籃'],
  ]
  const ownerIds = [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => users[i].userId)
  const bikes: Bike[] = featureSets.map((features, i) => ({
    bikeId: i + 1, ownerId: ownerIds[i], lockPassword: String(1000 + Math.floor(rand() * 9000)),
    lockPasswordUpdatedAt: at(-60 * 24 * (3 + i)), status: 'Available', features,
  }))

  const slots: AvailableSlot[] = []
  const rentals: Rental[] = []
  const ratings: Rating[] = []
  let slotSeq = 0
  let rentalSeq = 0

  const jitter = () => (rand() - 0.5) * 0.0006
  const mkSlot = (bike: Bike, landmarkId: number, openOffMin: number, deadlineOffMin: number, status: AvailableSlot['status'], radius = 50): AvailableSlot => {
    const l = lm(landmarkId)
    const s: AvailableSlot = {
      slotId: ++slotSeq, bikeId: bike.bikeId, landmarkId, openAt: at(openOffMin), returnDeadline: at(deadlineOffMin),
      initLat: l.centerLat + jitter(), initLng: l.centerLng + jitter(),
      initPhoto: placeholderPhoto(bike.bikeId * 7 + slotSeq, l.landmarkName), allowedRadius: radius, status,
    }
    slots.push(s)
    return s
  }

  const comments = {
    toOwner: ['車況很好，煞車靈敏。', '還車範圍標示清楚，一次就通過定位驗證。', '照片很清楚，很快就找到車。', '大鎖密碼正確，借用順利。', '座墊高度剛好，騎起來舒適。', '輪胎氣有點不足，其餘都正常。'],
    toBorrower: ['準時歸還，溝通順利。', '停放位置正確，照片清楚。', '使用後保持整潔，謝謝。', '歸還稍微晚了一些，但有留意範圍。', '整體良好。'],
    bad: ['歸還位置與照片有落差。', '逾期未還，造成後續使用者等待。'],
  }

  // 歷史租借：過去 45 天
  const histCount = 46
  for (let i = 0; i < histCount; i++) {
    const bike = pick(bikes)
    let borrower = pick(users.filter((u) => u.role === 'User'))
    if (i % 5 === 0) borrower = users[0] // 示範帳號有較多借用紀錄
    if (borrower.userId === bike.ownerId) borrower = users[(users.indexOf(borrower) + 1) % 14]
    if (borrower.userId === bike.ownerId) continue
    const daysAgo = 1 + Math.floor(rand() * 45)
    const startMin = -daysAgo * 1440 + (8 + Math.floor(rand() * 8)) * 60
    const durMin = 40 + Math.floor(rand() * 200)
    const slot = mkSlot(bike, 1 + Math.floor(rand() * landmarks.length), startMin - 20, startMin + durMin + 60, 'Closed', pick([30, 50, 80, 100]))
    const rental: Rental = {
      rentalId: ++rentalSeq, borrowerId: borrower.userId, slotId: slot.slotId, startAt: at(startMin), actualReturnAt: at(startMin + durMin),
      returnLat: slot.initLat + jitter() * 0.5, returnLng: slot.initLng + jitter() * 0.5,
      returnPhoto: placeholderPhoto(rentalSeq * 13, '還車照片'), status: 'Returned',
    }
    rentals.push(rental)
    const lowBorrower = borrower.userId === 'B11501007' // 吳冠廷：信用偏低，用於展示借用資格限制
    if (rand() < 0.85) {
      ratings.push({
        rentalId: rental.rentalId, raterRole: 'Borrower', score: rand() < 0.8 ? 5 : 4, comment: pick(comments.toOwner),
        ratedAt: at(startMin + durMin + 30),
      })
    }
    if (rand() < 0.8 || lowBorrower) {
      ratings.push({
        rentalId: rental.rentalId, raterRole: 'Owner', score: lowBorrower ? 2 + Math.floor(rand() * 2) : rand() < 0.75 ? 5 : 4,
        comment: lowBorrower ? pick(comments.bad) : pick(comments.toBorrower), ratedAt: at(startMin + durMin + 45),
      })
    }
  }

  // 目前開放中的時段
  const openPlan: [number, number, number, number][] = [
    // bikeId, landmarkId, 開放起(分鐘前), 歸還期限(分鐘後)
    [1, 1, 30, 300], [3, 3, 50, 240], [4, 2, 40, 180], [5, 4, 25, 360], [6, 7, 70, 150], [7, 5, 35, 270], [8, 9, 45, 200],
  ]
  openPlan.forEach(([bikeId, landmarkId, openAgo, ddl]) => {
    mkSlot(bikes[bikeId - 1], landmarkId, -openAgo, ddl, 'Open', bikeId === 4 ? 80 : 50)
  })
  // 腳踏車 8 的時段目前使用中
  const busySlot = slots[slots.length - 1]
  rentals.push({
    rentalId: ++rentalSeq, borrowerId: users[13].userId, slotId: busySlot.slotId, startAt: at(-25), actualReturnAt: null,
    returnLat: null, returnLng: null, returnPhoto: null, status: 'Ongoing',
  })

  const reports: Report[] = []
  const mkReport = (reporter: string, target: string, type: Report['reportType'], status: Report['status'], daysAgo: number) => {
    const r = rentals.find((x) => x.borrowerId === target && x.status === 'Returned')
    reports.push({
      reportId: reports.length + 1, reporterId: reporter, targetId: target, rentalId: r ? r.rentalId : null, reportType: type,
      evidencePhoto: placeholderPhoto(reports.length + 31, '佐證照片'), status,
      createdAt: at(-daysAgo * 1440), resolvedAt: status === 'Pending' ? null : at(-daysAgo * 1440 + 600),
    })
  }
  mkReport('B12902002', 'B11501007', 'Abandoned', 'Pending', 1)
  mkReport('B11901003', 'B12102008', 'Vandalism', 'Pending', 2)
  mkReport('B12305004', 'B11303005', 'Password_Leak', 'Rejected', 12)

  const d = (offset: number) => {
    const x = new Date()
    x.setDate(x.getDate() + offset)
    return toDateInput(x)
  }
  const schedules: ClearanceSchedule[] = [
    { scheduleId: 1, landmarkId: 3, scheduledDate: d(0), startTime: '14:00', endTime: '17:00', status: 'Planned' },
    { scheduleId: 2, landmarkId: 4, scheduledDate: d(1), startTime: '06:00', endTime: '09:00', status: 'Planned' },
    { scheduleId: 3, landmarkId: 2, scheduledDate: d(3), startTime: '08:00', endTime: '12:00', status: 'Planned' },
    { scheduleId: 4, landmarkId: 1, scheduledDate: d(-6), startTime: '09:00', endTime: '11:00', status: 'Completed' },
  ]

  // YouBike 站點（示意）與近 12 小時快照
  const stations: YbikeStation[] = [
    ['500101001', '臺大正門口', 40, 25.0153, 121.5392], ['500101002', '臺大總圖書館', 36, 25.0176, 121.5411],
    ['500101003', '臺大學生活動中心', 30, 25.0184, 121.5384], ['500101004', '臺大資訊大樓', 28, 25.0196, 121.5424],
    ['500101005', '臺大體育館', 24, 25.0212, 121.5381], ['500101006', '臺大舟山路口', 32, 25.0207, 121.5402],
    ['500101007', '臺大醉月湖', 20, 25.0192, 121.5421], ['500101008', '臺大小福樓', 26, 25.0183, 121.5372],
  ].map(([sno, sna, capacity, latitude, longitude]) => ({ sno, sna, capacity, latitude, longitude }) as YbikeStation)
  const history: YbikeHistory[] = []
  stations.forEach((s, si) => {
    let rent = Math.floor(s.capacity * (0.3 + 0.4 * rand()))
    const swing = 1 + (si % 4) * 2 // 各站波動不同，以呈現不同的換車率
    for (let k = 24; k >= 0; k--) {
      rent = Math.min(s.capacity, Math.max(0, rent + Math.floor((rand() - 0.5) * 2 * swing)))
      history.push({ sno: s.sno, updateTime: at(-k * 30), availableRentBikes: rent, availableReturnBikes: s.capacity - rent })
    }
  })

  return {
    seededDay: day,
    seq: { bike: bikes.length, slot: slotSeq, rental: rentalSeq, report: reports.length, landmark: landmarks.length, schedule: schedules.length },
    departments, users, passwords, bikes, landmarks, schedules, slots, rentals, ratings, reports, stations, history,
  }
}
