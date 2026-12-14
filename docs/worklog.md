# 工作紀錄

## 2026-11-21
- 建立專案 `CLAUDE.md`、風格預覽（主色比較，選定石墨）。
- 開 `feat/frontend-v1`，建置前端第一版：Vite + React + TypeScript + Tailwind v4、React Router。
- 資料層：`src/api/` 以 localStorage 實作 mock（型別依計畫書資料字典），含接力借用、信用門檻、還車定位驗證、開放時段規則、檢舉停權等業務規則；回傳值一律複製，行為等同真實 API。
- 示範資料：14 位使用者、12 台單車、約 50 筆歷史租借與評價、10 個地標、8 個 YouBike 站點與歷史快照；每日自動重建以維持開放時段有效。
- 使用者畫面：登入／註冊、地圖（含 YouBike 備援）、單車詳情與借用、借用中、還車、評價、我的單車、開放借用、紀錄、帳號、榮譽榜、檢舉。
- 後台畫面：檢舉處理、使用者與停權、地標維護、淨空排程維護。
- 以 Playwright（iPhone 390x844）驗證主要流程，無主控台錯誤。
- 修正：CARTO 底圖需要 API key，改用 OpenStreetMap 圖磚；mock 回傳改為複製，避免畫面持有的資料被即時改動。

## 2026-12-02
- 地圖：「共享車」「YouBike」改為可獨立開關的圖層（預設皆顯示、至少保留一種），兩者混排於同一地圖、輪播與列表；篩選膠囊依啟用圖層出現。
- 訪客唯讀：未登入可瀏覽地圖、車輛詳情、評價、榮譽榜；寫入或個人頁（借用、我的單車、紀錄、帳號、還車、檢舉）需登入，登入後回到原頁。訪客的借用按鈕顯示「登入以借用」，底部導覽以「登入」取代個人分頁。
- API：`listOpenSlots`、`getSlotView`、`listReviews`、`getLeaderboard` 不再要求登入；`getActiveRental` 訪客回傳 null。`/youbike` 改導向地圖。
- 地圖標記：共享車改為小圓點（選中放大）、不聚合；YouBike 站點改為圓形數字（可借車數，少於等於 3 輛警示色、0 輛灰色），僅站點聚合。使用中的時段不再顯示於地圖與列表；原「可借 3 小時以上」改為可借 1／3／5 小時以上篩選。
- 移除獨立的 YouBike 頁（`/youbike`），功能併入地圖圖層。
- 歸還時間篩選改為雙把手範圍滑桿（07:00–22:00，半小時為單位），於膠囊開啟的底部面板操作。

