# 功能與 SQL 對照

每項功能列出：實作位置、核心 SQL、執行後發生什麼、範例數據。數據取自目前的 PostgreSQL（`ntu_bike`，10,000 筆租借、500 台單車）與 MongoDB（`search_logs`，約 3 萬筆），執行時間為營運時間外，與「現在」有關的數字會註明。

「前端」皆指 `src/` 內的頁面；「後端」皆指 `backend/`。

| 功能 | 狀態 |
|---|---|
| 使用者 1–8 | 已實作 |
| 分析 1–5 | 已實作 |
| 分析 6（不良紀錄 insight） | 僅有 SQL |

---

## 使用者

### 1. 推薦停放地點
- **實作**：`backend/parking.mjs`（`parkingDemand`、`parkingScore`）；路由 `GET /api/parking/demand`、`/score`（`backend/api.mjs`）；前端 `src/components/ParkingPicker.tsx`（開放借用頁）。
- **做法**：只統計平日；把校園切成 14 公尺格子，取「選定時間 ±30 分鐘」內每格的借車次數，擴散到 60 公尺內，再依附近 150 公尺 YouBike 站缺車比例加成最多 50%，分 4 級；前三名彼此至少相距 80 公尺。
- **SQL**（`computeDemand` 實際送出的查詢，`:hour` 為選定時間，以 15 點為例；14 公尺格子、60 公尺鄰域、150 公尺站點範圍皆已代入數字）：
  ```sql
      WITH g AS (SELECT 25.0105::float8 AS south, 121.5325::float8 AS west, 111000.0::float8 AS m_lat,
                      111000.0 * cos(radians(25.0175)) AS m_lng),
      days AS (
      SELECT GREATEST(1, count(DISTINCT (start_at AT TIME ZONE 'Asia/Taipei')::date))::float8 AS n
      FROM rental WHERE EXTRACT(isodow FROM start_at AT TIME ZONE 'Asia/Taipei') <= 5),
      src AS (
        SELECT floor(((s.init_lng - g.west) * g.m_lng) / 14)::int AS cx,
               floor(((s.init_lat - g.south) * g.m_lat) / 14)::int AS cy, count(*) AS n
        FROM rental r JOIN available_slot s USING (slot_id) CROSS JOIN g WHERE EXTRACT(isodow FROM r.start_at AT TIME ZONE 'Asia/Taipei') <= 5
        AND (EXTRACT(hour FROM r.start_at AT TIME ZONE 'Asia/Taipei') * 60 + EXTRACT(minute FROM r.start_at AT TIME ZONE 'Asia/Taipei')) >= (:hour - 0.5) * 60
        AND (EXTRACT(hour FROM r.start_at AT TIME ZONE 'Asia/Taipei') * 60 + EXTRACT(minute FROM r.start_at AT TIME ZONE 'Asia/Taipei')) <  (:hour + 0.5) * 60 GROUP BY 1, 2),
      near AS (
        SELECT src.cx + dx AS cx, src.cy + dy AS cy, sum(src.n) AS n
        FROM src, generate_series(-5, 5) dx, generate_series(-5, 5) dy
        WHERE sqrt(dx * dx + dy * dy) * 14 <= 60
        GROUP BY 1, 2),
    stp AS MATERIALIZED (
      SELECT (st.longitude - g.west) * g.m_lng AS x, (st.latitude - g.south) * g.m_lat AS y, sh.ratio
      FROM (SELECT h.sno, avg((h.available_rent_bikes = 0)::int)::float8 AS ratio
            FROM ybike_history h
            WHERE EXTRACT(isodow FROM h.update_time AT TIME ZONE 'Asia/Taipei') <= 5
              AND (EXTRACT(hour FROM h.update_time AT TIME ZONE 'Asia/Taipei') * 60 + EXTRACT(minute FROM h.update_time AT TIME ZONE 'Asia/Taipei')) >= (:hour - 0.5) * 60
              AND (EXTRACT(hour FROM h.update_time AT TIME ZONE 'Asia/Taipei') * 60 + EXTRACT(minute FROM h.update_time AT TIME ZONE 'Asia/Taipei')) <  (:hour + 0.5) * 60
            GROUP BY h.sno HAVING avg((h.available_rent_bikes = 0)::int) > 0) sh
      JOIN ybike_station st USING (sno), g),
      stn AS (
        SELECT n.cx, n.cy, n.n,
               COALESCE(max(stp.ratio * (1 - d.m / 150)) FILTER (WHERE d.m < 150), 0) AS s
        FROM near n
        LEFT JOIN stp ON abs(stp.x - (n.cx + 0.5) * 14) < 150 AND abs(stp.y - (n.cy + 0.5) * 14) < 150
        CROSS JOIN LATERAL (SELECT sqrt(power((n.cx + 0.5) * 14 - stp.x, 2) + power((n.cy + 0.5) * 14 - stp.y, 2)) AS m) d
        GROUP BY n.cx, n.cy, n.n)
      SELECT (25.0105 + (cy + 0.5) * 14 / 111000.0)::float8 AS lat,
             (121.5325 + (cx + 0.5) * 14 / (111000.0 * cos(radians(25.0175))))::float8 AS lng,
             (stn.n / days.n)::float8 AS per_hour, s::float8 AS shortage
      FROM stn, days
  ```
