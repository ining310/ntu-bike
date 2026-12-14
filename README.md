# 台大 P2P 單車互助平台

資料庫管理（115-1）期末專案，第 21 組。學生把閒置的私人單車開放給同學即時接力借用，不涉及金錢，以雙向信用評分維持責任感。服務範圍為國立臺灣大學校本部。

前端 React＋Vite，後端 Node.js，關聯式資料庫 PostgreSQL，NoSQL 為 MongoDB（記錄搜尋事件供分析）；前後端以 `/api` 溝通。

## 安裝與執行
需要 Node.js 20 以上、PostgreSQL 14 以上、MongoDB 6 以上（預設 `mongodb://127.0.0.1:27017`，須先啟動，否則後端無法啟動）、Python 3（含 pandas）。

```bash
npm install && npm --prefix backend install

# 0. 啟動 PostgreSQL 與 MongoDB（每次重開機後）
#    PostgreSQL：Ubuntu／WSL `sudo service postgresql start`；macOS `brew services start postgresql@14`
#    MongoDB：docker start ntubike-mongo || docker run -d --name ntubike-mongo -p 27017:27017 mongo:6

# 1. 資料庫與環境變數（.env.local 會被後端與 npm run db:* 自動讀取）
createdb ntu_bike
cp .env.example .env.local     # 資料庫或 MongoDB 位置不同時，編輯其中的 NTUBIKE_* 值
#   預設為 Ubuntu／WSL 的 socket 連線；macOS／Windows 或需要密碼時，將 NTUBIKE_DATABASE_URL 改為 postgresql://localhost/ntu_bike

# 2. 建立資料表、產生並載入資料（約 1 分鐘）
npm run db:migrate
(cd data && python3 data_generate.py --now "2026-12-09 15:00")
psql ntu_bike -f data/ntu_p2p_bike_massive.sql
npm run db:postload
npm run db:clock -- "2026-12-09 15:00"
npm run db:seedsearch          # 以租借資料產生示範搜尋事件，載入 MongoDB（可重複執行）

# 3. 啟動
npm --prefix backend start     # 後端 http://127.0.0.1:3001
npm run dev                    # 前端，另開終端機；開啟其顯示的網址
```

搜尋分析：`npm run analyze:searches`（熱門地標與關鍵字、搜尋無結果、搜了沒借車）；MongoDB 位置不同時設定 `NTUBIKE_MONGODB_URL`。

`npm run build` 為型別檢查與正式建置。前端一律連後端（`/api`），須先啟動 PostgreSQL、MongoDB 與後端。

## 示範
- 任一使用者學號皆可登入，密碼 `demo1234`。業務經營者（後台）：`B11611044`。營運時間為週一至週五 07:00–22:00，其餘時間（含週末）沒有可借的車。
- 註冊：學號須為學士班格式（`B`＋入學年 10–15＋系所代碼前 3 碼＋3 碼流水號，例如系所代碼 9010 的學號為 `B12901xxx`），且須與所選系所相符。

簡短示例：登入 → 地圖點選附近單車 → 立即借用 → 查看大鎖密碼 → 還車（拍照並通過定位驗證）→ 給予評價。

展示或錄影時若要假裝成其他時間：`npm run db:clock -- "2026-12-16 15:00"`，重啟後端並重新整理頁面（`--reset` 還原）。

## 資料庫備份與還原
備份為 2026-12-09 15:00 的資料（`data/backup/ntu_bike_2026-12-09_1500.sql`，由 `pg_dump` 匯出，含資料表結構、資料、可登入的帳號密碼與加密後的大鎖密碼），可取代上面第 2 步的 `db:migrate`、產生資料與載入：

```bash
createdb ntu_bike
psql -X -v ON_ERROR_STOP=1 ntu_bike -f data/backup/ntu_bike_2026-12-09_1500.sql
npm run db:clock -- "2026-12-09 15:00"   # 應用程式時鐘存在資料庫設定，不在備份檔內；設定後重啟後端
npm run db:seedsearch                    # 搜尋事件在 MongoDB，須先啟動 MongoDB；不在備份檔內
```

MongoDB 的搜尋事件（`search_logs`，30,400 筆）也有備份檔 `data/backup/ntu_bike_search_logs_2026-12-09_1500.jsonl.gz`，可取代上面的 `npm run db:seedsearch`（兩者內容相同；`db:seedsearch` 使用固定亂數種子，結果可重現）。以 Docker 的 MongoDB 容器還原（會先清空 `search_logs`）：

```bash
gunzip -c data/backup/ntu_bike_search_logs_2026-12-09_1500.jsonl.gz \
  | docker exec -i ntubike-mongo mongoimport --db ntu_bike --collection search_logs --drop
```

若 MongoDB 不是以 Docker 執行，改用本機的 `mongoimport --db ntu_bike --collection search_logs --drop`。索引由後端啟動或 `npm run analyze:searches` 連線時自動建立。

大鎖密碼以 `NTUBIKE_LOCK_KEY` 加密，須使用與 `.env.example` 相同的金鑰才能解開。

## 結構
- `src/`：前端；`src/api/` 為資料入口（呼叫後端 `/api`）。
- `backend/`：API 與 `migrations/`；`data/`：資料產生器與輸入資料。
- `docs/worklog.md`：工作紀錄；`ref/`：計畫書與課程說明。