## 2026-12-03
- 新增 PostgreSQL 租借 schema、`borrow_slot` 交易、隔離的示範資料及兩連線搶車的驗證步驟。
- 以 PostgreSQL 18 驗證兩個連線同時借用同一時段時，只有一筆進行中租借，另一個連線收到 `SLOT_IN_USE`。
- 新增 Node HTTP API，支援登入、地圖查詢、解鎖、借還車、紀錄與評價。補上雙會話 HTTP 驗證步驟與前端 API 接入約定。
- 新增車主開放時段 API，驗證營運時間、地標、校園範圍和停放照片，並在交易中處理重複上架及已到期時段。
- 開 `feat/ui-redesign`，依互動原型改版介面；先更新 `docs/screens_and_navigation.md`（底部面板版地圖、開放借用、調整位置、單車圖）。
- 地圖（探索）：底部面板三段高度，面板內為分段切換（全部、共享車、YouBike）、排序、列表；收起時顯示「最快取車」或選取項目摘要。搜尋改為全螢幕（最近搜尋、附近地標），篩選收進浮動按鈕。底部導覽加文字標籤，「地圖」改名「探索」。
- 單車圖：新增 `BikeArt`（SVG，依顏色特徵換色），列表與開放借用改用它取代照片佔位。
- Mock API：新增 `listRecentSearches`／`addRecentSearch`／`clearRecentSearches`（借車搜尋紀錄）、`getParkingDemand`／`getParkingScore`（依時段計算 14 公尺格狀需求與前三名）。
- 開放借用：單車選擇（單台顯示、多台可選，不能開放者變淡並寫原因）、地圖預覽、地標選單與淨空提醒、歸還時間（± 30 分鐘與快選）、還車範圍、照片；新增「調整位置」全螢幕步驟（離散熱力格、07:00–22:00 時間滑桿、前三名與預估被借機率）。移除不再使用的 `SlotCard`。
- 其餘頁面對齊新版：我的單車卡片改用 `BikeArt` 縮圖，未開放的單車直接有「開放借用」按鈕；紀錄卡片加單車縮圖；新增單車加即時預覽。車輛詳情、評價、榮譽榜、登入、註冊、借用中、還車、帳號、檢舉與後台原本已符合設計稿，未再改動。
- 介面調整：我的單車頁「開放借用」改為未開放單車卡片內的外框按鈕（本頁無實心按鈕），新增單車改為清單末的虛線卡片，縮圖加內距與圓角；地圖「最快取車」卡片副標分兩行，避免「換車中等」斷行；地圖版權標示改貼在底部面板上緣（`--sheet-h`）；開放借用的歸還時間標題在預設營運結束時不再重複寫「最晚 22:00」。
- 修改檔案：`data/data_generate.py`。
  - 學號格式：修正 `USER.User_id` 為台大學士班標準 9 碼（`B` + 2 碼入學年 `11`–`15` + 對應 `ntu_departments_only_bachelor.json` 的 3 碼系所代碼 + 3 碼流水號，分組系所首碼對應組別碼），全數去重並保留既有 4 位組員 Admin 帳號。
  - 約束與重現性：`REPORT.Report_Type` 由 `'Password Leak'` 修正為資料字典規定之 `'Password_Leak'`；加入 `random.seed(42)` 確保結果可重現。
  - 地標與距離約束：`LANDMARK` 改由 `data/ntu_landmarks.json` 載入真實台大校本部地標；`AVAILABLE_SLOT.Allowed_Radius` 依計畫書調整為 `10–500` 公尺（每 10 公尺為單位）；`Init_Lat`／`Init_Lng` 改於對應地標周邊 50 公尺內均勻取點（不再與 `Allowed_Radius` 綁定）；`RENTAL` 已歸還紀錄之 `Return_Lat`／`Return_Lng` 改嚴格落在所屬時段 `Init_Lat`／`Init_Lng` 的 `Allowed_Radius` 公尺內，且所有座標均驗證位於台大校本部邊界（對齊 `src/lib/config.ts` `CAMPUS_BOUNDS`）。
  - 待後續處理：時間區間重疊、跨表狀態衝突與資料真實度調整。
- 新增檔案：`data/fetch_ntu_landmarks.py`、`data/ntu_landmarks.json`。
  - 呼叫 OpenStreetMap Overpass API（`out center;`）抓取台大校本部範圍內具中文名稱之館舍與地標座標，篩選 30 個代表性地標寫入 `data/ntu_landmarks.json`（保留 `src/api/seed.ts` 既有 10 個地標，並涵蓋主要教學館舍、熱門地標與企劃書淨空排程提及之明達館、機械系館、植物標本館）。

## 2026-12-04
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

## 2026-12-06
- `data/data_generate.py`：「現在」改為執行時間，新增 `--now` 參數（原固定為 12/04 15:00）；逾期未還可發生在最近 5 天內；SQL 補上 `report`、`clearance_schedule` 序列同步。
- `data/README.md`：補充 `--now` 與相關規則。
- 後端資料庫：migration 005 補齊 clearance_schedule、report、ybike_station、ybike_history 四張表、`sweep_slots` 逾期處理與 `app_now()` 應用程式時鐘；新增 `db:migrate`、`db:clock`、`db:postload`（使用者統一 demo1234、單車鎖碼隨機加密）。
- 後端 API 由 16 個增至 43 個：帳號與註冊、地標、淨空提醒、單車與開放時段管理、檢舉、榮譽榜、後台（檢舉、使用者、地標、淨空排程）。
- 大鎖密碼只保留 `lock_password_encrypted`（計畫書的雜湊欄位無法支援借車後顯示），仍為 Not Null；產生器改輸出空字串佔位。
- README 改寫為安裝、啟動與示範步驟。