- **之後在 Node 做的步驟**：`score = per_hour × (1 + 0.5 × shortage)`；依 0.3／0.7／1.3／2.0 分 1–4 級（0 級的格子捨棄，上面查詢目前回傳 6,000 格、保留 2,882 格）；依 score 排序取前三名，彼此至少相距 80 公尺；`nameAt` 以最近地標（200 公尺內）命名。`parkingScore` 與此查詢相同，只是把輸入位置對齊所在格子的中心。
- **執行後**：回傳熱力格（有 1–4 級的格子）、前三名建議位置與附近 YouBike 站的缺車程度；前端畫成地圖熱力與三張建議卡。結果快取 30 分鐘。
- **數據**（15:00）：2,882 個格子有需求，其中 1 級 1,727、2 級 900、3 級 237、4 級 18。前三名為「小福樓附近」（平日每小時被借 2.0 次）、「女九餐廳附近」（1.7 次）、「捷運公館站(出口2)附近」（2.0 次）。

### 2. 即時借車
- **實作**：資料庫函式 `borrow_slot`（`backend/migrations/005_full_api.sql`）；後端 `borrow()`（`backend/rentals.mjs`）；路由 `POST /api/slots/:id/borrow`；前端 `src/pages/SlotDetailPage.tsx` 等借車流程。
- **SQL**（`borrow()` 以 `SELECT to_jsonb(r) AS rental FROM borrow_slot(:slot_id, :borrower_id) r` 呼叫；函式全文如下）：
  ```sql
  CREATE OR REPLACE FUNCTION borrow_slot(p_slot_id bigint, p_borrower_id varchar)
  RETURNS rental
  LANGUAGE plpgsql
  AS $$
  DECLARE
      slot_row available_slot%ROWTYPE;
      bike_row bike%ROWTYPE;
      borrow_at timestamptz;
      local_time time;
      credit_score numeric;
      new_rental rental%ROWTYPE;
  BEGIN
      -- Serialize borrow requests by the same account, even across different slots.
      PERFORM 1
      FROM app_user
      WHERE user_id = p_borrower_id AND status = 'Active'
      FOR NO KEY UPDATE;
      IF NOT FOUND THEN
          RAISE EXCEPTION 'UNAUTHENTICATED';
      END IF;

      SELECT * INTO slot_row
      FROM available_slot
      WHERE slot_id = p_slot_id
      FOR UPDATE;
      IF NOT FOUND THEN
          RAISE EXCEPTION 'NOT_FOUND';
      END IF;

      SELECT * INTO STRICT bike_row FROM bike WHERE bike_id = slot_row.bike_id;
      IF bike_row.owner_id = p_borrower_id THEN
          RAISE EXCEPTION 'OWN_BIKE';
      END IF;

      -- Read the wall clock after waiting for both locks.
      borrow_at := app_now();
      IF slot_row.status <> 'Open' OR borrow_at >= slot_row.return_deadline THEN
          RAISE EXCEPTION 'SLOT_CLOSED';
      END IF;
      IF bike_row.status <> 'Available' OR NOT EXISTS (
          SELECT 1 FROM app_user WHERE user_id = bike_row.owner_id AND status = 'Active'
      ) THEN
          RAISE EXCEPTION 'BIKE_UNAVAILABLE';
      END IF;
      local_time := (borrow_at AT TIME ZONE 'Asia/Taipei')::time;
      IF EXTRACT(isodow FROM borrow_at AT TIME ZONE 'Asia/Taipei') > 5
         OR local_time < TIME '07:00' OR local_time >= TIME '22:00' THEN
          RAISE EXCEPTION 'OUT_OF_HOURS';
      END IF;
      IF borrow_at < slot_row.open_at THEN
          RAISE EXCEPTION 'SLOT_CLOSED';
      END IF;

      IF EXISTS (
          SELECT 1 FROM rental
          WHERE slot_id = p_slot_id AND status IN ('Ongoing', 'Overdue')
      ) THEN
          RAISE EXCEPTION 'SLOT_IN_USE';
      END IF;
      IF EXISTS (
          SELECT 1 FROM rental
          WHERE borrower_id = p_borrower_id AND status IN ('Ongoing', 'Overdue')
      ) THEN
          RAISE EXCEPTION 'ALREADY_BORROWING';
      END IF;

      SELECT avg(rating.score) INTO credit_score
      FROM rating
      JOIN rental ON rental.rental_id = rating.rental_id
      WHERE rental.borrower_id = p_borrower_id AND rating.rater_role = 'Owner';
      IF credit_score < 3.5 THEN
          RAISE EXCEPTION 'CREDIT_LOW' USING DETAIL = credit_score::text;
      END IF;

      INSERT INTO rental (borrower_id, slot_id, start_at, status)
      VALUES (p_borrower_id, p_slot_id, borrow_at, 'Ongoing')
      RETURNING * INTO new_rental;

      RETURN new_rental;
  END;
  $$;
  ```
