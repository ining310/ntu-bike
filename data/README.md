# data

資料產生器與輸入資料。本目錄包含關聯式資料庫 (SQL) 與非關聯式資料庫 (NoSQL) 的測試資料生成腳本，用於模擬台大校園 P2P 單車共享系統的運作狀況。

```bash
cd data

# 1. 產生關聯式資料 (SQL / CSV)
python3 data_generate.py                           # 「現在」= 執行時間
python3 data_generate.py --now "2026-12-04 15:00"  # 指定「現在」（台北時間），結果可重現

# 2. 產生 NoSQL 資料 (MongoDB JSONL)
python3 nosql_data_generate.py
python3 nosql_data_generate.py --now "2026-12-04 15:00"
```

執行需安裝 `pandas` 套件。
- `data_generate.py` 輸出：`ntu_p2p_bike_csv_data.zip`、`ntu_p2p_bike_massive.sql`。
- `nosql_data_generate.py` 輸出：`ntu_p2p_bike_nosql_data.zip`（內含 7 個聚合後的 `.jsonl` 集合檔，含 GeoJSON 座標格式）。

### NoSQL 輸出集合 (Collections)
針對 MongoDB 的特性進行了反正規化與文件嵌套設計，共包含以下 7 個集合：
- `users`、`bikes`、`landmarks`、`ybikes`：基礎實體與地理資訊。
- `slots`：核心聚合文件（直接內嵌該時段所有的 `rentals` 租借紀錄與 `ratings` 評價）。
- `reports`：檢舉與違規處理紀錄。
- `search_logs`：**搜尋行為紀錄**（包含搜尋後借車成功的轉換，以及搜尋卻未借車的流失資料，專供漏斗與轉換率分析使用）。

## 「現在」與資料

- 歷史為最近 30 個已結束的營運日；進行中的資料依「現在」產生。
- 07:05–21:55：有開放中（Open）、借用中（Ongoing）與逾期未還（Unreturned、Overdue）。
- 其餘時間：只有逾期未還，沒有 Open 與 Ongoing（開放時段最晚 22:00 結束）。22:00 後今天也算歷史。
- 逾期未還分布在最近 5 天內任一天，不分營運時間內外；逾期的單車與借車者占用到現在。
- 進行中資料只在產生當下正確；展示前請重新產生，或用 `--now` 搭配後端時鐘偏移。
- 使用者姓名為虛構（`fake_names.py`，獨立亂數、固定種子，不影響其他資料）；畫面上顯示他人姓名時會遮蔽中間字。

## 輸入檔

| 檔案 | 來源 |
|---|---|
| `ntu_departments_only_bachelor.json` | 台大學士班系所 |
| `ntu_landmarks.json` | 台大總務處官方地圖 WFS 加 OpenStreetMap Overpass（`fetch_ntu_landmarks.py`） |
| `stations_ntu_2026-10-26.csv` | TDX YouBike 站點，台大周邊 162 站 |
| `ybike_history_ntu_2026-10-20.jsonl.gz` | TDX YouBike 每分鐘快照，見下 |

## YouBike 歷史快照

- 來源：課程提供的 TDX `availability_ntu_2026-10-20.jsonl.gz`（台大周邊 162 站、每分鐘）。
- 處理：`SrcUpdateTime`（UTC）轉台北時間，保留整天；依（時間、站點）排序；欄位 `sno`（站點）、`t`（時間）、`rent`（可借車數）、`ret`（可還車位數）。
- 結果：232,956 筆，每站 1,438 筆（00:00–24:00）。日期為 2026-10-20（週二），與其他表的時間軸不同。
- 選這一天：平日中換車率最高，最有代表性。