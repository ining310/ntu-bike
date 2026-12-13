# 台大 P2P 單車互助平台
DB115-1 期末專案，第 21 組

## 專案簡介
- 資料庫管理課程期末專案：以手機為主的 Web App（RWD，優先 iPhone 尺寸，桌機瀏覽器可用）。
- 服務範圍限國立臺灣大學校本部（不含水源校區等）。學生把閒置的私人單車開放給同學「即時接力借用」，不涉及金錢，以雙向信用評分維持責任感。
- 角色：一般使用者（User，可在車主／借車者之間切換）、業務經營者（Admin）。資料分析師與系統管理員**不使用本系統**，不用設計他們的功能。
- 規格來源（實作前先讀）：
  - `ref/DB115-1_project_proposal.pdf`：我們的計畫書（系統分析、ER、schema、資料字典）。**資料表、欄位、狀態值以它為準。**
  - `ref/DB115-1_project.pdf`：課程說明與評分標準。
- 重要日期：完整系統／報告／影片 12/14（週一）23:59 繳交；現場展示 12/16（週三）。

## 目前分工與範圍
- 四人分工：前端 1 人、後端 1 人、資料生成 2 人（Python pipeline，產生貼近真實的測試資料）；另有展示影片、簡報、書面報告需分頭完成。
- 技術已定案：關聯式資料庫 PostgreSQL、NoSQL 為 MongoDB（搜尋事件）、後端 Node.js（`backend/`）。
- 資料生成以 `data/README.md` 的真實 YouBike 資料為參考；API 以 `backend/api.mjs` 的路由為準，前端 `src/api/http.ts` 依此呼叫。
- 前端只透過 `src/api/` 呼叫後端 `/api`（已無 mock，須連真後端才能運作）；不直接 `fetch`、不寫死資料。
- 前端是純 SPA，只透過 API 取得資料；商業規則的最終驗證由後端負責，前端只做即時回饋與防呆。

## Git
- 沒被要求不要 push、不要改別人已 commit 的內容。
- `ref/` 是參考資料區（計畫書、說明、風格圖），不要修改其中檔案。
- `archive/` 若存在，是我個人草稿區，已列入 `.gitignore`，不要 commit、不要主動修改。
- 只在我要求時 commit，且**只 commit 我指定的範圍**（例如「staged」就只 commit staged，不要順手 `git add` 其他檔案）。

### 分支規則
- 我要求 commit 時，**先看目前在哪個分支**，不要直接 commit。
- 如果在 `main`，或在「已完成但還沒合併」、「和這次改動主題不符」的分支，先提醒我：要先合併，還是開新分支；並主動給分支名建議，等我回覆再 commit。
- 分支命名：`feat/`（功能）、`fix/`（修錯）、`docs/`（只改文件）、`chore/`（設定、工具）後面接簡短英文，例如 `feat/slot-create`。
- 一個分支只做一件事，做完合併後刪除；新分支從最新的 `main` 開。（本專案為多人協作，注意同學的分支，不要改到不屬於自己的檔案。）
- 合併前確認：`npm run build` 成功、`docs/worklog.md` 已補。（本專案暫無資料庫測試，後端定案後再補。）
- 合併方式用 merge commit（保留分次 commit 的歷史），合併前先問我。

## 環境
- 不要掃描專案以外的目錄（例如對 `/` 做 `find`）。
- 驗證畫面時可用 Playwright：使用 `~/.cache/ms-playwright` 內已安裝的 Chromium，`playwright-core` 裝在暫存資料夾、不放進專案；以 iPhone 尺寸（390x844，兩倍解析度）截圖並收集主控台錯誤。除此之外不要動專案以外的目錄。

## 技術堆疊
- Vite + React + TypeScript + Tailwind CSS（前端）。
- 資料庫：關聯式為 **PostgreSQL**（部分唯一索引、視窗函式等）；NoSQL 為 **MongoDB**；後端為 Node.js。
- 課程硬性要求，設計時要留好介面：
  - 前後端分離、透過 API 傳遞資料。
  - client-server 架構，展示時至少開兩個前端程式連同一個後端，並展示併行控制（例如兩人同時搶同一台車）。
  - 關聯式資料庫 + 至少一個 NoSQL 資料庫（MongoDB 記錄搜尋事件，供分析）。
  - 評分上前端權重較小：功能完整、正確、有一定美觀度即可，但不要因此做得粗糙。