- **併行控制**：兩條部分唯一索引保證任一時刻一個時段只有一位進行中借車者、一位借車者只有一筆進行中租借：
  ```sql
  CREATE UNIQUE INDEX rental_one_active_per_slot     ON rental (slot_id)     WHERE status IN ('Ongoing','Overdue');
  CREATE UNIQUE INDEX rental_one_active_per_borrower ON rental (borrower_id) WHERE status IN ('Ongoing','Overdue');
  ```
- **執行後**：成功回傳新的租借（`Ongoing`）；兩人同時搶同一台車，只有一人成功，另一人收到 `SLOT_IN_USE`（409）；信用不足收到 `CREDIT_LOW`（403）；自己的車收到 `OWN_BIKE`；已被停權或不存在的使用者收到 `UNAUTHENTICATED`；已有進行中租借者再借收到 `ALREADY_BORROWING`。檢查順序為時段狀態與期限（`SLOT_CLOSED`）在前、營運時間（`OUT_OF_HOURS`）在後，所以晚上時段通常已過期而回 `SLOT_CLOSED`；`OUT_OF_HOURS` 出現在時段尚未過期、但現在不在 07:00–22:00 時（例如 06:00 借 07:00 才開始的時段）。
- **數據**：目前租借 10,000 筆，已還 9,900、逾期 100。信用門檻 3.5：借車者平均分最低為 3.00 的使用者（例如 `B15H04375`）借車會被拒絕。

### 3. 借車後取得上一棒還車位置與照片
- **實作**：`rentalView()`（`backend/rentals.mjs`）的 `lastReturn`；路由 `GET /api/rentals/:id`；前端 `src/pages/RentalPage.tsx` 顯示上一棒的位置與照片。
- **SQL**：
  ```sql
  SELECT return_photo AS photo, return_lat::float8 AS lat, return_lng::float8 AS lng, actual_return_at AS at
  FROM rental
  WHERE slot_id = :slot_id AND status = 'Returned' AND rental_id <> :rental_id AND actual_return_at <= :start_at
  ORDER BY actual_return_at DESC, rental_id DESC LIMIT 1;
  ```
- **執行後**：回傳緊接在前的一筆已還車租借的位置與照片；若沒有（時段的第一位借車者），改回傳車主上架時的停放位置與照片（`byInitial: true`）。
- **數據**：10,000 筆租借中 5,793 筆有上一棒；其餘為各時段第一位借車者，使用車主的初始停放位置。例如租借 4189 的上一棒是租借 2548（同日 19:43 還於 25.01709, 121.53992）。