## 2026-12-07
- 前端串接後端（`feat/web-http`）：新增 `src/api/http.ts`；預設連線後端，`VITE_API=mock` 改用 mock。YouBike 站點、搜尋紀錄、停車熱力圖後端尚未提供，暫用 mock。
- `vite.config.ts` 加 `/api` 轉發（保留 Host 供後端比對 Origin）；連線後端時隱藏「重設示範資料」；移除車輛詳情兩行說明。
- 以 iPhone 尺寸瀏覽器對真後端驗證借車、解鎖、還車（照片與定位）、我的單車、紀錄、榮譽榜、檢舉與後台四頁，無主控台錯誤與 4xx／5xx。
- 照片：產生器只填檔名、無照片內容，載入後處理改為後端路徑；後端在有權限但無照片時回傳示意照片（權限條件不變）。
- 前端時間與後端同步：新增 `GET /api/time`，前端啟動時對時，倒數、相對時間與上架期限皆以後端時間為準（後端時鐘平移時畫面一致）。
- YouBike 歷史快照由 07:00–22:00 改為整天（232,956 筆，每站 1,438 筆），來源為 TDX 2026-10-20；與原檔逐行核對一致，更新 `data/README.md`。
- YouBike：新增 `GET /api/stations`，歷史快照以同一時刻重播，LAG 視窗函式計算近 2 小時換車率；換車快／慢門檻改為 30／12 輛每小時（依真實分佈），mock 同步放大。

## 2026-12-10
- MongoDB 搜尋事件（`feat/search-logs`）：新增 `backend/searchlogs.mjs`、`POST /api/search-logs`（可匿名）與 `GET /api/admin/analytics/searches`；啟動時須連得上 MongoDB。事件只新增不修改：`type`（landmark／keyword／area）、`landmark_id`（對應 PostgreSQL）、`keyword`、`search_location`（GeoJSON，僅 area）、`radius_m`、`results_found`、`timestamp`（app_now）。
- 分析：`npm run analyze:searches`（熱門地標、熱門關鍵字、搜尋無結果、地標 300 公尺內「搜尋此區域」無車熱點用 2dsphere、搜尋後 1 小時內是否借車以 id 連 PostgreSQL）；`npm run db:seedsearch` 由租借資料產生示範事件。
- 前端：地圖拖曳或縮放後顯示「搜尋此區域」，按下才限定列表並寫入事件；搜尋框送出時記錄 landmark 或 keyword。最近搜尋改為只存瀏覽器（`src/lib/recentSearches.ts`），不經 API。
- 註冊驗證（`feat/student-id-check`）：學號限學士班格式 `B`＋入學年 10–15＋3 碼系所代碼前綴＋3 碼流水號，且前綴須等於所選系所代碼的前 3 碼，否則回「學號與所選系所不符」；mock 只驗格式（系所代碼為英文縮寫）。已載入的 1,004 位使用者與 4 位組員帳號皆符合規則。

## 2026-12-10（推薦停放地點）
- 後端 `backend/parking.mjs`：`GET /api/parking/demand?hour=`（14 公尺熱力格、前三名、各 YouBike 站缺車程度）與 `GET /api/parking/score`（任一位置評估，先對齊所在格子中心，數值與熱力格一致）。只用平日歷史；需求 = 該時段附近 60 公尺內平均每小時借車次數 ×（1 ＋ 0.5 × 附近 150 公尺 YouBike 缺車程度）；前三名彼此至少相距 80 公尺；結果快取 30 分鐘。
- 前端：預估被借機率改為「平日每小時被借 N 次」；地圖可開關 YouBike 缺車站點；已過去的時段標示「已過」。

## 2026-12-10（自訂開始時間）
- 開放時段可指定開始時間（`feat/slot-open-time`）：`POST /api/slots`、`PATCH /api/slots/:id` 新增選填 `openAt`（不帶或 null＝立即；時段已開始則不可改）。須在營運時間 07:00–22:00、最多到明天、歸還期限與開始時間同日且至少晚 10 分鐘。建立時只關閉「已過期」的舊時段（原本以開始時間比較，開始時間可能是明天會誤關進行中的時段）。借車端沿用 `open_at <= 現在` 的條件，未開始的時段不顯示也不可借。
- 前端：表單新增「開始時間」（立即／指定時間，今天或明天）；非營運時間自動改為指定時間；車主頁與單車管理標示「尚未開始」；推薦位置的滑桿標示開放期間並預設在期間中間。mock 不支援開始時間。
- 同一台車仍須等目前時段結束（含借車者未歸還）才能再開放，規則不變。

## 2026-12-10（可搜尋選擇器）
- 新增可搜尋選擇器 `PickerSheet`／`PickerField`，取代註冊系所、開放借用停放地標、後台排程地標的原生下拉。

## 2026-12-10（移除 mock）
- 移除前端 mock（`impl.ts`、`seed.ts`、`store.ts`）與 `VITE_API`；`src/api/index.ts` 直接匯出 `http.ts`，共用型別移至 `shared.ts`。帳號頁移除「重設示範資料」，開放借用表單不再有展示模式的時間例外。前端一律連後端。


