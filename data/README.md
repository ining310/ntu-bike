# data

資料產生器與輸入資料。

```bash
cd data && python3 data_generate.py     # 需 pandas；輸出 ntu_p2p_bike_csv_data.zip、ntu_p2p_bike_massive.sql
```

## 輸入檔

| 檔案 | 來源 |
|---|---|
| `ntu_departments_only_bachelor.json` | 台大學士班系所 |
| `ntu_landmarks.json` | 台大總務處官方地圖 WFS 加 OpenStreetMap Overpass（`fetch_ntu_landmarks.py`） |
| `stations_ntu_2026-10-26.csv` | TDX YouBike 站點，台大周邊 162 站 |
| `ybike_history_ntu_2026-10-20.jsonl.gz` | TDX YouBike 每分鐘快照，見下 |

## YouBike 歷史快照

- 來源：課程提供的 TDX `availability_ntu_2026-10-20.jsonl.gz`（台大周邊 162 站、每分鐘）。
- 處理：`SrcUpdateTime`（UTC）轉台北時間，只留 07:00–22:00；欄位 `sno`（站點）、`t`（時間）、`rent`（可借車數）、`ret`（可還車位數）。
- 結果：145,476 筆，每站 898 筆。日期為 2026-10-20（週二），與其他表的時間軸不同。
- 選這一天：平日中換車率最高，最有代表性。