### 4. 搜尋附近可借單車
- **實作**：`listSlots()`（`backend/rentals.mjs`）；路由 `GET /api/slots?lat=&lng=`；前端地圖頁 `src/pages/MapPage.tsx`（含關鍵字、「搜尋此區域」與搜尋後地圖對焦）。距離在後端以 `distanceMeters` 計算並排序（資料庫未使用地理擴充套件）。
- **SQL**（`listSlots` 實際送出的查詢，`:me` 為登入者，未登入為 NULL；距離與排序在 Node 以 `distanceMeters` 完成）：
  ```sql
  SELECT
    to_jsonb(s) AS slot, to_jsonb(l) AS landmark, to_jsonb(o) AS owner,
    jsonb_build_object(
      'bikeId', b.bike_id, 'ownerId', b.owner_id, 'status', b.status,
      'lockPasswordUpdatedAt', b.lock_password_updated_at,
      'features', ARRAY(SELECT f.feature FROM bike_feature f WHERE f.bike_id = b.bike_id ORDER BY f.feature)
    ) AS bike,
    EXISTS (SELECT 1 FROM rental r WHERE r.slot_id = s.slot_id AND r.status IN ('Ongoing', 'Overdue')) AS in_use,
    s.return_deadline <= app_now() AS expired
  FROM available_slot s
  JOIN bike b USING (bike_id)
  JOIN landmark l USING (landmark_id)
  JOIN user_profile o ON o.user_id = b.owner_id
  WHERE s.status = 'Open' AND s.open_at <= app_now()
    AND app_now() < s.return_deadline AND b.status = 'Available'
    AND o.status = 'Active' AND b.owner_id IS DISTINCT FROM :me
  ORDER BY s.slot_id;
  ```
  之後在 Node 濾掉 `in_use`（已有進行中借車者）的時段，再依與使用者的距離由近到遠排序。
- **執行後**：回傳目前可借的時段，依與使用者距離由近到遠排序；已被借用、逾期、車輛維修或車主停權者不出現。每次搜尋另寫入 MongoDB（見分析 3）。
- **數據**：現在（營運時間外）0 筆。2026-12-09 15:00 同時開放中的時段有 78 筆。

### 5. 我的單車：每台被借次數與平均評分
- **實作**：`bikeView()`（`backend/bikes.mjs`）的 `borrowCount`、`avgScore`；路由 `GET /api/bikes`、`GET /api/bikes/:id`；前端 `src/pages/MyBikesPage.tsx` 每張車卡顯示「被借 N 次 · 評價 X.X」。
- **SQL**（平均評分為借車者對這台車的評分，無評價為 null）：
  ```sql
  SELECT count(DISTINCT r.rental_id) AS borrow_count, round(avg(g.score), 1) AS avg_score
  FROM available_slot s JOIN rental r USING (slot_id)
  LEFT JOIN rating g ON g.rental_id = r.rental_id AND g.rater_role = 'Borrower'
  WHERE s.bike_id = :bike;
  ```
- **執行後**：回傳該單車累計被借次數與平均評分；尚無評價時前端顯示 `—`。
- **數據**（`B15701299`）：車 99 被借 21 次、評價 3.3；車 401 被借 12 次、評價 3.5。

