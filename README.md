# 台大 P2P 單車互助平台

資料庫管理（115-1）期末專案，第 21 組。學生把閒置的私人單車開放給同學即時接力借用，不涉及金錢，以雙向信用評分維持責任感。服務範圍為國立臺灣大學校本部。

前端 React＋Vite，後端 Node.js，關聯式資料庫 PostgreSQL，NoSQL 為 MongoDB（記錄搜尋事件供分析）；前後端以 `/api` 溝通。

## 安裝與執行
需要 Node.js 20 以上、PostgreSQL 14 以上、MongoDB 6 以上（預設 `mongodb://127.0.0.1:27017`，須先啟動，否則後端無法啟動）、Python 3（含 pandas）。

```bash
npm install && npm --prefix backend install

# 1. 資料庫與環境變數（載入資料與啟動後端須使用同一個 NTUBIKE_LOCK_KEY）
createdb ntu_bike
export NTUBIKE_DATABASE_URL=postgresql://localhost/ntu_bike
export NTUBIKE_LOCK_KEY=$(openssl rand -hex 32)

# 2. 建立資料表、產生並載入資料（約 1 分鐘）
npm run db:migrate
(cd data && python3 data_generate.py)
psql "$NTUBIKE_DATABASE_URL" -f data/ntu_p2p_bike_massive.sql
npm run db:postload
npm run db:seedsearch          # 以租借資料產生示範搜尋事件，載入 MongoDB（可重複執行）

# 3. 啟動
npm --prefix backend start     # 後端 http://127.0.0.1:3001（須在上面設定環境變數的終端機）
npm run dev                    # 前端，另開終端機；開啟其顯示的網址
```

搜尋分析：`npm run analyze:searches`（熱門地標與關鍵字、搜尋無結果、搜了沒借車）；MongoDB 位置不同時設定 `NTUBIKE_MONGODB_URL`。

`npm run build` 為型別檢查與正式建置。不連後端、只看前端假資料：`VITE_API=mock npm run dev`。

## 示範
- 後端模式：任一使用者學號皆可登入，密碼 `demo1234`。業務經營者（後台）：`B11611044`。營運時間為 07:00–22:00，其餘時間沒有可借的車。
- 註冊：學號須為學士班格式（`B`＋入學年 10–15＋系所代碼前 3 碼＋3 碼流水號，例如系所代碼 9010 的學號為 `B12901xxx`），且須與所選系所相符。
- 假資料模式：`B12901001` 王小明（車主與借車者）、`B11501007` 吳冠廷（信用偏低，借車被擋下）、`admin01`（後台）。

簡短示例：登入 → 地圖點選附近單車 → 立即借用 → 查看大鎖密碼 → 還車（拍照並通過定位驗證）→ 給予評價。

展示或錄影時若要假裝成其他時間：`npm run db:clock -- "2026-12-16 15:00"`，重啟後端並重新整理頁面（`--reset` 還原）。

## 結構
- `src/`：前端；`src/api/` 為資料入口（`http.ts` 真後端、`impl.ts` 假資料）。
- `backend/`：API 與 `migrations/`；`data/`：資料產生器與輸入資料。
- `docs/worklog.md`：工作紀錄；`ref/`：計畫書與課程說明。
