# 資料集、後端與前端整合計畫

目標：資料集進 PostgreSQL、補齊缺的 API、前後端一起在單機跑起來，並能展示兩個前端同時搶車。
截止：12/14 23:59 繳交，12/16 展示。

## 完成狀態（2026-12-04，分支 `feat/integration`，尚未合併）

- 階段 0：資料產生器已改為一致的歷史資料（不需等同學修；改動見 commit，建議請資料生成同學 review）。
- 階段 1–2：migration 005 與載入器完成，12 張表載入成功（RENTAL 10,000、YBIKE_HISTORY 145,476 筆在 MongoDB）。
- 階段 3：缺的 API 全部補齊（見 `docs/api_contract.md`），`backend/dev/smoke-test.mjs` 39 項通過。
- 階段 4：`src/api/http.ts` 與 `VITE_API=http`；以 Playwright 在真後端上驗證主要畫面與流程。
- 階段 5：README 補單機步驟與併行展示步驟。未做：`docker compose`（開發環境無 Docker）；本機尚未在 Windows／macOS 上試跑安裝步驟。

## 現況（整合前）

- 後端（`main`）：Node http + pg，6 張表（department、app_user、bike、bike_feature、landmark、available_slot、rental、rating 加 app_session、rental_photo、slot_photo），16 條路由，涵蓋登入、時段查詢與建立、借還車、鎖密碼、評價、使用者資料。
- 前端：`src/api/` 有 47 個函式，全部走 mock（`impl.ts`）。
- 資料集（`origin/feat/data-generation`）：12 張表的 CSV／SQL 產生器，但內部不一致（見下），且欄位與後端 schema 不同。

## 缺口

| 類別 | 缺什麼 |
|---|---|
| 資料表 | clearance_schedule、report、ybike_station、ybike_history；LANDMARK 缺 center／status 之外的對應 |
| 帳號 | register、listDepartments、lookupUserName |
| 地標與淨空 | listLandmarks、getClearanceAlerts、listMyClearanceAlerts |
| 單車 | listMyBikes、getBikeDetail、createBike、updateBike（含鎖密碼、狀態） |
| 時段 | getSlotForEdit、updateSlot、closeSlot、定時把逾期時段標 Unreturned、租借標 Overdue |
| YouBike | listStations（含換車率聚合） |
| 檢舉 | createReport、listMyReports |
| 榜單 | getLeaderboard |
| 後台 | adminListReports、adminResolveReport、adminListUsers、adminSuspendUser、地標與淨空排程的新增／修改／下架（共 9 個） |
| 搜尋與建議 | 最近搜尋 3 個（MongoDB）、停放熱力 2 個（由歷史租借統計）、devResetData（只在 mock） |

## 已決定事項（全部採用建議）

1. **後端是否沿用同學的 Node http + pg？**（決定：沿用。）已有交易、鎖順序、加密、session，換框架等於重做；缺的 API 照他的 `routes` 陣列格式補即可。代價是手寫路由較囉嗦，但 20 多條不難。
2. **NoSQL 場景。** 課程要求至少一個。決定：用 **MongoDB 存 YBIKE_HISTORY 快照**（時間序列、寫多讀聚合），或 **Redis 存 session 與最近搜尋**。前者最貼近題意、展示效果好，後者最省工。決定：MongoDB 存 YouBike 歷史，換車率由聚合管線算出。
3. **資料集進庫方式。** 決定：不直接餵他的 SQL，改寫 **一支 Python 載入器**，讀產生器輸出的 CSV，轉成後端 schema（`app_user`、加密鎖密碼、真正的密碼雜湊）後寫入。理由是兩邊 schema 本來就有差，由載入器一處轉換比改兩邊都省。替代方案是改後端 schema 去貼資料集，風險較大。
4. **多筆進行中租借是否保留。** 資料集有同一借車者同時多筆進行中，後端有唯一索引禁止。決定：**保留後端規則**（前端也有 `ALREADY_BORROWING`），資料集修正。
5. **YouBike 歷史來源。** 已決定：**不用亂數產生**，載入真實的 `availability_ntu_2026-10-20.jsonl.gz`（台大周邊 162 站、每分鐘、週二）中 **07:00–22:00（臺北時間）** 的資料，約 14.6 萬筆，進 MongoDB，欄位對應 YBIKE_HISTORY（站點、時間、可租車數、可還車位數，UTC 轉臺北時間）。換車率由相鄰快照的車數變化聚合。
   - 選 10/20 的理由：平日中換車率最高，站點之間差異最明顯；10/26 整體偏低（中位數約為 10/19–10/21 的六成），但站點相對排名相近。
   - 不用 10/23：從凌晨 2 點起各站車數整天不變，是來源資料凍結。
   - 即時資訊單次快照（`youbike_immediate_*.json`）只有一個時間點，不用於歷史，僅可核對站名與車位數。
   - 載入時依 `StationID` 對應 YBIKE_STATION，並依服務範圍篩掉水源校區等校外站。一天的 gz 約 2 MB，可放進 `data/`，載入器直接讀取。