### 6. 建立開放時段
- **實作**：`createSlot()`／`slotTimes()`（`backend/rentals.mjs`）；路由 `POST /api/slots`；前端 `src/pages/SlotFormPage.tsx`。
- **SQL**（`createSlot` 的交易，依序送出；`slotTimes` 的查詢放最後）：
  ```sql
  BEGIN;
  SELECT status FROM bike WHERE bike_id = :bike AND owner_id = :me FOR NO KEY UPDATE;
  SELECT 1 FROM landmark WHERE landmark_id = :landmark AND status = 'Active' FOR SHARE;
  SELECT slot_id FROM available_slot
   WHERE bike_id = :bike AND status IN ('Open', 'Unreturned') FOR UPDATE;
  -- 時間檢查（見下）；若已有進行中時段，只有「已過期且無人借用」才能關閉，否則回 409 SLOT_EXISTS
  UPDATE available_slot s SET status = 'Closed'
   WHERE slot_id = :previous AND status = 'Open' AND return_deadline <= app_now() AND NOT EXISTS (
     SELECT 1 FROM rental r WHERE r.slot_id = s.slot_id AND r.status IN ('Ongoing', 'Overdue'));
  WITH next_slot AS (SELECT nextval(pg_get_serial_sequence('available_slot', 'slot_id')) AS slot_id)
  INSERT INTO available_slot (slot_id, bike_id, landmark_id, open_at, return_deadline,
                              init_lat, init_lng, init_photo, allowed_radius, status)
  SELECT slot_id, :bike, :landmark, :open_at, :return_deadline, :lat, :lng,
         '/api/slots/' || slot_id || '/photo', :radius, 'Open'
  FROM next_slot RETURNING to_jsonb(available_slot) AS slot;
  INSERT INTO slot_photo (slot_id, contents) VALUES (:slot_id, :photo);
  COMMIT;
  ```
  時間檢查 `slotTimes`：
  ```sql
  WITH timing AS MATERIALIZED (
    SELECT GREATEST(app_now(), COALESCE(:open_at::timestamptz, app_now())) AS opened,
           :deadline::timestamptz AS deadline, app_now() AS now_at
  )
  SELECT opened::text AS open_at, deadline::text AS return_deadline,
    EXTRACT(isodow FROM opened AT TIME ZONE 'Asia/Taipei') <= 5
    AND (opened AT TIME ZONE 'Asia/Taipei')::time >= TIME '07:00'
      AND (opened AT TIME ZONE 'Asia/Taipei')::time < TIME '22:00' AS operating,
    (opened AT TIME ZONE 'Asia/Taipei')::date <= (now_at AT TIME ZONE 'Asia/Taipei')::date + 1 AS near_future,
    (opened AT TIME ZONE 'Asia/Taipei')::date = (deadline AT TIME ZONE 'Asia/Taipei')::date AS same_day,
    (deadline AT TIME ZONE 'Asia/Taipei')::time <= TIME '22:00' AS before_close,
    deadline >= opened + INTERVAL '10 minutes' AS enough_time
  FROM timing;
  ```
- **約束**：部分唯一索引 `available_slot_one_active_per_bike`（同一台車最多一個 Open／Unreturned 時段）；開始時間須在 07:00–22:00、最晚到明天、截止同日且晚於開始至少 10 分鐘；容許半徑 10–500 公尺；必須有停放照片。
- **執行後**：新增一個 `Open` 時段（開始時間未指定即立即開放）；若該車已有進行中時段，回 409 `SLOT_EXISTS`。
- **數據**：現有時段 5,000 筆，狀態為 Closed 4,378、Cancelled 522、Unreturned 100（Open 已因過營運時間結束）。

### 7. 評價
- **實作**：`rate()`（`backend/rentals.mjs`）；路由 `POST /api/rentals/:id/ratings`；前端 `RentalPage.tsx` 評價區。
- **SQL**：
  ```sql
  INSERT INTO rating (rental_id, rater_role, score, comment, rated_at)
  VALUES (:rental, :role, :score, :comment, app_now())
  ON CONFLICT DO NOTHING RETURNING to_jsonb(rating) AS rating;
  ```
  主鍵為 `(rental_id, rater_role)`，所以每筆租借車主、借車者各評一次；`score` 有 CHECK 1–5。
- **執行後**：租借須為 `Returned` 才能評；成功回傳評價，重複評價回 409 `DUPLICATE`。評分會即時反映在使用者的 `user_profile` 統計（車主平均分、借車者平均分）。
- **數據**：借車者評車主 9,900 筆（平均 3.49）；車主評借車者 6,893 筆（平均 4.00）。

### 8. 還車與距離驗證
- **實作**：`returnBike()`（`backend/rentals.mjs`）；路由 `POST /api/rentals/:id/return`；前端 `src/pages/ReturnPage.tsx`（展示模式可模擬定位）。
- **SQL**（`returnBike` 的交易；距離 `distance` 在 Node 以 `distanceMeters` 計算）：
  ```sql
  BEGIN;
  SELECT s.slot_id, s.init_lat, s.init_lng, s.allowed_radius
  FROM rental r JOIN available_slot s USING (slot_id)
  WHERE r.rental_id = :id AND r.borrower_id = :me FOR UPDATE OF s;
  SELECT status FROM rental WHERE rental_id = :id;            -- 已 Returned 回 409 ALREADY_RETURNED
  -- distance > allowed_radius 回 422 OUT_OF_RANGE 並 ROLLBACK
  INSERT INTO rental_photo (rental_id, contents) VALUES (:id, :photo);
  UPDATE rental SET status = 'Returned', actual_return_at = app_now(),
         return_lat = :lat, return_lng = :lng, return_photo = '/api/rentals/' || :id || '/photo'
  WHERE rental_id = :id RETURNING to_jsonb(rental) AS rental;
  UPDATE available_slot SET status = 'Closed' WHERE slot_id = :slot AND
    (status = 'Unreturned' OR return_deadline <= (SELECT actual_return_at FROM rental WHERE rental_id = :id));
  COMMIT;
  ```
