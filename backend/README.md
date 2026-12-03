# PostgreSQL 借還車 API

在新的本機開發資料庫執行以下指令。示範資料有一位車主、兩位借車者，以及一個當天台北時間 07:00 至 22:00 的開放時段。帳號密碼欄位使用測試佔位值。

```sh
createdb ntu_bike_dev
psql -X -v ON_ERROR_STOP=1 -d ntu_bike_dev -f backend/migrations/001_rental_tables.sql
psql -X -v ON_ERROR_STOP=1 -d ntu_bike_dev -f backend/migrations/002_borrow_slot.sql
psql -X -v ON_ERROR_STOP=1 -d ntu_bike_dev -f backend/migrations/003_http_rental_flow.sql
psql -X -v ON_ERROR_STOP=1 -d ntu_bike_dev -f backend/dev/seed_borrow.sql
```

對照提案，`USER` 表在 PostgreSQL 使用 `app_user`，避免保留字。租借及時段以 `timestamptz` 儲存，營運時間一律依 `Asia/Taipei` 判定。

### 驗證同時借車

在營運時間內開兩個 `psql ntu_bike_dev` 連線。先在 A 執行以下指令，讓交易保持開啟。此例的時段 ID 為新資料庫中 seed 產生的 `1`。

```sql
BEGIN;
SELECT * FROM borrow_slot(1, 'demo-borrower-a');
```

接著在 B 執行以下指令。B 會等候 A 釋放時段鎖。

```sql
SELECT * FROM borrow_slot(1, 'demo-borrower-b');
```

回到 A 執行 `COMMIT;`，B 應收到 `SLOT_IN_USE`。兩個連線都可以執行以下查詢，確認結果只有 A 的租借。

```sql
SELECT borrower_id, status FROM rental WHERE slot_id = 1;
```

### 啟動 HTTP API

完成前面的 migration 和 seed 後，在專案根目錄設定示範登入密碼並啟動 API。若同一台車已用於前面的 SQL 搶車驗證，可使用另一個新資料庫重跑 migration 和 seed，並相應更新連線網址。

```sh
npm --prefix backend ci
export NTUBIKE_DATABASE_URL=postgresql://localhost/ntu_bike_dev
export NTUBIKE_LOCK_KEY="$(openssl rand -hex 32)"
npm --prefix backend run seed:http
npm --prefix backend start
```

同一份資料庫重啟時沿用原本的 `NTUBIKE_LOCK_KEY`，才能解密已儲存的大鎖密碼。若重新產生開發用金鑰，可用 `seed:http` 重新加密示範車的密碼。

### 用兩個 HTTP 會話驗證搶車

在營運時間內，開另一個終端機執行以下指令。兩個登入請求各自保存 Cookie，用來模擬兩個獨立會話。

```sh
demo_api=http://127.0.0.1:3001/api
demo_cookies=$(mktemp -d)

curl -sS -c "$demo_cookies/a.cookies" -H 'Content-Type: application/json' \
  -d '{"userId":"demo-borrower-a","password":"demo1234"}' "$demo_api/auth/login"
curl -sS -c "$demo_cookies/b.cookies" -H 'Content-Type: application/json' \
  -d '{"userId":"demo-borrower-b","password":"demo1234"}' "$demo_api/auth/login"

curl -sS -b "$demo_cookies/a.cookies" -H 'Content-Type: application/json' \
  -d '{}' -w '\nHTTP %{http_code}\n' "$demo_api/slots/1/borrow"
curl -sS -b "$demo_cookies/b.cookies" -H 'Content-Type: application/json' \
  -d '{}' -w '\nHTTP %{http_code}\n' "$demo_api/slots/1/borrow"
```

預期 A 收到 `201` 和租借紀錄，B 收到 `409 SLOT_IN_USE`。要直接觀察 PostgreSQL 鎖的等候狀態，使用前面的兩個 `psql` 連線步驟。

### 前端整合約定

開發伺服器可將同源的 `/api` 轉送到 `http://127.0.0.1:3001`，代理需保留瀏覽器送出的 `Host`。登入會以 `Path=/api` 的 `HttpOnly` Cookie 建立會話。POST 傳送 `application/json`，錯誤回應包含 `code` 和 `message`，部分錯誤也會回傳 `data`。

| 功能 | 路徑與資料 |
| --- | --- |
| 登入、登出和會話 | `POST /api/auth/login` 傳 `userId` 和 `password`。另有 `POST /api/auth/logout` 和 `GET /api/auth/session`。 |
| 地圖與時段 | `GET /api/slots`、`GET /api/slots/:slotId`。可用 `lat` 和 `lng` 查詢距離。 |
| 借車與租借紀錄 | `POST /api/slots/:slotId/borrow`、`GET /api/rentals/active`、`GET /api/rentals/:rentalId`、`GET /api/rentals?as=borrower` 或 `as=owner`。 |
| 解鎖與還車 | `GET /api/rentals/:rentalId/lock-password`。還車用 `POST /api/rentals/:rentalId/return`，傳 `lat`、`lng` 和 `photo`。照片為 JPEG Data URL，圖片上限為 1 MiB。 |
| 接力照片 | `GET /api/rentals/:rentalId` 回傳的 `lastReturn` 包含座標和照片位置。還車照片 URL 由 API 依照登入者的租借關係授權存取。 |
| 評價與使用者 | `POST /api/rentals/:rentalId/ratings` 傳 `score` 和 `comment`。另有 `GET /api/users/:userId` 和 `GET /api/users/:userId/reviews?as=Owner` 或 `as=Borrower`。 |

### API 交易約定

HTTP 後端使用參數化的 `borrow_slot($1, $2)`，第二個參數由後端登入會話提供。採用 PostgreSQL 預設的 `READ COMMITTED` 隔離等級，提交交易後回傳 `201`。回傳資料使用前端的 `Rental` 型別。函式的業務錯誤使用 SQLSTATE `P0001`，訊息沿用前端的錯誤代碼。實際佔用衝突回傳 `409`，包括 `SLOT_IN_USE`、`ALREADY_BORROWING`，以及對應兩個租借部分唯一索引的 `23505`。

借車交易依序鎖定借車者帳號與開放時段，再讀取目前時間及租借狀態。還車交易也鎖定同一筆時段，且在同一筆交易內保存照片及更新租借。後續關閉或編輯時段的交易也應使用同樣的時段鎖。若交易同時需要鎖定借車者帳號，應先鎖定帳號。