## 資料層約定
- 元件**不得**直接寫死資料或直接 `fetch`；一律透過 `src/api/` 模組呼叫。
- `src/api/http.ts` 以 fetch 呼叫後端；API 契約以它的函式簽章與 `backend/api.mjs` 的路由為準，共用型別放 `shared.ts`。
- 型別依計畫書資料字典定義：`User`、`Department`、`Bike`、`Landmark`、`ClearanceSchedule`、`AvailableSlot`、`Rental`、`Rating`、`Report`、`YbikeStation`、`YbikeHistory`。
- 命名：UI 與 TS 內用 camelCase（`ownerId`、`returnDeadline`）；與資料字典的對應（`Owner_id` ↔ `ownerId`）集中在 api 層處理。API 實際格式確定後再回頭修正此條。
- 狀態值一律用資料字典列舉，不自創：
  - `User.Role`：User、Admin；`User.Status`：Active、Deleted
  - `Bike.Status`：Available、Maintenance、Removed
  - `Landmark.Status`：Active、Deleted
  - `ClearanceSchedule.Status`：Planned、Completed、Cancelled
  - `AvailableSlot.Status`：Open、Closed、Cancelled、Unreturned
  - `Rental.Status`：Ongoing、Returned、Overdue
  - `Rating.Rater_Role`：Owner、Borrower；`Score`：1–5
  - `Report.Report_Type`：Abandoned、Vandalism、Password_Leak、Other；`Report.Status`：Pending、Upheld、Rejected
- 衍生值（`Avg_Owner_Score`、`Avg_Borrower_Score`、`Contribution_Hours`、`Contribution_Times`、`Turnover_Rate` 不是資料表欄位，由後端查詢時聚合；前端只顯示，不自行儲存或回寫。
- 軟刪除：使用者、地標等以 `Status` 表示已刪除，UI 不提供真正的刪除語意，文案用「停權」「下架」。
- 姓名顯示：畫面顯示他人姓名時以 `maskName`（`src/lib/format.ts`）遮蔽中間字（王小明 → 王○明）；自己的名字與後台（Admin）顯示完整姓名。測試資料的姓名為虛構（`data/fake_names.py`）。

## 業務規則（前端需正確呈現與防呆）
- 平台不涉及金錢，也不做事前預約，採即時借用、同一開放時段可由多位借車者依序接力。
- 營運日為週一至週五，營運時間 07:00–22:00，週末不營運（不可上架、不可借車），單日租借；`Open_At` 在營運時間內，`Return_Deadline` 晚於 `Open_At` 且同日。
- 同一台車任一時刻最多一個進行中的開放時段（Open、Unreturned）；車主在進行中時段未結束前不得重複上架，需提示「請等目前時段結束」。
- 同一開放時段任一時刻最多一位進行中借車者（Ongoing、Overdue）。借車需信用評分達門檻，未達者不可借，但仍可當車主。
- 開放時段一旦開始被借用就不可再修改；尚未被借用前可修改。
- 容許還車半徑 `Allowed_Radius` 為 10–500 公尺（預設概念約 50 公尺）；還車必須上傳照片，並以 GPS 驗證在半徑內，超出即拒絕並提示移動到正確地點，直到驗證通過。
- 開放時段逾期未還：時段標示 Unreturned、租借標示 Overdue，且不再出現於借車者搜尋結果。
- 解鎖大鎖密碼：借用成功後才顯示；車主可隨時更改，改後立即生效。
- 借車者可看到「上一棒使用者留下的還車照片與定位」以尋車。
- 評價分車主評、借車者評兩種，雙向。檢舉可針對任何使用者，不一定關聯某筆租借。
- 淨空排程以地標為單位，依校方公告維護；車主開放時段所在地標有近期淨空排程時，需主動提醒。
- YouBike 備援查詢：未註冊訪客也可用，顯示鄰近站點換車率；換車率是由歷史快照聚合的衍生結果。
- Admin 介面：使用者與信用管理（檢視租借與評價、處理檢舉、帳號停權）、基礎資料維護（地標、淨空排程的新增／修改／下架）。「全域數據分析」為純分析功能，不做操作介面。
- 一般帳號功能（註冊、登入、改密碼）採常見做法，不另做特殊設計。

## 視覺與設計約定
風格定位：成熟、可信賴、像已有大量真實使用者的商業 Marketplace（Airbnb 式「Modern Marketplace Minimalism」）。參考圖在 `ref/img/`。

