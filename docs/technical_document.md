# 技術文件

台大 P2P 單車互助平台（DB115-1 第 21 組）。本文說明系統架構、資料庫設計、併行控制、API、NoSQL 使用、資料集與前端架構，
以及各業務規則在哪一層、用什麼機制保證。規格以 `ref/DB115-1_project_proposal.pdf` 為準；API 清單見 `docs/api_contract.md`，
畫面見 `docs/screens_and_navigation.md`。

## 1. 架構

```
 瀏覽器（React SPA，手機優先）
   │  fetch /api/*（JSON、Cookie 會話）
   ▼
 Vite dev server（開發時反向代理 /api，保留 Host）
   │
   ▼
 Node.js HTTP API（backend/，無框架，pg 連線池）
   ├──► PostgreSQL：使用者、單車、時段、租借、評價、檢舉、地標、淨空、YouBike 站點（交易與鎖）
   └──► MongoDB（必要）：YouBike 歷史快照、借車搜尋紀錄
```

- 前後端分離，前端只透過 `src/api/` 取得資料；商業規則的最終驗證在後端，前端只做即時回饋與防呆。
- 前端預設使用 mock（`localStorage`），`VITE_API=http` 時連真後端；兩者函式簽章一致，後端未啟動也能獨立展示。
- 單機即可執行（前端、後端、資料庫皆 localhost）。

| 層 | 技術 |
|---|---|
| 前端 | Vite、React 19、TypeScript、Tailwind CSS 4、React Router、Leaflet（OpenStreetMap 圖磚）、lucide 圖示 |
| 後端 | Node.js 20（內建 `http`）、`pg` 8、`mongodb` 6；密碼雜湊與加密用 Node `crypto` |
| 資料庫 | PostgreSQL 14 以上、MongoDB（必要） |
| 資料生成 | Python 3.8 以上（標準函式庫，不需套件） |

## 2. 目錄結構

```
src/api/        資料入口：impl.ts（mock）、http.ts（真後端）、index.ts（切換並複製回傳值）、parking.ts、recent.ts
src/pages/      畫面（admin/ 為後台）    src/components/  共用元件    src/types/  依資料字典的型別
backend/        api.mjs（路由、會話）、rentals.mjs、bikes.mjs、slots.mjs、catalog.mjs、reports.mjs、admin.mjs、
                accounts.mjs、ybike.mjs、security.mjs、server.mjs
backend/migrations/   001–005 schema    backend/dev/   migrate、load-dataset、smoke-test、示範資料
data/           data_generate.py、地標與系所 JSON、YouBike 站點與歷史
```

## 3. 資料庫設計（PostgreSQL）

對應計畫書的 12 張表；`USER` 在 PostgreSQL 為 `app_user`（避開保留字）。時間一律 `timestamptz`，營運時間依 `Asia/Taipei` 判定。

| 表 | 重點約束 |
|---|---|
| `department`、`app_user` | `role` ∈ User/Admin、`status` ∈ Active/Deleted（軟刪除，不真刪） |
| `bike`、`bike_feature` | `status` ∈ Available/Maintenance/Removed；鎖密碼存雜湊（`lock_password_hash`）與可還原的密文（`lock_password_encrypted`） |
| `landmark`、`clearance_schedule` | 地標名稱唯一；排程 `end_time > start_time` |
| `available_slot` | `allowed_radius` 10–500；`return_deadline > open_at` 且同日；`open_at` ≥ 07:00、`return_deadline` ≤ 22:00（台北時間）；`status` ∈ Open/Closed/Cancelled/Unreturned |
| `rental` | 已歸還者必有歸還時間、座標、照片；`actual_return_at > start_at` |
| `rating` | 主鍵 `(rental_id, rater_role)`，每筆租借雙方各評一次；`score` 1–5 |
| `report` | `reporter_id <> target_id`；`(status = 'Pending') = (resolved_at IS NULL)`；`rental_id` 可為空 |
| `ybike_station` | 站點 162 筆；歷史快照不在 PostgreSQL，存於 MongoDB |
| `app_session`、`rental_photo`、`slot_photo` | 實作用：會話（只存 token 的 SHA-256）、歸還與停放照片（bytea） |