- **執行後**：在半徑內且有照片才還車成功；超出半徑回 `目前位置距停放點 N 公尺，請移動至指定範圍內`，狀態不變；逾期的時段還車後轉為 Closed。資料庫另有 CHECK：`Returned` 必須同時有還車時間、座標與照片。
- **數據**：已還車 9,900 筆全部在容許半徑內；還車點與停放點平均相距 171 公尺，最遠 498 公尺。

---

## 分析

### 1. 換車率
- **實作**：`stations()`（`backend/ybike.mjs`）；路由 `GET /api/stations`；前端地圖頁 YouBike 圖層。
- **SQL**（`stations` 實際送出的查詢）：
  ```sql
  WITH ref AS (
    SELECT (date_trunc('day', max(update_time) AT TIME ZONE 'Asia/Taipei')
            + GREATEST((app_now() AT TIME ZONE 'Asia/Taipei')::time, TIME '00:01'))
           AT TIME ZONE 'Asia/Taipei' AS t
    FROM ybike_history
  ), win AS (
    SELECT h.sno, h.update_time, h.available_rent_bikes AS rent, h.available_return_bikes AS ret,
           ABS(h.available_rent_bikes - LAG(h.available_rent_bikes) OVER (PARTITION BY h.sno ORDER BY h.update_time)) AS delta
    FROM ybike_history h, ref
    WHERE h.update_time > ref.t - INTERVAL '2 hours' AND h.update_time <= ref.t
  ), acc AS (
    SELECT *,
           SUM(delta) OVER (PARTITION BY sno ORDER BY update_time ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS moves,
           MIN(update_time) OVER (PARTITION BY sno) AS first_time,
           ROW_NUMBER() OVER (PARTITION BY sno ORDER BY update_time DESC) AS rn
    FROM win
  )
  SELECT s.sno, s.sna, s.capacity, s.latitude::float8 AS latitude, s.longitude::float8 AS longitude,
         a.rent AS "availableRentBikes", a.ret AS "availableReturnBikes",
         (date_trunc('day', app_now() AT TIME ZONE 'Asia/Taipei') + (a.update_time AT TIME ZONE 'Asia/Taipei')::time)
           AT TIME ZONE 'Asia/Taipei' AS "updateTime",
         round((COALESCE(a.moves, 0) / GREATEST(0.5, EXTRACT(EPOCH FROM a.update_time - a.first_time) / 3600))::numeric, 1)::float8
           AS "turnoverPerHour"
  FROM ybike_station s JOIN acc a ON a.sno = s.sno AND a.rn = 1
  ORDER BY s.sno
  ```
- **執行後**：每站回傳目前可借／可還車數與每小時換車次數；YouBike 歷史只有 2026-10-20 一天，以「同一時刻重播」模擬即時。
- **數據**：162 站。例如「捷運公館站(3號出口)」每小時 80.7 次、「臺灣科技大學後門」79.7 次、「捷運公館站(2號出口)」65.4 次（數值依查詢當下時刻而變；換車率含人工調度）。

### 2. 系所貢獻榮譽榜
- **實作**：`leaderboard()`（`backend/catalog.mjs`）；路由 `GET /api/leaderboard?kind=dept|user`；前端 `src/pages/LeaderboardPage.tsx`（帳號頁進入）。
- **SQL**：
  ```sql
  SELECT d.dept_name, count(*) AS times,
         round(sum(extract(epoch FROM (r.actual_return_at - r.start_at))) / 3600, 1) AS hours
  FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
  JOIN app_user u ON u.user_id = b.owner_id JOIN department d USING (dept_id)
  WHERE r.status = 'Returned' AND u.role = 'User'
  GROUP BY d.dept_id, d.dept_name ORDER BY hours DESC, times DESC LIMIT 100;
  ```
  個人榜（`kind=user`）把分組改為使用者，欄位與條件調整如下：
  ```sql
  SELECT u.user_id AS id, u.user_name AS name, d.dept_name AS sub, count(*)::int AS times,
         round(sum(extract(epoch FROM (r.actual_return_at - r.start_at))) / 3600, 1)::float8 AS hours
  FROM rental r JOIN available_slot s USING (slot_id) JOIN bike b USING (bike_id)
  JOIN app_user u ON u.user_id = b.owner_id JOIN department d USING (dept_id)
  WHERE r.status = 'Returned' AND u.role = 'User' AND u.status = 'Active'
  GROUP BY u.user_id, u.user_name, d.dept_name ORDER BY hours DESC, times DESC, 1 LIMIT 100;
  ```
