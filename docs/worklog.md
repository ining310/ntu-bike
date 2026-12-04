# 工作紀錄

## 2026-11-21
### ining310
- 建立專案 `CLAUDE.md`、風格預覽（主色比較，選定石墨）。
- 開 `feat/frontend-v1`，建置前端第一版：Vite + React + TypeScript + Tailwind v4、React Router。
- 資料層：`src/api/` 以 localStorage 實作 mock（型別依計畫書資料字典），含接力借用、信用門檻、還車定位驗證、開放時段規則、檢舉停權等業務規則；回傳值一律複製，行為等同真實 API。
- 示範資料：14 位使用者、12 台單車、約 50 筆歷史租借與評價、10 個地標、8 個 YouBike 站點與歷史快照；每日自動重建以維持開放時段有效。
- 使用者畫面：登入／註冊、地圖（含 YouBike 備援）、單車詳情與借用、借用中、還車、評價、我的單車、開放借用、紀錄、帳號、榮譽榜、檢舉。
- 後台畫面：檢舉處理、使用者與停權、地標維護、淨空排程維護。
- 以 Playwright（iPhone 390x844）驗證主要流程，無主控台錯誤。
- 修正：CARTO 底圖需要 API key，改用 OpenStreetMap 圖磚；mock 回傳改為複製，避免畫面持有的資料被即時改動。

## 2026-12-02
### ining310
- 地圖：「共享車」「YouBike」改為可獨立開關的圖層（預設皆顯示、至少保留一種），兩者混排於同一地圖、輪播與列表；篩選膠囊依啟用圖層出現。
- 訪客唯讀：未登入可瀏覽地圖、車輛詳情、評價、榮譽榜；寫入或個人頁（借用、我的單車、紀錄、帳號、還車、檢舉）需登入，登入後回到原頁。訪客的借用按鈕顯示「登入以借用」，底部導覽以「登入」取代個人分頁。
- API：`listOpenSlots`、`getSlotView`、`listReviews`、`getLeaderboard` 不再要求登入；`getActiveRental` 訪客回傳 null。`/youbike` 改導向地圖。
- 地圖標記：共享車改為小圓點（選中放大）、不聚合；YouBike 站點改為圓形數字（可借車數，少於等於 3 輛警示色、0 輛灰色），僅站點聚合。使用中的時段不再顯示於地圖與列表；原「可借 3 小時以上」改為可借 1／3／5 小時以上篩選。
- 移除獨立的 YouBike 頁（`/youbike`），功能併入地圖圖層。
- 歸還時間篩選改為雙把手範圍滑桿（07:00–22:00，半小時為單位），於膠囊開啟的底部面板操作。

### FRANKLIANGYU
- 新增資料產生器第一版 `data/data_generate.py`，依計畫書資料字典產生 12 張表（USER 1,000 筆、BIKE 500、AVAILABLE_SLOT 5,000、RENTAL 10,000 等），輸出 CSV 與 SQL。
- 新增台大學士班系所 `data/ntu_departments_only_bachelor.json`、全系所 `data/ntu_departments.json`，以及台大周邊 162 個 YouBike 站點 `data/stations_ntu_2026-10-26.csv`。

## 2026-12-03
### hyuchi123
- 新增 PostgreSQL 租借 schema、`borrow_slot` 交易、隔離的示範資料及兩連線搶車的驗證步驟。
- 以 PostgreSQL 18 驗證兩個連線同時借用同一時段時，只有一筆進行中租借，另一個連線收到 `SLOT_IN_USE`。
- 新增 Node HTTP API，支援登入、地圖查詢、解鎖、借還車、紀錄與評價。補上雙會話 HTTP 驗證步驟與前端 API 接入約定。
- 新增車主開放時段 API，驗證營運時間、地標、校園範圍和停放照片，並在交易中處理重複上架及已到期時段。