## 2026-12-10（整理與測試）
- 資料產生器的歷史資料只產生平日，與推薦停放地點只統計平日一致。
- 新增 `backend/env.mjs`，後端與 `npm run db:*` 自動讀取 `.env.local`；`.env.example` 放展示用 `NTUBIKE_LOCK_KEY` 與 socket 連線網址；README 補上啟動 PostgreSQL、MongoDB 的指令。
- 登入頁示範帳號改為資料庫實際存在的使用者，並加上用途說明。
- 搜尋地標時地圖移到該地標；搜尋關鍵字時移到最近的符合車輛。
- 開放借用頁的「開始時間」縮為兩列；`Segmented` 新增 `small`。
- 「我的單車」每台顯示被借次數與平均評價（`bikes.mjs` 的 `bikeView`、`MyBikesPage`）。

## 2026-12-11（週末不營運與期末報告）
- 營運日改為週一至週五：新增 migration `006_weekday_only.sql`（`borrow_slot` 加週末檢查、`available_slot` 加平日 CHECK），`slotTimes` 拒絕週末；開放借用頁在週末與「明天是週末」時顯示提示並停用送出；資料產生器在週末執行時不產生開放中與借用中的時段。
- 新增期末報告初版 `docs/report/report.tex`（含編譯後的 PDF 與 ER 圖）；參考資料（助教範例、老師批改整理）放入 `ref/`。分工與心得待補。

## 2026-12-13（模擬目前位置）
- 展示模式新增「模擬目前位置」：帳號頁開啟後可在地圖上點選校園內任一處（`SimLocationSheet`、`simPosition.ts`），地圖與距離排序以該處為起點。

## 2026-12-14（姓名遮罩、過去行程時間軸與資料產生器整理）
- 使用者姓名改為虛構中文姓名（`data/fake_names.py`，獨立亂數、固定種子，不影響其他資料）；畫面顯示他人姓名時遮蔽中間字（`maskName`，王○明），自己的名字與後台維持完整顯示。
- 「我的單車」詳情的「借用紀錄」改為「過去行程」：依開放時段分組，每個時段一條時間軸，借車者各一段色條（逾期為紅色斜紋），下方列出借車者、起訖與時長、評分（`SlotTimeline.tsx`，色票為 `index.css` 的 `--color-seg-1` 至 `--color-seg-5`）。
- 刪除未使用的 `data/nosql_data_generate.py`；搜尋事件由 `npm run db:seedsearch` 從 PostgreSQL 的租借資料產生。
- 移除未使用的 `backend/dev/prepare-http-demo.mjs`、`seed_borrow.sql`、`seed:http` 指令與 `lookupUserName`（舊的早期示範流程）。
- 文件整理：`backend/README.md` 只保留 API 對照與交易約定；`README.md` 新增資料庫備份與還原；`data/README.md` 修正歷史範圍、平日條件與輸入檔；`CLAUDE.md` 字重改為 400 至 700 並補姓名遮蔽規則；`screens_and_navigation.md` 補過去行程。
- `db:seedsearch`：查詢加排序，並以資料庫的 `app_now()` 取代系統時間為「現在」，同一份資料與時鐘下每次產生相同的 30,400 筆搜尋事件，MongoDB 不需另外備份；`data/backup/` 放入 12/9 15:00 的 PostgreSQL 備份。
- 地圖頁每 60 秒自動更新共享車與 YouBike 站點（`usePolling`，分頁在背景時暫停）。
- 全站最上方加系統時間橫條（`SystemClock`，後端時間）；各頁、提示與全螢幕頁面隨之下移。
- 畫面調整：借用失敗時確認視窗不關閉並顯示原因；還車頁加容許範圍圓圈與停放地標說明；照片加說明標籤；開放借用頁開始與歸還時間移到停放位置之上；探索頁收合時可從卡片上滑展開；帳號與登入頁將展示用區塊往下移。
- 報告：補上分工資訊、四位組員心得與展示影片連結（外部連結加框）；資料庫建置一節補上登入與照片表說明並重排資料量表格、索引一節補上 CREATE INDEX 範例、資料分析開頭改正各項使用的資料庫（同學修改）；重新編譯報告 PDF。
- 新增 MongoDB 搜尋事件備份 `data/backup/ntu_bike_search_logs_2026-12-09_1500.jsonl.gz`（30,400 筆），README 補上以 `mongoimport` 還原的指令；已在獨立資料庫還原並重跑 `analyze:searches`，結果與報告一致。