6. **鎖密碼與展示帳號。** 決定：載入器對所有使用者設同一組 demo 密碼（寫在 README），鎖密碼用後端的加密金鑰加密。
7. **前端 API 切換方式。** 決定：`src/api/index.ts` 加環境變數 `VITE_API=mock|http`，預設 mock，這樣後端壞了前端仍能獨立展示（符合 CLAUDE.md）。

## 階段

### 0. 準備（先做，約半天）
- 與負責資料生成的同學對齊第 3、4、5 點，並請他們修以下錯誤：Python 3.11 f-string 語法、租借時間不在時段內、進行中租借與時段狀態不符、借自己的車、重疊租借。
- 合併 `origin/feat/data-generation` 到 `main`（先問你）。

### 1. Schema 補齊（後端）
- 新 migration：clearance_schedule、report、ybike_station；landmark 補欄位；索引依計畫書（部分唯一索引已有）。
- YBIKE_HISTORY 依第 2、5 點進 MongoDB；借車搜尋紀錄也存 MongoDB。MongoDB 為必要元件，無備援。

### 2. 資料載入器
- `data/load_to_db.py`：產生器 CSV → 轉換 → 寫入；可重複執行（先清空）。
- 驗證查詢：筆數、外鍵、每車一個進行中時段、每時段一個進行中租借、每人一筆進行中租借。
- 完成標準：RENTAL ≥ 10,000 筆，報告可列出每表筆數與資料來源。

### 3. 補 API（依優先序）
1. 帳號與查詢：register、departments、landmarks、clearance alerts。
2. 車主流程：bikes（列表、詳情、新增、修改）、slots（編輯、修改、結束）。
3. 逾期處理：定時工作（或每次查詢時惰性更新）把過期時段標 Unreturned、租借標 Overdue。
4. YouBike：stations 與換車率聚合。
5. 檢舉與榜單。
6. 後台 9 個。
7. 停放熱力與最近搜尋：熱力由後端依歷史租借與時段統計（`/api/parking/*`）；最近搜尋存 MongoDB（`/api/searches`）。
- 每條都沿用前端 `src/api/impl.ts` 的回傳型別，欄位名在 API 層 snake_case ↔ camelCase 轉換。

### 4. 前端接真後端
- 新增 `src/api/http.ts` 實作同一組函式；`VITE_API` 切換；Vite 設 `/api` proxy 到後端；cookie session 已是 SameSite=Strict、Path=/api，同源 proxy 可直接用。
- 錯誤碼對映：後端 `SLOT_IN_USE`、`ALREADY_BORROWING` 等對到前端 `ApiError`。
- 圖片：上傳停放照與還車照（目前後端用 slot_photo、rental_photo）；前端改成 multipart 或 base64，與後端對齊。
- 逐頁驗證，優先順序：登入 → 探索 → 借車 → 還車 → 我的單車 → 開放借用 → 後台。

### 5. 整合驗證與展示
- 單機啟動腳本：`docker compose`（PostgreSQL＋MongoDB）或 README 逐步指令；一鍵 seed。
- 併行展示：兩個瀏覽器分頁（兩個帳號）同時按「立即借用」，一個成功、一個得到「已被借走」。
- Playwright 腳本跑主流程截圖，抓主控台錯誤。
- README 補安裝、示範帳號、展示步驟（助教安裝失敗會扣分）。

## 分工建議
- 你：前端 `http.ts`、頁面驗證、環境變數與 proxy。
- 後端同學：schema、API、逾期工作、併行展示。
- 資料生成兩位：修產生器、載入器、YouBike 歷史。
- 我可代寫的部分：載入器、補 API、`http.ts`；但後端檔案屬於同學，建議開新分支、由他們 review。

## 風險
- 後端與資料集兩邊 schema 漂移：以後端 migration 為準，載入器吸收差異。
- 時間：補 API 與接前端是主要工時，建議 12/8 前完成階段 1–3，12/11 前完成階段 4，之後只修錯與準備展示。
- 圖片儲存：先用資料庫或本機檔案，不要引入雲端儲存。