### ining310
- 開 `feat/ui-redesign`，依互動原型改版介面；先更新 `docs/screens_and_navigation.md`（底部面板版地圖、開放借用、調整位置、單車圖）。
- 地圖（探索）：底部面板三段高度，面板內為分段切換（全部、共享車、YouBike）、排序、列表；收起時顯示「最快取車」或選取項目摘要。搜尋改為全螢幕（最近搜尋、附近地標），篩選收進浮動按鈕。底部導覽加文字標籤，「地圖」改名「探索」。
- 單車圖：新增 `BikeArt`（SVG，依顏色特徵換色），列表與開放借用改用它取代照片佔位。
- Mock API：新增 `listRecentSearches`／`addRecentSearch`／`clearRecentSearches`（借車搜尋紀錄）、`getParkingDemand`／`getParkingScore`（依時段計算 14 公尺格狀需求與前三名）。
- 開放借用：單車選擇（單台顯示、多台可選，不能開放者變淡並寫原因）、地圖預覽、地標選單與淨空提醒、歸還時間（± 30 分鐘與快選）、還車範圍、照片；新增「調整位置」全螢幕步驟（離散熱力格、07:00–22:00 時間滑桿、前三名與預估被借機率）。移除不再使用的 `SlotCard`。
- 其餘頁面對齊新版：我的單車卡片改用 `BikeArt` 縮圖，未開放的單車直接有「開放借用」按鈕；紀錄卡片加單車縮圖；新增單車加即時預覽。車輛詳情、評價、榮譽榜、登入、註冊、借用中、還車、帳號、檢舉與後台原本已符合設計稿，未再改動。
- 介面調整：我的單車頁「開放借用」改為未開放單車卡片內的外框按鈕（本頁無實心按鈕），新增單車改為清單末的虛線卡片，縮圖加內距與圓角；地圖「最快取車」卡片副標分兩行，避免「換車中等」斷行；地圖版權標示改貼在底部面板上緣（`--sheet-h`）；開放借用的歸還時間標題在預設營運結束時不再重複寫「最晚 22:00」。

### Yoyokao
- 修改檔案：`data/data_generate.py`。
  - 學號格式：修正 `USER.User_id` 為台大學士班標準 9 碼（`B` + 2 碼入學年 `11`–`15` + 對應 `ntu_departments_only_bachelor.json` 的 3 碼系所代碼 + 3 碼流水號，分組系所首碼對應組別碼），全數去重並保留既有 4 位組員 Admin 帳號。
  - 約束與重現性：`REPORT.Report_Type` 由 `'Password Leak'` 修正為資料字典規定之 `'Password_Leak'`；加入 `random.seed(42)` 確保結果可重現。
  - 地標與距離約束：`LANDMARK` 改由 `data/ntu_landmarks.json` 載入真實台大校本部地標；`AVAILABLE_SLOT.Allowed_Radius` 依計畫書調整為 `10–500` 公尺（每 10 公尺為單位）；`Init_Lat`／`Init_Lng` 改於對應地標周邊 50 公尺內均勻取點（不再與 `Allowed_Radius` 綁定）；`RENTAL` 已歸還紀錄之 `Return_Lat`／`Return_Lng` 改嚴格落在所屬時段 `Init_Lat`／`Init_Lng` 的 `Allowed_Radius` 公尺內，且所有座標均驗證位於台大校本部邊界（對齊 `src/lib/config.ts` `CAMPUS_BOUNDS`）。
  - 待後續處理：時間區間重疊、跨表狀態衝突與資料真實度調整。
- 新增檔案：`data/fetch_ntu_landmarks.py`、`data/ntu_landmarks.json`。
  - 呼叫 OpenStreetMap Overpass API（`out center;`）抓取台大校本部範圍內具中文名稱之館舍與地標座標，篩選 30 個代表性地標寫入 `data/ntu_landmarks.json`（保留 `src/api/seed.ts` 既有 10 個地標，並涵蓋主要教學館舍、熱門地標與企劃書淨空排程提及之明達館、機械系館、植物標本館）。

## 2026-12-04
### Yoyokao
- 合併遠端 `origin/main` 最新後端 PostgreSQL migration 進度至 `feat/data-generation`。
- 修改 `data/data_generate.py` 對齊後端 PostgreSQL Schema 與跨表一致性（維持單一 SQL 輸出與既有密碼佔位格式）：
  - 表名對齊：將 `USER` 改為 `app_user`（對應後端 `001_rental_tables.sql`）。
  - 併行與唯一約束：產生 `RENTAL` 時同步控管 `active_slots_for_rentals` 與 `active_borrowers`，確保同一開放時段與同一借車者各自最多僅有一筆 `Ongoing` 或 `Overdue` 租借。
  - 時區與時間軸：所有時間戳記統一加上 `+08:00`；`AVAILABLE_SLOT` 嚴格落在台北時間同日 `07:00–22:00` 且同車歷史與進行中時段不重疊；`RENTAL` 依所屬時段區間接力產生且同槽、同借車者均不重疊；`CLEARANCE_SCHEDULE` 依 `Planned`／`Completed`／`Cancelled` 對齊日期並優先涵蓋明達館、機械系館、植物標本館。
  - 跨表狀態一致性：排除 Admin 帳號與停權／維修／下架實體參與進行中交易；排除自借與自檢舉；`Cancelled` 時段無租借、`Closed` 時段僅含 `Returned`、`Open` 時段僅允許 `Ongoing`、`Unreturned` 時段與 `Overdue` 租借一對一對應；`REPORT` 有綁租借者皆為真實當事人且 `Created_At >= Start_At`，`Upheld` 檢舉對象均對應 `Deleted` 帳號。
  - 序列同步：於 `ntu_p2p_bike_massive.sql` 尾端補上 `bike.bike_id`、`landmark.landmark_id`、`available_slot.slot_id`、`rental.rental_id` 之 `setval(pg_get_serial_sequence(...))` 同步語法。