**部分唯一索引**（併行規則由資料庫保證，而非應用程式判斷）：
- `available_slot_one_active_per_bike`：每台車同時最多一個 Open／Unreturned 時段。
- `rental_one_active_per_slot`：每個時段同時最多一筆 Ongoing／Overdue 租借。
- `rental_one_active_per_borrower`：每位借車者同時最多一筆進行中租借。

**衍生值**不入表：`user_profile` 檢視聚合車主評價、借車者評價、貢獻次數與小時；榮譽榜、後台使用者統計、YouBike 換車率都是查詢時計算。

**應用程式時鐘**：`app_now()` 預設等於系統時間，所有 SQL 與函式都用它取代 `clock_timestamp()`。
展示或測試時可 `ALTER DATABASE … SET app.clock_offset = '10 hours'` 平移，不需改系統時間。

## 4. 併行控制

目標：多人同時借同一台車、同時上架或還車時結果正確（課程要求展示）。

**借車 `borrow_slot(slot_id, borrower_id)`（plpgsql，單一交易）**
1. 鎖借車者（`app_user … FOR NO KEY UPDATE`）：同一帳號的多個請求序列化，避免同時借兩台。
2. 鎖時段（`available_slot … FOR UPDATE`）：同一時段的請求序列化。
3. 取得兩把鎖**之後**才讀時鐘（`app_now()`），避免等鎖期間時段過期卻仍被借出。
4. 依序檢查：不是自己的車、時段 Open 且未過期、單車可用且車主未停權、營運時間、時段已開始、時段無人使用、借車者無進行中租借、信用 ≥ 3.5。
5. 插入租借。即使程式檢查漏了，部分唯一索引仍會以 `23505` 擋下，後端轉為 `SLOT_IN_USE`／`ALREADY_BORROWING`。

固定鎖順序（使用者 → 時段 → 租借）也用在還車、`sweep_slots()` 與其他寫入，避免死結。

**上架 `createSlot`**：鎖單車（`FOR NO KEY UPDATE`）序列化同一台車的上架；已有進行中時段時，只有「已過期且無人借用」者會被自動結束，否則回 `SLOT_EXISTS`；開放時間 `open_at` 由伺服器取當下，不接受前端指定。

**還車 `returnBike`**：鎖時段、驗證 GPS 距離（Haversine）與 JPEG 照片後才更新租借；若時段已 Unreturned 或已過期則一併關閉。

**逾期處理 `sweep_slots()`**：過期的 Open 時段，無借用中則 Closed，有借用中則 Unreturned 並把租借標 Overdue。
以 `FOR UPDATE SKIP LOCKED` 不阻塞其他交易；每 30 秒與每個請求（最多每 3 秒一次）執行。

**驗證**：`backend/dev/smoke-test.mjs` 以兩個獨立會話同時 `POST /slots/:id/borrow`，只有一個 201，另一個 409 `SLOT_IN_USE`。
瀏覽器端用兩個視窗同按「確認借用」，輸的一方看到「此單車已被其他同學借用」。

## 5. API 與安全

