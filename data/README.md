# data

資料產生器與輸入資料。

```bash
cd data
python3 data_generate.py                           # 「現在」= 執行時間
python3 data_generate.py --now "2026-12-04 15:00"  # 指定「現在」（台北時間），結果可重現
```

需 pandas；輸出 `ntu_p2p_bike_csv_data.zip`、`ntu_p2p_bike_massive.sql`。

## 「現在」與資料

- 歷史為最近 30 個已結束的營運日；進行中的資料依「現在」產生。
- 07:05–21:55：有開放中（Open）、借用中（Ongoing）與逾期未還（Unreturned、Overdue）。
- 其餘時間：只有逾期未還，沒有 Open 與 Ongoing（開放時段最晚 22:00 結束）。22:00 後今天也算歷史。
- 逾期未還分布在最近 5 天內任一天，不分營運時間內外；逾期的單車與借車者占用到現在。
- 進行中資料只在產生當下正確；展示前請重新產生，或用 `--now` 搭配後端時鐘偏移。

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
