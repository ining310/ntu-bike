# API 清單

後端：`backend/`（Node.js + PostgreSQL）。前端對應 `src/api/http.ts`，函式簽章與 `src/api/impl.ts`（mock）相同。
格式：JSON、欄位 camelCase、時間為含時區的 ISO 字串。身分以 Cookie `ntubike_session`（HttpOnly、SameSite=Strict）判斷。
錯誤：HTTP 狀態碼加 `{ code, message, data? }`，`code` 與前端 `ApiError.code` 一致（如 `SLOT_IN_USE`、`OUT_OF_RANGE`）。
`POST`、`PATCH` 必須為 `application/json`；所有非 GET 請求的 Origin 必須與 Host 相同。

權限：公開 = 不需登入；登入 = 一般使用者；車主 = 單車擁有者；Admin = 業務經營者。

## 帳號
| 方法與路徑 | 權限 | 說明（前端函式） |
|---|---|---|
| POST `/api/auth/login` | 公開 | 登入；停權帳號回 `SUSPENDED`（`login`） |
| POST `/api/auth/register` | 公開 | 註冊並登入（`register`） |
| POST `/api/auth/logout` | 公開 | 登出（`logout`） |
| GET `/api/auth/session` | 公開 | 目前使用者，未登入為 null（`getSessionUser`） |
| GET `/api/departments` | 公開 | 系所（`listDepartments`） |
| GET `/api/users/:id` | 公開 | 使用者與統計（`getProfile`） |
| GET `/api/users/:id/reviews?as=Owner\|Borrower` | 公開 | 評價列表（`listReviews`） |
| GET `/api/lookup/user-name?userId=` | 登入 | 學號查姓名（`lookupUserName`） |

## 借車
| 方法與路徑 | 權限 | 說明 |
|---|---|---|
| GET `/api/landmarks?includeDeleted=1` | 公開（含下架僅 Admin） | 地標（`listLandmarks`） |
| GET `/api/slots?lat=&lng=` | 公開 | 可借的開放時段，依距離排序（`listOpenSlots`） |
| GET `/api/slots/:id?lat=&lng=` | 公開 | 時段詳情（`getSlotView`） |
| GET `/api/slots/:id/photo` | 公開／相關者 | 停放照片 |
| POST `/api/slots/:id/borrow` | 登入 | 借車，併行由 `borrow_slot` 控制（`borrowSlot`） |
| GET `/api/rentals/active` | 公開 | 進行中的借用，訪客為 null（`getActiveRental`） |
| GET `/api/rentals?as=owner\|borrower` | 登入 | 借用紀錄（`listMyRentals`） |
| GET `/api/rentals/:id` | 登入（相關者） | 借用詳情（`getRentalView`） |
| GET `/api/rentals/:id/lock-password` | 借用中的借車者或車主 | 大鎖密碼（`getLockPassword`） |
| POST `/api/rentals/:id/return` | 登入（借車者） | 還車，驗證半徑與照片（`returnRental`） |
| GET `/api/rentals/:id/photo` | 相關者 | 還車照片 |
| POST `/api/rentals/:id/ratings` | 登入（相關者） | 評價（`rateRental`） |

## 車主
| 方法與路徑 | 說明 |
|---|---|
| GET `/api/bikes` | 我的單車與目前時段（`listMyBikes`） |
| POST `/api/bikes` | 新增單車（`createBike`） |
| GET `/api/bikes/:id` | 單車詳情與借用紀錄（`getBikeDetail`） |
| PATCH `/api/bikes/:id` | 改鎖密碼、特徵、狀態（`updateBike`） |
| POST `/api/slots` | 開放時段（`createSlot`） |
| GET `/api/slots/:id/edit` | 修改用資料（`getSlotForEdit`） |
| PATCH `/api/slots/:id` | 修改尚未被借用的時段（`updateSlot`） |
| POST `/api/slots/:id/close` | 結束開放（`closeSlot`） |
| GET `/api/clearance-alerts` | 我的開放地標的淨空提醒（`listMyClearanceAlerts`） |
| GET `/api/landmarks/:id/clearance-alerts` | 公開，地標淨空提醒（`getClearanceAlerts`） |

## YouBike、搜尋紀錄、檢舉、榜單
| 方法與路徑 | 權限 | 說明 |
|---|---|---|
| GET `/api/stations` | 公開 | 站點、車數與換車率（`listStations`） |
| GET `/api/searches` | 公開（訪客為空） | 最近 5 筆搜尋，存於 MongoDB（`listRecentSearches`） |
| POST `/api/searches` `{q}` | 公開（訪客不留紀錄） | 記錄搜尋關鍵字（`addRecentSearch`） |
| DELETE `/api/searches` | 公開（訪客無作用） | 清除我的搜尋紀錄（`clearRecentSearches`） |
| POST `/api/reports` | 登入 | 檢舉（`createReport`） |
| GET `/api/reports` | 登入 | 我的檢舉（`listMyReports`） |
| GET `/api/reports/:id/photo` | 檢舉人、Admin | 證據照片 |
| GET `/api/leaderboard?kind=dept\|user` | 公開 | 榮譽榜（`getLeaderboard`） |

## 後台（Admin）
| 方法與路徑 | 說明 |
|---|---|
| GET `/api/admin/reports` | 檢舉列表（`adminListReports`） |
| POST `/api/admin/reports/:id/resolve` `{result}` | 成立（停權被檢舉者）或駁回（`adminResolveReport`） |
| GET `/api/admin/users` | 使用者與信用、借出借入次數（`adminListUsers`） |
| POST `/api/admin/users/:id/suspend` | 停權（`adminSuspendUser`） |
| POST `/api/admin/landmarks` | 新增或修改地標（`adminSaveLandmark`） |
| POST `/api/admin/landmarks/:id/status` | 上架或下架（`adminSetLandmarkStatus`） |
| GET `/api/admin/schedules` | 淨空排程（`adminListSchedules`） |
| POST `/api/admin/schedules` | 新增或修改排程（`adminSaveSchedule`） |
| POST `/api/admin/schedules/:id/status` | 排程狀態（`adminSetScheduleStatus`） |

## 建議停放地點
| 方法與路徑 | 權限 | 說明 |
|---|---|---|
| GET `/api/parking/demand?hour=` | 公開 | 指定時刻（7–22，半小時為單位）的 14 公尺熱力格與前三名，含預估被借機率（`getParkingDemand`） |
| GET `/api/parking/score?hour=&lat=&lng=` | 公開 | 任一校內位置的熱度與預估被借機率（`getParkingScore`） |

統計來源為資料庫的歷史租借與開放時段，演算法見 `docs/technical_document.md`。

## 只在 mock 模式的行為
- `devResetData`：只在 mock 有作用；連線後端時以 `npm run db:load` 重置。

## 其他
- GET `/api/health`：健康檢查。
- 逾期處理：`sweep_slots()` 每 30 秒及請求時（最多每 3 秒一次）執行，過期時段無人借用則 Closed、有借用中則 Unreturned 且租借 Overdue。