- 改用台大總務處官方地圖 WFS 新版圖層整合更新 `data/fetch_ntu_landmarks.py` 與 `data/ntu_landmarks.json`（由 30 筆擴充為 **143 筆**）：
  - 篩選與對齊規則：限定公館校本部範圍（`25.0105–25.0245, 121.5325–121.5475`），排除農牧設施、後勤機電、倉庫、公廁、警衛室、空名、重複名與 `澤霖館` 錯字；車棚僅保留 4 個獨立大型車棚（`四號館車棚`、`第五車棚`、`第七車棚`、`第八車棚`），移除宿舍細分車棚；另以 OSM Overpass API 補齊 WFS 缺漏之 `舟山路口` 與 `辜振甫先生紀念圖書館`（合計 WFS 141 筆 + Overpass 2 筆）。
  - 保留 `src/api/seed.ts` 既有 10 個地標名稱（確保 `getParkingDemand` 的 `commute`／`study`／`meal` 需求曲線正常觸發），並同步更新 `data/data_generate.py` 之 `CLEARANCE_SCHEDULE` 對應 `明達館`、`機械工程館`、`植物標本館`。

### ining310
- 新增 `docs/integration_plan.md`：資料集進資料庫、補齊 API、前後端整合的計畫；YouBike 歷史改用真實 availability 檔 10/20 白天資料進 MongoDB（10/23 資料凍結不用）。
- 開 `feat/integration`：資料集進資料庫、補齊 API、前後端串接。決定沿用 Node http + pg；NoSQL 用 MongoDB 存 YouBike 歷史。
- 後端：migration 005（clearance_schedule、report、ybike_station、`sweep_slots`、`app_now`）；新增帳號、單車、時段修改與結束、地標與淨空、檢舉、榜單、後台、YouBike 共 29 條路由（含健康檢查），連同原有共 45 條（見 `docs/api_contract.md`）。
- 載入器 `backend/dev/load-dataset.mjs`、migration 執行器、端對端檢查 `backend/dev/smoke-test.mjs`（39 項，含兩會話搶車）。
- 前端：`src/api/http.ts` 與 `VITE_API=http` 切換；停放需求與搜尋紀錄抽成 `parking.ts`、`recent.ts`；Vite 將 `/api` 轉到後端。以 Playwright 驗證登入、探索、借車、解鎖、還車、評價、新增單車、開放與修改與結束時段、檢舉、後台頁面無主控台錯誤，兩個瀏覽器同時借同一台車只有一人成功。
- README 補單機執行步驟與併行展示步驟；新增 `docs/api_contract.md`。
- 新增技術文件 `docs/technical_document.md`：架構、資料庫設計、併行控制、API 與安全、NoSQL、資料集、前端架構、規則對照與已知限制。
- MongoDB 改為必要元件（移除 PostgreSQL 備援與 `ybike_history` 表）：借車搜尋紀錄改存 MongoDB（`search_history`，`/api/searches`，每人最近 5 筆，換裝置仍在）；`NTUBIKE_MONGODB_URL` 未設定或連不上時後端與載入器直接報錯。端對端檢查增為 43 項。
- 單車詳情移除「取車後可查看上一棒還車照片」與「免費互助，不涉及金錢」兩列說明。
- 建議停放地點改由資料庫統計：新增 `GET /api/parking/demand`、`/api/parking/score`（由歷史租借與開放時段統計熱力與預估被借機率），前端真後端模式不再用前端模擬曲線。端對端檢查增為 47 項。
- 修改 `data/data_generate.py`、新增 `data/ybike_history_ntu_2026-10-20.jsonl.gz`、`data/README.md`（ining310）：
  - 輸出 `data/generated/*.csv` 供後端載入器使用；不再依賴 pandas；歷史時段與租借皆已結束，進行中的資料改由載入器依當下時間建立。
  - `YBIKE_HISTORY` 改用真實的 TDX 2026-10-20 白天每分鐘快照（145,476 筆）。
  - 地標與時段、租借開始時間依人流與需求曲線加權，讓建議停放地點的統計有可辨識的分布。
  - 與 `cdad367` 版本的差異：未移植「排除停權、維修、下架單車參與交易」與「`Upheld` 檢舉對象須為已停權使用者」兩條跨表規則，待確認。
