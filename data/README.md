# 資料集

`data_generate.py` 產生計畫書資料字典的 12 張表，輸出至 `data/generated/*.csv`（不進版控），再由
`backend/dev/load-dataset.mjs` 轉成後端 schema 載入（`npm run db:setup`）。固定亂數種子，結果可重現。

```bash
python3 data/data_generate.py     # Python 3.8 以上，不需額外套件
```

## 各表筆數

| 表 | 筆數 | 來源 |
|---|---|---|
| DEPARTMENT | 78 | `ntu_departments_only_bachelor.json`（台大學士班系所） |
| USER | 1,011 | 1,000 位模擬使用者、5 位 Admin（含組員）、6 位展示帳號 |
| BIKE | 500 | 模擬 |
| BIKE_FEATURE | 約 1,030 | 模擬 |
| LANDMARK | 143 | `ntu_landmarks.json`（台大總務處官方地圖 WFS 加 OpenStreetMap Overpass 的校本部真實地標，`fetch_ntu_landmarks.py` 抓取） |
| CLEARANCE_SCHEDULE | 5 | 模擬（載入時平移到載入當天前後） |
| AVAILABLE_SLOT | 5,000 | 模擬的歷史時段（Closed 或 Cancelled） |
| RENTAL | 10,000 | 模擬的歷史租借（皆已歸還） |
| RATING | 約 16,600 | 模擬 |
| REPORT | 50 | 模擬 |
| YBIKE_STATION | 162 | `stations_ntu_2026-10-26.csv`（TDX 真實站點，台大周邊 1.2 公里內） |
| YBIKE_HISTORY | 145,476 | `ybike_history_ntu_2026-10-20.jsonl.gz`（TDX 真實每分鐘快照，見下） |

載入器另外依載入當下時間建立約 75 個進行中的開放時段、約 18 筆借用中與 3 筆逾期未還的租借，
使地圖有車可借、畫面有各種狀態。

## 人流分布

歷史時段與租借不是均勻亂數：地標有基本人流（圖書館、餐飲、校門與捷運、教學館較高），時段與租借開始時間依需求曲線
（下課、用餐、通勤、自習的高峰）加權抽樣，借用次數隨窗口內的需求增減，部分時段無人借用。
因此午餐前後集中在餐飲與圖書館、早上集中在校門與捷運、晚上集中在圖書館，後端的「建議停放地點」再由這些資料統計。

## 一致性

與後端 schema 的約束一致（載入時由資料庫檢查）：
- 每台車任一時刻最多一個進行中時段、每個時段最多一位進行中借車者、每位借車者最多一筆進行中租借。
- 租借只發生在所屬時段的開放區間內；同一時段的租借依序接力、不重疊；同一借車者的租借不重疊；不借自己的單車。
- 歸還座標落在時段的容許半徑內；評價只出現在已歸還的租借；檢舉的雙方是對應租借的車主與借車者。
- 歷史資料不含 Open、Unreturned 時段與 Ongoing、Overdue 租借，這些由載入器依當下時間建立。
- 展示帳號 `B11501007` 的車主評價偏低，用於展示信用不足不可借車。

## YouBike 歷史

來源是 TDX 的台大周邊 162 站每分鐘車位快照（`availability_ntu_*`，2026-10-19 至 10-26）。本專案取
**2026-10-20（週二）07:00–22:00**：平日中換車率最高、站點差異最明顯。10/23 的資料自凌晨 2 點起整天凍結，不可用。
後端查詢時把「現在的台北時刻」對應到該日同一時刻，換車率取最近 2 小時車數變化。
資料存於 MongoDB（`NTUBIKE_MONGODB_URL`，必要）的 `ybike_history` 集合。借車搜尋紀錄存於同一個資料庫的 `search_history` 集合。

`ybike_history_ntu_2026-10-20.jsonl.gz` 由原始快照篩出（欄位：站點、台北時間、可借車數、可還車位數）。