- REST、JSON、camelCase；錯誤格式 `{ code, message, data? }`，`code` 與前端 `ApiError.code` 一致（`UNAUTHENTICATED`、`SLOT_IN_USE`、`OUT_OF_RANGE` 等）。
- **會話**：登入後發 32 位元組隨機 token 的 Cookie（`HttpOnly; SameSite=Strict; Path=/api`），資料庫只存 SHA-256；8 小時過期；停權時刪除該使用者所有會話。
- **密碼**：scrypt（每筆獨立 salt），以 `timingSafeEqual` 比對。
- **大鎖密碼**：AES-256-GCM 加密後存放，金鑰來自環境變數 `NTUBIKE_LOCK_KEY`；僅「借用中的借車者」與車主可讀，借用前不顯示。
- **CSRF**：`POST`／`PATCH` 必須是 `application/json`，且 `Origin` 必須等於 `Host`，Cookie 為 SameSite=Strict。
- **授權**：每條路由在資料層以使用者條件查詢（只能讀寫自己的單車、租借、檢舉）；`/api/admin/*` 另檢查 `role = 'Admin'`。
- **照片**：只接受 `data:image/jpeg;base64`、≤ 1 MB、檢查 JPEG 起訖標記；停放照與還車照存 bytea，經權限檢查的 `…/photo` 路由輸出；前一位還車照僅供之後的借車者與車主讀取。
- SQL 一律參數化；回應加 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`；請求本文上限約 1.5 MB。

## 6. NoSQL：YouBike 歷史快照（MongoDB）

- 來源：TDX 台大周邊 162 站每分鐘車位快照，取 2026-10-20（週二）07:00–22:00，共 145,476 筆；文件 `{ sno, t, rent, ret }`，索引 `{ t, sno }`。
- 適合用 NoSQL 的原因：只增不改的時間序列、寫入量大、讀取是時間範圍掃描與聚合，不需關聯。
- **重播**：資料只有一天，查詢時把「現在的台北時刻」對應到該日同一時刻（07:00 前與 22:00 後夾在邊界），讓車數看起來是即時的。
- **換車率**（`turnoverPerHour`）：取最近 2 小時，相鄰快照可借車數差的絕對值總和 ÷ 經過小時數；結果快取 30 秒。
- **搜尋紀錄**（`search_history` 集合）：文件 `{ userId, q, at }`，`(userId, q)` 唯一，重複搜尋只更新時間；每位使用者只保留最近 5 筆；訪客不留紀錄。換瀏覽器或裝置後紀錄仍在。
- MongoDB 為必要元件：`NTUBIKE_MONGODB_URL` 未設定或連不上時，後端與載入器直接報錯、不啟動，沒有備援。
- 站點基本資料（名稱、容量、座標）在 PostgreSQL 的 `ybike_station`。

**建議停放地點（`backend/parking.mjs`）**：全部由 PostgreSQL 的歷史資料統計，結果快取 5 分鐘、啟動時預先計算。
- **熱力**：每筆租借取其時段的停放位置與開始時刻（台北時間）；對指定時刻前後 1 小時內的租借依時刻遠近加權（1 − 時差/1.5），
  累加到 14 公尺格狀，並以高斯核（σ 約 25 公尺）平滑；等級由格值相對全時段 99.5 百分位數決定（0–4 級）。
- **前三名**：熱度最高、彼此相距 80 公尺以上的三格，名稱取最近的地標，理由顯示該處過去的借用筆數。
- **預估被借機率**：歷史上「在 60 公尺內、涵蓋該時刻的開放時段」中，有多少比例在該時刻前後 30 分鐘內被借走；
  樣本少時以「全校基準機率 × 該處熱度」為先驗做平滑，避免沒有資料的地方被估成容易被借走。

## 7. 資料集與載入

- `data/data_generate.py`（固定亂數種子）產生 12 張表 CSV 至 `data/generated/`；各表筆數與來源見 `data/README.md`。
- **一致性設計**：歷史時段與租借皆已結束；租借落在所屬時段內、同一時段接力不重疊、同一借車者不重疊、不借自己的單車；歸還座標在容許半徑內；檢舉的雙方是該租借的車主與借車者。
- `backend/dev/load-dataset.mjs`：清空後載入，轉換為後端 schema（`USER`→`app_user`、所有帳號用同一組展示密碼的 scrypt 雜湊、大鎖密碼→雜湊＋加密、淨空排程日期平移到當天前後）。
  所有約束由資料庫在載入時檢查。
- 另依載入當下時間建立進行中的資料（約 75 個開放時段、18 筆借用中、3 筆逾期未還），因此**需在營運時間載入**；時段照片使用統一的佔位圖。
- 課程要求對照：12 張表、RENTAL 10,000 筆（超過上萬筆門檻）、真實來源（OSM 地標、TDX 站點與快照）可在報告中列出。

## 8. 前端架構

- `src/api/index.ts` 依 `VITE_API` 選擇 `impl.ts`（mock）或 `http.ts`，並對回傳值 `structuredClone`，讓兩種模式行為一致（呼叫端拿到的是快照）。
- `http.ts` 把 HTTP 錯誤轉成 `ApiError(code, message, data)`；網路失敗為 `NETWORK`。
- 真後端模式下，停放需求走 `/api/parking/*`、搜尋紀錄走 `/api/searches`，全部來自資料庫；`parking.ts`（需求曲線模擬）與 `recent.ts`（localStorage）只在 mock 模式使用。
- 狀態：`context/App` 保存登入使用者與提示訊息；頁面以 `useAsync` 載入資料，載入中用固定高度的 skeleton。
- 設計約定見 `CLAUDE.md`（石墨主色、單頁最多一個實心按鈕、版面穩定、繁體中文文案）。

## 9. 業務規則對照

| 規則 | 保證的層 |
|---|---|
| 同車最多一個進行中時段 | 部分唯一索引＋`createSlot` 鎖單車 |
| 同時段最多一位借車者 | 部分唯一索引＋`borrow_slot` 鎖時段 |
| 借車者最多一筆進行中租借 | 部分唯一索引＋`borrow_slot` 鎖使用者 |
| 營運時間 07:00–22:00、單日租借 | `available_slot` CHECK、`borrow_slot`、`createSlot` |
| 信用評分 < 3.5 不可借 | `borrow_slot`（由車主評價平均計算；尚無評價者可借） |
| 半徑 10–500 公尺、GPS 驗證、需拍照 | CHECK、`returnBike`（Haversine）、JPEG 驗證 |
| 被借用後不可修改時段 | `updateSlot`（鎖時段，已有租借即拒絕） |
| 逾期 → Unreturned／Overdue，不再列入搜尋 | `sweep_slots()`、查詢條件 |
| 鎖密碼借用後才可見、車主改後立即生效 | `lock-password` 路由權限、更新同時改密文 |
| 評價雙向、歸還後才可評 | `rating` 主鍵、`rate`（狀態須 Returned） |
| 檢舉成立 → 停權 | `resolveReport` 同交易停權並清除會話 |
| 軟刪除（停權、下架） | `status` 欄位，不提供真刪 |
| 淨空提醒（地標、近 3 日） | `clearance_schedule` 查詢 |

## 10. 執行與驗證

步驟見根目錄 `README.md`：`npm run db:setup`（產生資料、migration、載入）、`npm run api`、`npm run dev:http`。

| 驗證 | 方式 |
|---|---|
| API 與併行 | `node backend/dev/smoke-test.mjs`（39 項，含兩會話搶車） |
| 畫面與流程 | Playwright（iPhone 390×844）：登入、探索、借車、解鎖、還車、評價、新增與開放單車、檢舉、後台，無主控台與網路錯誤 |
| 資料一致性 | 載入器載入時由 CHECK 與唯一索引檢查 |

## 11. 已知限制

- 後端為單一行程，沒有速率限制與請求紀錄；會話與快取存在行程與資料庫內，未做水平擴充。
- 歷史時段與租借沒有實際照片內容（只有進行中的時段有佔位圖），前端顯示佔位。
- 停權使用者若仍有進行中的租借或時段，不會自動處理。
- YouBike 歷史只有一天（重播），無法比較平日與假日。
- 停放建議是由歷史租借統計，但歷史租借本身是資料產生器依地標類型與時段曲線模擬的，所以熱點反映的是模擬的人流假設；換成真實營運資料後會自然變成真實統計。
- 開發用 Vite proxy；正式部署需自行設定反向代理並啟用 `NTUBIKE_SECURE_COOKIES=1`。
- 本機只在 Linux（WSL）以 PostgreSQL 14 驗證；其他平台的安裝步驟尚未試跑。
