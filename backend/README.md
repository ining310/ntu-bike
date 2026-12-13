# 後端 API

Node.js（`node:http`）加 PostgreSQL（`pg`）與 MongoDB（搜尋事件）。安裝、載入資料與啟動步驟見專案根目錄的 `README.md`。

對照計畫書，`USER` 表在 PostgreSQL 使用 `app_user`，避免保留字。租借及時段以 `timestamptz` 儲存，營運時間一律依 `Asia/Taipei` 判定。大鎖密碼以 `NTUBIKE_LOCK_KEY` 加密儲存，更換金鑰後無法解密既有密碼，因此同一份資料庫應沿用同一把金鑰（`.env.example` 為展示用的固定值）。

## 前端整合約定

開發伺服器將同源的 `/api` 轉送到 `http://127.0.0.1:3001`，代理需保留瀏覽器送出的 `Host`。登入會以 `Path=/api` 的 `HttpOnly` Cookie 建立會話。POST 傳送 `application/json`，錯誤回應包含 `code` 和 `message`，部分錯誤也會回傳 `data`。完整路由以 `api.mjs` 為準，下表列出主要功能。

| 功能 | 路徑與資料 |
| --- | --- |
| 登入、登出和會話 | `POST /api/auth/login` 傳 `userId` 和 `password`。另有 `POST /api/auth/logout`、`GET /api/auth/session` 和註冊 `POST /api/auth/register`。 |
| 地圖與時段 | `GET /api/slots`、`GET /api/slots/:slotId`。可用 `lat` 和 `lng` 查詢距離。 |
| 建立與修改開放時段 | `POST /api/slots` 傳 `bikeId`、`landmarkId`、`openAt`（省略為立即）、`returnDeadline`、`initLat`、`initLng`、`initPhoto`、`allowedRadius`。時間為含時區的 ISO 8601 字串，限同一個台北日且期限距起始至少 10 分鐘，半徑為 10 至 500 的公尺整數，照片為上限 1 MiB 的 JPEG Data URL。成功回傳 `201` 和時段，照片路徑為 `GET /api/slots/:slotId/photo`。尚未被借用的時段可用 `PATCH /api/slots/:slotId` 修改，`POST /api/slots/:slotId/close` 結束開放。 |
| 單車 | `GET /api/bikes`、`POST /api/bikes`、`GET /api/bikes/:bikeId`（含租借歷史）、`PATCH /api/bikes/:bikeId`（大鎖密碼、狀態與下架）。 |
| 借車與租借紀錄 | `POST /api/slots/:slotId/borrow`、`GET /api/rentals/active`、`GET /api/rentals/:rentalId`、`GET /api/rentals?as=borrower` 或 `as=owner`。 |
| 解鎖與還車 | `GET /api/rentals/:rentalId/lock-password`。還車用 `POST /api/rentals/:rentalId/return`，傳 `lat`、`lng` 和 `photo`。照片為 JPEG Data URL，圖片上限為 1 MiB。 |
| 接力照片 | `GET /api/rentals/:rentalId` 回傳的 `lastReturn` 包含座標和照片位置。還車照片 URL 由 API 依照登入者的租借關係授權存取。 |
| 評價與使用者 | `POST /api/rentals/:rentalId/ratings` 傳 `score` 和 `comment`。另有 `GET /api/users/:userId` 和 `GET /api/users/:userId/reviews?as=Owner` 或 `as=Borrower`。 |
| 檢舉、榮譽榜 | `POST /api/reports`、`GET /api/reports`、`GET /api/leaderboard`。 |
| 地標與淨空 | `GET /api/landmarks`、`GET /api/landmarks/:id/clearance-alerts`、`GET /api/clearance-alerts`。 |
| YouBike 與推薦停放 | `GET /api/stations`、`GET /api/parking/demand`、`GET /api/parking/score`。 |
| 搜尋事件 | `POST /api/search-logs`（可匿名，寫入 MongoDB）。 |
| 後台（Admin） | `/api/admin/` 下的檢舉處理、使用者停權、地標與淨空排程維護，以及 `GET /api/admin/analytics/searches`。 |

## API 交易約定

HTTP 後端使用參數化的 `borrow_slot($1, $2)`，第二個參數由後端登入會話提供。採用 PostgreSQL 預設的 `READ COMMITTED` 隔離等級，提交交易後回傳 `201`。回傳資料使用前端的 `Rental` 型別。函式的業務錯誤使用 SQLSTATE `P0001`，訊息沿用前端的錯誤代碼。實際佔用衝突回傳 `409`，包括 `SLOT_IN_USE`、`ALREADY_BORROWING`，以及對應兩個租借部分唯一索引的 `23505`。

借車交易依序鎖定借車者帳號與開放時段，再讀取目前時間及租借狀態。還車交易也鎖定同一筆時段，且在同一筆交易內保存照片及更新租借。後續關閉或編輯時段的交易也應使用同樣的時段鎖。若交易同時需要鎖定借車者帳號，應先鎖定帳號。

上架交易先鎖定單車，再鎖定該車的進行中時段。舊時段若已到期且無待還租借，會和新時段及照片的寫入一起提交。仍在開放或待還的時段會回傳 `409 SLOT_EXISTS`。