- **執行後**：以車主所屬系所累計「被借出的時數與次數」排序（個人榜只計未停權者）。
- **數據**：第一名地質科學系 185.2 小時（273 次）、政治學系 161.7 小時（240 次）、生技製藥學士學位學程 154.1 小時（233 次）、醫學工程學系 153.9 小時、職能治療學系 153.8 小時。

### 3. 借車搜尋紀錄（NoSQL）
- **實作**：`backend/searchlogs.mjs`（`connectMongo`、`logSearch`）；路由 `POST /api/search-logs`；前端 `MapPage.tsx` 搜尋時呼叫 `api.logSearch`；示範資料 `npm run db:seedsearch`。
- **Mongo 文件**（集合 `search_logs`，只新增、不修改）：
  ```js
  { user_id, type: 'landmark'|'keyword'|'area', timestamp, keyword, landmark_id,
    search_location: { type: 'Point', coordinates: [lng, lat] }, radius_m, results_found }
  ```
  索引：`timestamp`、`type + landmark_id`、`user_id + timestamp`（稀疏）、`search_location`（2dsphere）。`landmark_id` 指向 PostgreSQL，分析時再以 id 連結。
- **示範查詢**（分析用）：
  ```js
  db.search_logs.aggregate([{ $group: { _id: '$type', n: { $sum: 1 } } }])
  ```
- **執行後**：每次按 Enter、點選地標或「搜尋此區域」就新增一筆；寫入失敗只記錄、不影響搜尋。
- **數據**：共約 30,410 筆，其中 landmark 30,007、keyword 200、area 203（含少量真實操作）。

### 4. 搜尋但沒有借
- **實作**：`analyzeSearches()` 的 `conversion`（`backend/searchlogs.mjs`）；`npm run analyze:searches`；路由 `GET /api/admin/analytics/searches`（僅 Admin，無操作介面）。
- **做法**（三步）：
  1. Mongo 取出近 30 天、有登入且有結果的搜尋：
     ```js
     db.search_logs.find(
       { timestamp: { $gte: since }, user_id: { $ne: null }, results_found: { $gt: 0 } },
       { projection: { user_id: 1, timestamp: 1, landmark_id: 1, type: 1 } })
     ```
  2. 把這些搜尋的使用者與時間丟進 PostgreSQL，比對「搜尋後 60 分鐘內同一使用者有沒有借車」：
     ```sql
     SELECT v.i FROM unnest($1::text[], $2::timestamptz[]) WITH ORDINALITY AS v(user_id, at, i)
     WHERE EXISTS (SELECT 1 FROM rental r WHERE r.borrower_id = v.user_id
       AND r.start_at >= v.at AND r.start_at < v.at + make_interval(mins => $3))
     ```
     `$1` 為使用者陣列、`$2` 為搜尋時間陣列、`$3` 為 60。
  3. 在 Node 依地標彙總，只保留搜尋 ≥ 5 次的地標，依轉換率由低到高排序。
- **執行後**：算出每個地標的搜尋次數、有借車次數與轉換率，列出最低者。
- **數據**：25,840 筆有登入且有結果的搜尋中，9,897 筆在 1 小時內借了車（約 38%）。轉換率最低：外語教學暨資源中心 29%（34 次搜尋）、森林環境暨資源學系 31%（112 次）、獸醫館 31%（67 次）。

