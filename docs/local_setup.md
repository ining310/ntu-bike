# 本機執行與檢查資料

在一台電腦上把前端、後端、PostgreSQL、MongoDB 一起跑起來，並檢查資料表內容。最精簡的指令見根目錄 `README.md`，本文補充安裝、啟動與檢查方式。

## 1. 需要的軟體

| 軟體 | 版本 | 用途 |
|---|---|---|
| Node.js | 20 以上 | 前端與後端 |
| PostgreSQL | 14 以上 | 主要資料庫（使用者、單車、時段、租借等） |
| MongoDB | 7 左右 | YouBike 歷史快照、借車搜尋紀錄 |
| Python | 3.8 以上 | 產生資料集（不需額外套件） |

pgAdmin4、MongoDB Compass 是選用的圖形介面，只用來看資料，不是執行系統必須的。

## 2. 啟動 PostgreSQL

以 Ubuntu（含 Windows 的 WSL）為例：

```bash
sudo apt-get install -y postgresql          # 未安裝時
sudo service postgresql start               # 啟動（WSL 沒有 systemd 時用這個）

sudo -u postgres createdb ntu_bike
sudo -u postgres psql -c "CREATE USER 你的使用者名稱 WITH SUPERUSER PASSWORD 'ntubike'"
```

連線網址就是 `postgresql://你的使用者名稱:ntubike@localhost/ntu_bike`。
macOS 用 Homebrew 安裝時，通常 `createdb ntu_bike` 之後直接用 `postgresql://localhost/ntu_bike` 即可。

## 3. 啟動 MongoDB

沒有 sudo 也能裝（官方壓縮檔，約 85 MB）：

```bash
mkdir -p ~/mongodb && cd ~/mongodb
curl -L -o mongo.tgz https://fastdl.mongodb.org/linux/mongodb-linux-x86_64-ubuntu2204-7.0.14.tgz
tar xzf mongo.tgz --strip-components=1 && mkdir -p data

# 啟動（背景執行；重開機後要再執行一次，資料還在）
~/mongodb/bin/mongod --dbpath ~/mongodb/data --bind_ip 127.0.0.1 --fork --logpath ~/mongodb/mongod.log

# 確認
curl http://127.0.0.1:27017        # 看到 "It looks like you are trying to access MongoDB over HTTP" 即成功
# 關閉
~/mongodb/bin/mongod --dbpath ~/mongodb/data --shutdown
```

## 4. 設定環境變數並載入資料

在專案根目錄。**每開一個新的終端機都要重新設定**；`NTUBIKE_LOCK_KEY` 請沿用同一把，換了金鑰，已加密的大鎖密碼就解不開。

```bash
export NTUBIKE_DATABASE_URL=postgresql://你的使用者名稱:ntubike@localhost/ntu_bike
export NTUBIKE_LOCK_KEY="$(openssl rand -hex 32)"
export NTUBIKE_MONGODB_URL=mongodb://127.0.0.1:27017

npm install && npm --prefix backend ci
npm run db:setup        # 產生資料集、套用 migration、載入資料庫（約 30 秒；會清空後重載）
```

進行中的開放時段與借用是依載入當下時間建立的，**請在營運時間（07:00–22:00）執行**，否則地圖上沒有可借的車。

## 5. 啟動前後端

- 終端機 A：`npm run api`。看到 `PostgreSQL + MongoDB（ntu_bike）已連線` 代表成功，保持開著。
- 終端機 B：`npm run dev:http`，打開它顯示的網址（通常是 `http://localhost:5173`）。

登入帳號（密碼皆為 `demo1234`）：

| 帳號 | 說明 |
|---|---|
| `B12901001` 王小明 | 車主，有開放中與未開放的單車 |
| `B11501007` 吳冠廷 | 借車者評價偏低，借車會被擋下 |
| `B11901003`、`B12102008` | 一般使用者，可用來兩人同時搶車 |
| `admin01` | 業務經營者，進後台 |

只看畫面、不需要資料庫時，執行 `npm run dev`（mock 資料）即可。

## 6. 檢查 PostgreSQL 資料表

### 用 pgAdmin4
新增 Server：Host `localhost`、Port `5432`、User 與 Password 填第 2 節設定的。
之後在 `ntu_bike` → Schemas → public → Tables，對任一表按右鍵 → View/Edit Data → All Rows；要下 SQL 則在資料庫上按右鍵 → Query Tool。

### 用指令
```bash
psql postgresql://你的使用者名稱:ntubike@localhost/ntu_bike
```

```sql
\dt                                                            -- 列出所有表
SELECT count(*) FROM rental;                                   -- 筆數
SELECT status, count(*) FROM available_slot GROUP BY status;   -- 時段狀態分布
SELECT * FROM rental WHERE status IN ('Ongoing', 'Overdue');   -- 進行中的借用
SELECT user_id, user_name, role, status FROM app_user LIMIT 10;
SELECT * FROM user_profile WHERE user_id = 'B12901001';        -- 含評價與貢獻統計
SELECT * FROM landmark ORDER BY landmark_id;
SELECT * FROM report WHERE status = 'Pending';                 -- 待處理檢舉
```

### 資料表一覽

| 表 | 內容 |
|---|---|
| `department`、`app_user` | 系所、使用者（`user_profile` 為含統計的檢視） |
| `bike`、`bike_feature` | 單車與特徵 |
| `landmark`、`clearance_schedule` | 地標、淨空排程 |
| `available_slot`、`rental`、`rating` | 開放時段、租借、評價 |
| `report` | 檢舉 |
| `ybike_station` | YouBike 站點（歷史快照在 MongoDB） |
| `app_session`、`rental_photo`、`slot_photo` | 登入會話、照片 |

## 7. 檢查 MongoDB 資料

用 MongoDB Compass 連 `mongodb://127.0.0.1:27017`，進入 `ntu_bike` 資料庫：

| 集合 | 內容 |
|---|---|
| `ybike_history` | YouBike 歷史快照，約 14.5 萬筆，欄位 `sno`、`t`（時間）、`rent`（可借車數）、`ret`（可還車位數） |
| `search_history` | 借車搜尋紀錄，欄位 `userId`、`q`（關鍵字）、`at` |

驗證方式：在前端地圖搜尋框搜尋一個詞，到 Compass 重新整理 `search_history`，就會看到新增的紀錄。

## 8. 常見問題

| 狀況 | 處理 |
|---|---|
| `npm run db:setup` 連不上資料庫 | 確認 PostgreSQL 與 MongoDB 都在執行，且環境變數已在這個終端機設定 |
| 後端啟動就報「請設定 NTUBIKE_MONGODB_URL」 | MongoDB 未設定或未啟動；後端與載入器都需要它 |
| 地圖上沒有可借的車 | 載入時不在營運時間；在 07:00–22:00 重新執行 `npm run db:load` |
| 借車後看不到大鎖密碼 | `NTUBIKE_LOCK_KEY` 與載入時不同；用同一把金鑰，或重新 `npm run db:load` |
| 資料被測試弄亂 | `npm run db:load` 會清空後重載 |
| 想在營運時間外展示 | `psql … -c "ALTER DATABASE ntu_bike SET app.clock_offset = '10 hours'"`，瀏覽器時間也要對應調整 |
