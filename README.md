# 台大 P2P 單車互助平台

資料庫管理（115-1）期末專案，第 21 組。學生把閒置的私人單車開放給同學即時接力借用，不涉及金錢，以雙向信用評分維持責任感。服務範圍為國立臺灣大學校本部。

前端可單獨以 mock 資料執行，也可連線真實後端（Node.js + PostgreSQL，YouBike 歷史快照存於 MongoDB）。

## 安裝與執行

需要 Node.js 20 以上。

### 只跑前端（mock，不需資料庫）
```bash
npm install
npm run dev      # 開啟終端機顯示的網址（手機瀏覽器可用區網位址）
npm run build    # 型別檢查與正式建置
```

### 前端、後端、資料庫一起跑（單機）
需要 PostgreSQL 14 以上、Python 3.8 以上（產生資料集，不需額外套件）；MongoDB 為**必要**（YouBike 歷史快照與借車搜尋紀錄存放處，未設定或連不上時後端不會啟動）。
資料庫的安裝與啟動、用 pgAdmin 或 Compass 檢查資料表內容，見 [`docs/local_setup.md`](docs/local_setup.md)。

```bash
npm install && npm --prefix backend ci

createdb ntu_bike
export NTUBIKE_DATABASE_URL=postgresql://localhost/ntu_bike   # Linux 需帳密時：postgresql://使用者:密碼@localhost/ntu_bike
export NTUBIKE_LOCK_KEY="$(openssl rand -hex 32)"      # 加密大鎖密碼用；重啟時沿用同一把
export NTUBIKE_MONGODB_URL=mongodb://127.0.0.1:27017   # 必要

# MongoDB 需先安裝並啟動（預設埠 27017）
npm run db:setup     # 產生資料集、套用 migration、載入資料庫（約 30 秒）
npm run api          # 後端 http://127.0.0.1:3001（保持執行）
npm run dev:http     # 另開終端機：前端連線真實後端
```

- 資料集由 `npm run data:generate` 產生（見 `data/README.md`），輸出在 `data/generated/`（不進版控）。
- 「進行中」的開放時段與借用中的租借是依載入當下時間建立的，**需在營運時間（07:00–22:00）載入**；展示前請重新執行 `npm run db:load`。
- 要在營運時間外展示或測試，可平移資料庫的應用程式時鐘（新連線生效，不需改系統時間）：
  `psql ntu_bike -c "ALTER DATABASE ntu_bike SET app.clock_offset = '10 hours'"`，瀏覽器端也需對應調整時間。
- 後端的 API 清單見 `docs/api_contract.md`；端對端檢查：`node backend/dev/smoke-test.mjs`（含兩個會話同時搶車）。

### 展示：兩個前端同時搶同一台車
1. 開兩個瀏覽器視窗（或一般與無痕視窗），分別登入 `B11901003` 與 `B12102008`（密碼 `demo1234`）。
2. 兩邊都進入同一台共享車的詳情頁，按「立即借用」→「確認借用」，盡量同時按下。
3. 只有一人借用成功；另一人收到「此單車已被其他同學借用，請稍後再試」。併行控制由 PostgreSQL 交易與鎖（`borrow_slot`）保證。

## 示範
登入頁下方有示範帳號（密碼皆為 `demo1234`）：
- `B12901001` 王小明：同時是車主與借車者，有開放中的單車與借用紀錄。
- `B11501007` 吳冠廷：借車者信用偏低，借車會被擋下。
- `admin01`：業務經營者，進入後台。

簡短示例：以王小明登入 → 地圖點選附近單車 → 立即借用 → 查看大鎖密碼 → 還車（帳號頁開啟「展示模式」可略過營運時間並模擬定位）→ 給予評價。

## 結構
- `src/api/`：資料入口（`impl.ts` mock、`http.ts` 真後端，依 `VITE_API` 切換）；`src/types/`：型別（依資料字典）。
- `backend/`：Node.js HTTP API、PostgreSQL migration、資料載入器與檢查腳本。
- `data/`：資料集產生器、台大地標與 YouBike 資料（說明見 `data/README.md`）。
- `src/pages/`、`src/components/`：畫面與元件。
- `docs/screens_and_navigation.md`：畫面分工與決策；`docs/local_setup.md`：本機執行與檢查資料；`docs/api_contract.md`：API 清單；`docs/integration_plan.md`：整合計畫；`docs/worklog.md`：工作紀錄。
- `ref/`：計畫書與課程說明。