### 5. 熱門點分析
- **實作**：同 `analyzeSearches()`（`hotLandmarks`、`hotKeywords`、`noResult`、`unmetByLandmark`）；另有租借熱點的 SQL。
- **Mongo**（`since` 為近 30 天；地標名稱再以 PostgreSQL 的 `landmark` 對應）：
  ```js
  // 熱門地標
  db.search_logs.aggregate([
    { $match: { timestamp: { $gte: since }, type: 'landmark' } },
    { $group: { _id: '$landmark_id', searches: { $sum: 1 }, users: { $addToSet: '$user_id' } } },
    { $project: { searches: 1, users: { $size: '$users' } } },
    { $sort: { searches: -1 } }, { $limit: 10 }])
  // 熱門關鍵字
  db.search_logs.aggregate([
    { $match: { timestamp: { $gte: since }, type: 'keyword' } },
    { $group: { _id: '$keyword', searches: { $sum: 1 } } },
    { $sort: { searches: -1 } }, { $limit: 10 }])
  // 搜尋無結果
  db.search_logs.aggregate([
    { $match: { timestamp: { $gte: since }, type: { $in: ['landmark', 'keyword'] }, results_found: 0 } },
    { $group: { _id: { landmark: '$landmark_id', keyword: '$keyword' }, searches: { $sum: 1 } } },
    { $sort: { searches: -1 } }, { $limit: 10 }])
  // 各地標 300 公尺內「搜尋此區域卻沒有車」的次數（對每個地標各查一次）
  db.search_logs.countDocuments({
    timestamp: { $gte: since }, type: 'area', results_found: 0,
    search_location: { $geoWithin: { $centerSphere: [[center_lng, center_lat], 300 / 6378100] } } })
  ```
- **租借熱點 SQL**（示範查詢）：
  ```sql
  SELECT l.landmark_name, count(*) FROM rental r
  JOIN available_slot s USING (slot_id) JOIN landmark l USING (landmark_id)
  GROUP BY 1 ORDER BY 2 DESC LIMIT 5;
  ```
- **數據**（近 30 天）：
  - 熱門搜尋地標（地標搜尋 29,546 筆）：學生活動中心 1,290 次（720 人）、捷運公館站(出口2) 1,219 次、小福樓 1,060 次。
  - 熱門關鍵字（關鍵字搜尋 200 筆、10 種）：淑女車 32、公路車 25、摺疊 25。
  - 搜尋但無結果（地標與關鍵字搜尋 29,746 筆中 4,046 筆無結果）：學生活動中心 161 次（占該地標 1,290 次的 12.5%）、捷運公館站(出口2) 155 次（占 1,219 次的 12.7%）。
  - 搜尋此區域卻沒車（區域搜尋 203 筆中 30 筆無結果；次數為落在該地標 300 公尺內者）：工學院綜合大樓 12、電機二館 12、博理館 11。
  - 租借最多的地標（租借 10,000 筆）：學生活動中心 458 次、捷運公館站(出口2) 413、小福樓 352、四號館車棚 348、總圖書館 301。

### 6. 使用者情況不良紀錄 insight（未實作）
- **現況**：後台只有檢舉處理與停權（`backend/reports.mjs`、`backend/admin.mjs`），沒有彙整「不良紀錄」的分析或報表。
- **建議 SQL**（逾期未還、成立的檢舉、借車者平均分低於門檻 3.5）：
  ```sql
  WITH od AS (SELECT borrower_id AS uid, count(*) n FROM rental WHERE status = 'Overdue' GROUP BY 1),
       rp AS (SELECT target_id AS uid, count(*) n FROM report WHERE status = 'Upheld' GROUP BY 1),
       lw AS (SELECT r.borrower_id AS uid, round(avg(g.score), 2) a
              FROM rating g JOIN rental r USING (rental_id)
              WHERE g.rater_role = 'Owner' GROUP BY 1 HAVING avg(g.score) < 3.5)
  SELECT u.user_id, COALESCE(od.n, 0) AS overdue, COALESCE(rp.n, 0) AS upheld_reports, lw.a AS borrower_avg
  FROM app_user u LEFT JOIN od ON od.uid = u.user_id LEFT JOIN rp ON rp.uid = u.user_id
  LEFT JOIN lw ON lw.uid = u.user_id
  WHERE od.n IS NOT NULL OR rp.n IS NOT NULL OR lw.a IS NOT NULL
  ORDER BY COALESCE(od.n, 0) + COALESCE(rp.n, 0) DESC, lw.a LIMIT 10;
  ```
- **數據**：共 111 位使用者有逾期未還或成立的檢舉。檢舉 50 筆：成立 13、駁回 17、待處理 20。範例：`B13601373`、`B14505274` 各有 2 次成立的檢舉；`B11401093` 逾期 1 次且借車者平均 3.00（低於門檻，不可借車）。
- **要實作的話**：新增 `backend/admin.mjs` 的函式與路由（例如 `GET /api/admin/analytics/risk`），並在後台加一頁；或像搜尋分析一樣先做 `npm run analyze:users` 指令。