- **主色：石墨**（`#2B2B2E`，對白字對比 14:1），只用在主要 CTA、選取中狀態與少量強調。hover 略深（約 `#1A1A1C`）、按下略淺；深色模式用 `#D0D0D6` 搭深色字。色票集中定義在 Tailwind 設定的 design token，元件不寫死色碼。
- 因主色接近中性，狀態與層級不能只靠顏色：選取中以反白加粗體或底線表示，提示類另用語意色（成功、警示、錯誤）；若日後覺得太單調，再考慮換成有色相的主色（候選：墨藍 `#1B2B5B`）。
- 其餘以白、淺灰、深炭灰為主：背景白（`#FFFFFF`）或極淡灰區塊，文字深炭灰（非純黑），次要文字中灰。
- 語意色（成功、警示、錯誤）低飽和、只用於狀態，不與主色搶眼。
- 版型：大量留白、卡片式區塊、圓角偏大（卡片 16–20px、按鈕與輸入框 12px 起、搜尋框與標籤可用全圓角膠囊）、細邊框加極淡陰影、內容單欄為主。
- 字體：系統無襯線字體，繁中優先（Noto Sans TC／系統字型），字重用 400／500／600／700，標題與強調靠字重與大小區分，不靠顏色。
- 手機優先：寬度以 390px 為基準設計，桌機置中限寬，不拉成多欄後台。可點擊範圍至少 44px；頁底固定主要動作列（如「立即借用」、「還車」）；底部分頁導覽。
- 地圖為核心畫面：標記用膠囊（如顯示車況或距離，選中者反白為深色），點選後底部浮出摘要卡；圖資採用 OpenStreetMap 圖磚（Leaflet）。
- 圖示：統一線條風格的單一圖示庫，不混用；不使用 emoji 當 UI 元素。
- 評分區塊參考圖：總分大字 + 細項橫向可捲動統計 + 評論列表。
- 版面穩定：同一畫面只是值不同時版面不可位移；條件才出現的元素要預留位置，用「同位置、內容不同」。
- 載入體驗：資料沒到時預留固定高度，佔位統一用 `.skeleton`（0.2 秒內載入就不顯示、超過才淡入）；換成內容用約 0.15 秒淡入；讀取中不顯示空狀態文字。
- 空狀態與錯誤狀態都要設計（例如附近無可借單車、GPS 驗證失敗、信用評分不足、重複上架被拒），並給出下一步動作。
- 文案：正式、精簡，一試就會發現的功能不寫說明。避免口語（「還沒有」寫「尚無」、「會自動」寫「將」），提示類用請求語氣（如「請移動至指定還車範圍內」）。介面語言為繁體中文。
- 照片是核心內容（停放照、還車照）：有明確的拍攝／上傳流程、載入佔位與失敗重試。

## 命名與檔案
- 文件放 `docs/`，檔名小寫加底線（如 `screens_and_navigation.md`）。
- 做畫面前先把各分頁的分工、內容與決策寫進 `docs/screens_and_navigation.md`，之後依它實作。
- 前端程式放 `src/`：`src/api/`（`http.ts` 呼叫後端、`shared.ts` 為共用錯誤與型別、`index.ts` 為對外入口）、`src/pages/`（`admin/` 為後台）、`src/components/`、`src/types/`、`src/lib/`、`src/context/`。目錄結構調整時回來更新此處。
- 示範帳號與展示方式見 `README.md`；資料由 `data/` 的產生器載入 PostgreSQL，搜尋事件載入 MongoDB。
- 想法、草稿放 `archive/`（不進版控）。

## 開發
- 實作程式碼時開 feature branch，不直接在 `main` 上改。
- 每次有意義的改動，在 `docs/worklog.md` 補一筆（精簡、不用 emoji）。
- 資料表結構以後端最終的 migration／schema 為準；與計畫書資料字典的差異記在 `docs/worklog.md`。
- 金鑰與環境變數放 `.env.local`，不進版控；`.env.example` 只放欄位名稱。
- 繳交要求：GitHub 需有 `README.md`（專案簡介、安裝說明、簡短示例）；助教安裝失敗會扣分，所以安裝步驟要保持簡單、可在單機（前端、後端、資料庫都連 localhost）跑起來。
- 繳交與展示相關事項（書面報告 20 面、展示影片 10–15 分鐘、至少兩個前端同連一後端）見 `ref/DB115-1_project.pdf`。