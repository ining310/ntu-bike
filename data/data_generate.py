import argparse
import random
import math
from datetime import datetime, timedelta, timezone
import csv
import gzip
import os
import zipfile
import json
import string
import pandas as pd
from fake_names import make_names

# 人流：地標依名稱歸類，每類一條需求曲線（基準值 + 高峰 (時刻, 寬度, 振幅)）
PROFILES = {
    'class': (0.10, [(8.5, 0.6, 0.7), (10.2, 0.6, 0.8), (12.2, 0.6, 0.9), (15.2, 0.7, 0.8), (17.2, 0.6, 0.7)]),  # 教學研究：下課
    'meal': (0.10, [(12.5, 0.9, 1.0), (18.5, 1.0, 0.8)]),                                                       # 餐飲、活動中心
    'study': (0.15, [(10.0, 1.2, 0.6), (14.5, 1.5, 0.7), (19.5, 1.8, 0.8)]),                                    # 圖書館
    'commute': (0.20, [(8.0, 0.8, 1.0), (12.2, 0.7, 0.7), (17.5, 1.0, 0.9), (21.0, 1.0, 0.5)]),                 # 校門、捷運、車棚
    'dorm': (0.10, [(7.8, 0.7, 0.8), (18.5, 1.0, 0.9), (21.0, 1.2, 0.8)]),                                      # 宿舍
}


def profile_of(name):
    if '圖書館' in name:
        return 'study'
    if any(k in name for k in ('小福', '餐廳', '活動中心')):
        return 'meal'
    if any(k in name for k in ('校門', '路口', '捷運', '車棚')):
        return 'commute'
    if '舍' in name:
        return 'dorm'
    return 'class'


def profile_at(profile, hour):
    base, bumps = PROFILES[profile]
    return base + sum(amp * math.exp(-(((hour - c) / w) ** 2) / 2) for c, w, amp in bumps)


def window_demand(profile, start_h, end_h):
    # 窗口內平均需求
    steps = max(1, int((end_h - start_h) * 4))
    return sum(profile_at(profile, start_h + (i + 0.5) * (end_h - start_h) / steps) for i in range(steps)) / steps


def hour_of(dt):
    return dt.hour + dt.minute / 60


def landmark_popularity(rng, name):
    # 基本人流 = 類型權重 × 隨機差異
    kind = profile_of(name)
    base = {'study': 4.0, 'meal': 4.0, 'commute': 4.0, 'dorm': 1.5, 'class': 1.0}[kind]
    if '餐廳' in name:
        base = 2.5  # 低於小福與活動中心
    if kind == 'class' and any(k in name for k in ('教學館', '大樓', '學院', '系館')):
        base *= 1.6
    # 熱門節點加成
    if name in ('總圖書館', '校門口', '學生活動中心', '小福樓') or name.startswith('捷運公館站'):
        base *= 1.4
    return base * math.exp(rng.gauss(0, 0.3))


def generate_massive_data(now_time=None):
    random.seed(42)

    print("讀取系所設定檔 (ntu_departments_only_bachelor.json)...")
    try:
        with open('ntu_departments_only_bachelor.json', 'r', encoding='utf-8') as f:
            NTU_DEPTS = json.load(f)
    except FileNotFoundError:
        print("錯誤: 找不到 ntu_departments_only_bachelor.json檔案。請確保它與此腳本在同一個目錄。")
        return

    # 讀取 YouBike 站點資料
    print("讀取 YouBike 站點資料 (stations_ntu_2026-10-26.csv)...")
    try:
        df_stations = pd.read_csv("stations_ntu_2026-10-26.csv")
    except FileNotFoundError:
        print("錯誤: 找不到 stations_ntu_2026-10-26.csv 檔案。請確保它與此腳本在同一個目錄。")
        return

    # 檢查並清理站點資料 (過濾掉空值或格式不正確的經緯度)
    df_stations = df_stations.dropna(subset=['StationID', 'StationNameZh_tw', 'BikesCapacity', 'PositionLat', 'PositionLon'])
    df_stations['StationID'] = df_stations['StationID'].astype(str)

    # 建立可用站點清單 (Sno 作為主鍵)
    valid_station_snos = df_stations['StationID'].tolist()
    NUM_YBIKE_STATIONS = len(valid_station_snos)

    if NUM_YBIKE_STATIONS == 0:
        print("錯誤: stations_ntu_2026-10-26.csv 中沒有有效的站點資料。")
        return

    # 讀取校內地標資料
    print("讀取校內地標設定檔 (ntu_landmarks.json)...")
    try:
        with open('ntu_landmarks.json', 'r', encoding='utf-8') as f:
            landmark_data = json.load(f)
    except FileNotFoundError:
        print("錯誤: 找不到 ntu_landmarks.json 檔案。請確保它與此腳本在同一個目錄。")
        return

    if not landmark_data:
        print("錯誤: ntu_landmarks.json 中沒有有效的地標資料。")
        return

    # 讀取 YouBike 歷史快照（TDX 真實資料，來源見 README.md）
    print("讀取 YouBike 歷史快照 (ybike_history_ntu_2026-10-20.jsonl.gz)...")
    try:
        with gzip.open('ybike_history_ntu_2026-10-20.jsonl.gz', 'rt', encoding='utf-8') as f:
            ybike_snapshots = [json.loads(line) for line in f]
    except FileNotFoundError:
        print("錯誤: 找不到 ybike_history_ntu_2026-10-20.jsonl.gz 檔案。請確保它與此腳本在同一個目錄。")
        return

    landmark_by_id = {lm["Landmark_id"]: lm for lm in landmark_data}
    landmark_ids = list(landmark_by_id.keys())
    active_landmark_ids = [lm["Landmark_id"] for lm in landmark_data if lm.get("Status") == "Active"]

    # 人流：用獨立亂數，不影響其他資料的亂數序列
    popularity_rng = random.Random(20261204)
    lm_profile = {lm["Landmark_id"]: profile_of(lm["Landmark_Name"]) for lm in landmark_data}
    lm_weight = {lm["Landmark_id"]: landmark_popularity(popularity_rng, lm["Landmark_Name"]) for lm in landmark_data}

    def pick_landmark():
        # 依基本人流加權
        return random.choices(active_landmark_ids, weights=[lm_weight[i] for i in active_landmark_ids])[0]

    # 資料規模設定
    NUM_USERS = 1000
    NUM_BIKES = 500
    NUM_LANDMARKS = len(landmark_data)
    NUM_SLOTS = 5000
    NUM_RENTALS = 10000

    # 台大校本部經緯度範圍（對齊前端 src/lib/config.ts CAMPUS_BOUNDS）
    LAT_MIN, LAT_MAX = 25.0105, 25.0245
    LNG_MIN, LNG_MAX = 121.5325, 121.5475

    def fmt_ts(dt):
        # 統一輸出台北時區 (+08:00) 以對齊 PostgreSQL timestamptz 與 Asia/Taipei 營運時間檢查
        return dt.strftime('%Y-%m-%d %H:%M:%S+08:00')

    def haversine_m(lat1, lng1, lat2, lng2):
        r = 6371000.0
        p1, p2 = math.radians(lat1), math.radians(lat2)
        dp = math.radians(lat2 - lat1)
        dl = math.radians(lng2 - lng1)
        a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        return 2 * r * math.asin(math.sqrt(a))

    def get_coord_within_radius(center_lat, center_lng, max_radius_m):
        # 在指定中心點 max_radius_m 公尺內均勻隨機取點，並確保落在台大校本部範圍內且不因四捨五入超出半徑
        safe_radius = max(0.0, max_radius_m - 0.5)
        for _ in range(50):
            dist_m = math.sqrt(random.random()) * safe_radius
            angle = random.uniform(0, 2 * math.pi)
            dlat = (dist_m * math.cos(angle)) / 110770.0
            dlng = (dist_m * math.sin(angle)) / (111320.0 * math.cos(math.radians(center_lat)))
            lat = round(center_lat + dlat, 6)
            lng = round(center_lng + dlng, 6)
            if (
                LAT_MIN <= lat <= LAT_MAX
                and LNG_MIN <= lng <= LNG_MAX
                and haversine_m(center_lat, center_lng, lat, lng) <= max_radius_m
            ):
                return lat, lng
        return round(center_lat, 6), round(center_lng, 6)

    def generate_ntu_studentid(dept_id):
        prefix = 'B'
        year = str(random.randint(11, 15))
        dept_pre = dept_id[:3]
        dept_suf = dept_id[3] if len(dept_id) >= 4 else '0'

        if dept_suf == '0':
            seq = f"{random.randint(1, 400):03d}"
        else:
            seq = f"{dept_suf}{random.randint(1, 99):02d}"
        return prefix + year + dept_pre + seq

    def gen_hash():
        # 隨機產生 8 碼的字串作為密碼雜湊
        return "hash_" + ''.join(random.choices(string.ascii_letters + string.digits, k=8))

    def has_overlap(intervals, start_dt, end_dt):
        for s, e in intervals:
            if start_dt < e and end_dt > s:
                return True
        return False

    print("開始生成 15,000+ 筆測試資料...")
    # 時間基準（台北時間）：現在 = 執行時間（可用 --now 指定）；歷史為最近 30 天內已結束的平日
    if now_time is None:
        now_time = datetime.now(timezone(timedelta(hours=8))).replace(tzinfo=None, second=0, microsecond=0)
    today_date = now_time.replace(hour=0, minute=0, second=0, microsecond=0)
    now_h = now_time.hour + now_time.minute / 60
    live = now_time.weekday() < 5 and 7 + 5 / 60 <= now_h < 22 - 5 / 60  # 平日 07:05–21:55 才有開放中與借用中；其餘時間只有逾期未還
    history_days = 30
    base_time = (today_date if now_h >= 22 else today_date - timedelta(days=1)) - timedelta(days=history_days - 1)
    print(f"現在 = {now_time:%Y-%m-%d %H:%M}（{'含開放中與借用中' if live else '營運時間外，只有逾期未還'}）")

    # 1. DEPARTMENT
    dept_cols = ["Dept_id", "Dept_Name"]
    dept_data = [{"Dept_id": k, "Dept_Name": v} for k, v in NTU_DEPTS.items()]
    dept_ids = list(NTU_DEPTS.keys())

    # 2. app_user (對齊後端 PostgreSQL Schema，避免 USER 保留字)
    user_cols = ["User_id", "User_Name", "Password_Hash", "Role", "Dept_id", "Status"]
    user_data = [
        {"User_id": "B11611044", "User_Name": "黃亮諭", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "6110", "Status": "Active"},
        {"User_id": "B10A01244", "User_Name": "高婧窈", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "A012", "Status": "Active"},
        {"User_id": "B11303006", "User_Name": "黃昱祺", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "3030", "Status": "Active"},
        {"User_id": "B11901131", "User_Name": "蔡伊甯", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "9010", "Status": "Active"}
    ]
    user_ids = {u["User_id"] for u in user_data}

    fake_names = make_names(NUM_USERS, reserved=[u["User_Name"] for u in user_data])  # 虛構姓名

    count = 0
    while count < NUM_USERS:
        chosen_dept = random.choice(dept_ids)
        uid = generate_ntu_studentid(chosen_dept)
        if uid not in user_ids:
            user_ids.add(uid)
            count += 1
            # 使用者帳號狀態隨機：95% Active, 5% Deleted
            user_status = random.choices(['Active', 'Deleted'], weights=[95, 5])[0]
            user_data.append({
                "User_id": uid,
                "User_Name": fake_names[count - 1],
                "Password_Hash": gen_hash(),
                "Role": "User",
                "Dept_id": chosen_dept,
                "Status": user_status
            })

    # 僅一般使用者參與借還車與檢舉，避免 Admin 帳號混入交易紀錄
    normal_user_ids = [u["User_id"] for u in user_data if u["Role"] == "User"]
    active_user_ids = [u["User_id"] for u in user_data if u["Role"] == "User" and u["Status"] == "Active"]
    deleted_user_ids = [u["User_id"] for u in user_data if u["Role"] == "User" and u["Status"] == "Deleted"]
    user_by_id = {u["User_id"]: u for u in user_data}

    # 3. BIKE & BIKE_FEATURE
    bike_cols = ["Bike_id", "Owner_id", "Lock_Password_Encrypted", "Lock_Password_Updated_At", "Status"]
    bike_feat_cols = ["Bike_id", "Feature"]
    bike_data = []
    bike_feat_data = []
    for i in range(1, NUM_BIKES + 1):
        owner_id = random.choice(normal_user_ids)
        if user_by_id[owner_id]["Status"] == "Deleted":
            # 停權車主的車輛不應維持 Available
            bike_status = "Removed"
        else:
            # 單車狀態隨機：85% Available, 10% Maintenance, 5% Removed
            bike_status = random.choices(['Available', 'Maintenance', 'Removed'], weights=[85, 10, 5])[0]
        bike_data.append({
            "Bike_id": i,
            "Owner_id": owner_id,
            "Lock_Password_Encrypted": "",  # 佔位，載入後由後端處理（npm run db:postload）
            "Lock_Password_Updated_At": fmt_ts(base_time - timedelta(days=random.randint(1, 90), hours=random.randint(0, 23))),
            "Status": bike_status
        })
        for feat in random.sample(['黑色', '有菜籃', '無變速', '紅色貼紙', '手機架', '坐墊破損'], random.randint(1, 3)):
            bike_feat_data.append({"Bike_id": i, "Feature": feat})

    bike_by_id = {b["Bike_id"]: b for b in bike_data}
    available_bike_ids = [
        b["Bike_id"] for b in bike_data
        if b["Status"] == "Available" and user_by_id[b["Owner_id"]]["Status"] == "Active"
    ]

    # 4. LANDMARK (由 ntu_landmarks.json 匯入真實台大校本部地標)
    landmark_cols = ["Landmark_id", "Landmark_Name", "Center_Lat", "Center_Lng", "Status"]

    # 5. CLEARANCE_SCHEDULE (依狀態對齊過去／未來日期，且確保 Start_Time < End_Time)
    clearance_cols = ["Schedule_id", "Landmark_id", "Scheduled_Date", "Start_Time", "End_Time", "Status"]
    clearance_data = []
    # 優先包含企劃書提及之淨空地點（明達館、機械工程館、植物標本館）
    preferred_clearance_lms = [
        lm["Landmark_id"] for lm in landmark_data
        if lm["Landmark_Name"] in {"明達館", "機械工程館", "植物標本館"}
    ]
    clearance_plan = [
        ("Planned", today_date + timedelta(days=3), "08:00:00", "12:00:00"),
        ("Planned", today_date + timedelta(days=6), "08:00:00", "12:00:00"),
        ("Planned", today_date + timedelta(days=10), "13:00:00", "17:00:00"),
        ("Completed", today_date - timedelta(days=12), "08:00:00", "12:00:00"),
        ("Cancelled", today_date + timedelta(days=2), "09:00:00", "12:00:00"),
    ]
    for i, (cs_status, sched_dt, st_time, ed_time) in enumerate(clearance_plan, start=1):
        lm_id = preferred_clearance_lms[i - 1] if i <= len(preferred_clearance_lms) else random.choice(active_landmark_ids)
        clearance_data.append({
            "Schedule_id": i,
            "Landmark_id": lm_id,
            "Scheduled_Date": sched_dt.strftime('%Y-%m-%d'),
            "Start_Time": st_time,
            "End_Time": ed_time,
            "Status": cs_status
        })

    # 6. AVAILABLE_SLOT
    # 規則：
    # - Open_At / Return_Deadline 皆為台北時間同日 07:00–22:00，且 Return_Deadline > Open_At
    # - 同一台車在歷史與進行中時段均不重疊，且最多僅一筆 Open 或 Unreturned
    # - 僅 Available 車輛（且車主為 Active）可有 Open / Unreturned 時段
    slot_cols = ["Slot_id", "Bike_id", "Landmark_id", "Open_At", "Return_Deadline", "Init_Lat", "Init_Lng", "Init_Photo", "Allowed_Radius", "Status"]
    slot_data = []
    slot_meta = {}  # slot_id -> dict(open_dt, deadline_dt, bike_id, owner_id, init_lat, init_lng, allowed_radius, status)
    bike_slot_intervals = {b["Bike_id"]: [] for b in bike_data}
    active_bikes_for_slots = set()

    def add_slot(slot_id, bike_id, lm_id, open_dt, deadline_dt, slot_status):
        lm_info = landmark_by_id[lm_id]
        allowed_radius = random.randrange(10, 501, 10)
        lat, lng = get_coord_within_radius(lm_info["Center_Lat"], lm_info["Center_Lng"], max_radius_m=50)
        bike_slot_intervals[bike_id].append((open_dt, deadline_dt))
        slot_data.append({
            "Slot_id": slot_id,
            "Bike_id": bike_id,
            "Landmark_id": lm_id,
            "Open_At": fmt_ts(open_dt),
            "Return_Deadline": fmt_ts(deadline_dt),
            "Init_Lat": lat,
            "Init_Lng": lng,
            "Init_Photo": f"init_{slot_id}.jpg",
            "Allowed_Radius": allowed_radius,
            "Status": slot_status
        })
        slot_meta[slot_id] = {
            "slot_id": slot_id,
            "bike_id": bike_id,
            "landmark_id": lm_id,
            "owner_id": bike_by_id[bike_id]["Owner_id"],
            "open_dt": open_dt,
            "deadline_dt": deadline_dt,
            "init_lat": lat,
            "init_lng": lng,
            "allowed_radius": allowed_radius,
            "status": slot_status,
        }

    next_slot_id = 1

    # 6a. 進行中時段：約 150 筆 Open（僅營運時間內）、約 40 筆 Unreturned（每台可用車最多 1 筆）
    sampled_active_bikes = random.sample(available_bike_ids, min(190, len(available_bike_ids)))
    open_slot_bikes = sampled_active_bikes[:150] if live else []
    unreturned_slot_bikes = sampled_active_bikes[150:]

    for bike_id in open_slot_bikes:
        active_bikes_for_slots.add(bike_id)
        open_hour = random.randint(7, max(7, min(13, int(now_h) - 2)))
        open_min = random.choice([0, 15, 30, 45])
        open_dt = min(today_date + timedelta(hours=open_hour, minutes=open_min), now_time - timedelta(minutes=5))
        deadline_hour = random.randint(max(16, int(now_h) + 1), 22)
        deadline_min = 0 if deadline_hour == 22 else random.choice([0, 15, 30, 45])
        deadline_dt = max(today_date + timedelta(hours=deadline_hour, minutes=deadline_min), now_time + timedelta(minutes=5))
        add_slot(next_slot_id, bike_id, pick_landmark(), open_dt, deadline_dt, "Open")
        next_slot_id += 1

    now_m = now_time.hour * 60 + now_time.minute
    for bike_id in unreturned_slot_bikes:
        active_bikes_for_slots.add(bike_id)
        # 逾期未還時段：最近 5 天內任一天（今天需現在 ≥ 07:35 才放得下 30 分鐘的時段）
        days_ago = random.randint(0 if now_m >= 7 * 60 + 35 and now_time.weekday() < 5 else 1, 4)
        while days_ago and (today_date - timedelta(days=days_ago)).weekday() >= 5:  # 歷史只有平日
            days_ago = random.randint(1, 4)
        if days_ago == 0:
            open_m = random.randrange(7 * 60, min((now_m - 35) // 15 * 15, 21 * 60 + 30) + 1, 15)
            deadline_m = open_m + random.randrange(30, min(240, now_m - 5 - open_m, 22 * 60 - open_m) // 15 * 15 + 1, 15)
            open_dt, deadline_dt = today_date + timedelta(minutes=open_m), today_date + timedelta(minutes=deadline_m)
        else:
            day = today_date - timedelta(days=days_ago)
            open_dt = day + timedelta(hours=random.randint(8, 16), minutes=random.choice([0, 15, 30]))
            deadline_dt = min(open_dt + timedelta(hours=random.randint(2, 5)), day + timedelta(hours=22))
        add_slot(next_slot_id, bike_id, pick_landmark(), open_dt, deadline_dt, "Unreturned")
        bike_slot_intervals[bike_id][-1] = (open_dt, now_time + timedelta(hours=12))  # 單車未歸還，占用到現在
        next_slot_id += 1

    # 6b. 產生歷史時段（Closed / Cancelled），確保同車無時間重疊且嚴格落在同日 07:00–22:00
    while next_slot_id <= NUM_SLOTS:
        bike_id = random.randint(1, NUM_BIKES)
        day_offset = random.randint(0, history_days - 1)
        slot_day = base_time + timedelta(days=day_offset)
        if slot_day.weekday() >= 5:  # 週末不營運，歷史只產生平日
            continue
        lm_id = pick_landmark()
        dur_hours = random.randint(3, 6)
        # 開放時刻依需求曲線加權
        open_hours = list(range(7, 18))
        open_hour = random.choices(open_hours, weights=[window_demand(lm_profile[lm_id], h, min(h + dur_hours, 22)) for h in open_hours])[0]
        open_min = random.choice([0, 10, 20, 30, 40, 50])
        open_dt = slot_day + timedelta(hours=open_hour, minutes=open_min)
        day_close = slot_day + timedelta(hours=22)
        deadline_dt = min(open_dt + timedelta(hours=dur_hours), day_close)
        if deadline_dt <= open_dt + timedelta(minutes=60):
            continue
        if has_overlap(bike_slot_intervals[bike_id], open_dt, deadline_dt):
            continue
        slot_status = random.choices(["Closed", "Cancelled"], weights=[88, 12])[0]
        add_slot(next_slot_id, bike_id, lm_id, open_dt, deadline_dt, slot_status)
        next_slot_id += 1

    # 7. RENTAL & RATING
    # 規則：
    # - 控管 active_slots_for_rentals（同槽最多 1 筆 Ongoing/Overdue）
    # - 控管 active_borrowers（同借車者最多 1 筆 Ongoing/Overdue，對齊 rental_one_active_per_borrower）
    # - Cancelled 時段不產生任何租借；Closed 時段僅有 Returned 租借
    # - Open 時段僅允許先前的 Returned 接力與最多 1 筆 Ongoing 租借
    # - Unreturned 時段必定對應 1 筆 Overdue 租借
    # - 同一時段內各筆租借依序接力不重疊，且皆落在 [Open_At, Return_Deadline] 內
    # - 排除自借（Borrower_id != Owner_id）與同一借車者重疊租借
    rental_cols = ["Rental_id", "Borrower_id", "Slot_id", "Start_At", "Actual_Return_At", "Return_Lat", "Return_Lng", "Return_Photo", "Status"]
    rating_cols = ["Rental_id", "Rater_Role", "Score", "Comment", "Rated_At"]
    rental_data = []
    rating_data = []
    rental_meta = {}  # rental_id -> dict(borrower_id, owner_id, start_dt, return_dt, status)

    active_slots_for_rentals = set()
    active_borrowers = set()
    borrower_intervals = {uid: [] for uid in normal_user_ids}

    def pick_borrower(owner_id, start_dt, end_dt, active_only=False):
        pool = active_user_ids if active_only else normal_user_ids
        for _ in range(40):
            uid = random.choice(pool)
            if uid == owner_id:
                continue
            if active_only and uid in active_borrowers:
                continue
            if not has_overlap(borrower_intervals[uid], start_dt, end_dt):
                return uid
        # 若隨機碰撞過多則線性掃描保底
        for uid in pool:
            if uid == owner_id:
                continue
            if active_only and uid in active_borrowers:
                continue
            if not has_overlap(borrower_intervals[uid], start_dt, end_dt):
                return uid
        return None

    next_rental_id = 1

    def record_rental(slot_info, borrower_id, start_dt, ret_dt, rental_status):
        nonlocal next_rental_id
        rid = next_rental_id
        next_rental_id += 1

        if rental_status == "Returned":
            ret_at_str = fmt_ts(ret_dt)
            lat, lng = get_coord_within_radius(slot_info["init_lat"], slot_info["init_lng"], slot_info["allowed_radius"])
            photo = f"ret_{rid}.jpg"
            borrower_intervals[borrower_id].append((start_dt, ret_dt))
        else:
            ret_at_str = None
            lat = None
            lng = None
            photo = None
            active_slots_for_rentals.add(slot_info["slot_id"])
            active_borrowers.add(borrower_id)
            borrower_intervals[borrower_id].append((start_dt, now_time + timedelta(hours=12)))

        rental_data.append({
            "Rental_id": rid,
            "Borrower_id": borrower_id,
            "Slot_id": slot_info["slot_id"],
            "Start_At": fmt_ts(start_dt),
            "Actual_Return_At": ret_at_str,
            "Return_Lat": lat,
            "Return_Lng": lng,
            "Return_Photo": photo,
            "Status": rental_status
        })
        rental_meta[rid] = {
            "rental_id": rid,
            "borrower_id": borrower_id,
            "owner_id": slot_info["owner_id"],
            "start_dt": start_dt,
            "return_dt": ret_dt,
            "status": rental_status,
        }

        # 評價資料 (僅針對已歸還的租借產生評價，確保 Rated_At > Actual_Return_At)
        if rental_status == "Returned":
            rated_at = ret_dt + timedelta(minutes=random.randint(5, 45))
            rating_data.append({
                "Rental_id": rid,
                "Rater_Role": "Borrower",
                "Score": random.randint(2, 5),
                "Comment": random.choice(["Great!", "Good", "Normal", "Nice bike"]),
                "Rated_At": fmt_ts(rated_at)
            })
            if random.random() > 0.3:
                rated_at_owner = rated_at + timedelta(minutes=random.randint(15, 90))
                rating_data.append({
                    "Rental_id": rid,
                    "Rater_Role": "Owner",
                    "Score": random.randint(3, 5),
                    "Comment": random.choice(["Thanks!", "Good borrower", "Returned on time"]),
                    "Rated_At": fmt_ts(rated_at_owner)
                })

    # 7a. 為每一筆 Unreturned 時段建立 1 筆對應的 Overdue 租借（可含前置 Returned 接力）
    unreturned_slots = [m for m in slot_meta.values() if m["status"] == "Unreturned"]
    for s_info in unreturned_slots:
        cursor = s_info["open_dt"] + timedelta(minutes=random.randint(5, 20))
        # 若時段足夠長，50% 機率先有一棒正常還車
        if (s_info["deadline_dt"] - cursor) >= timedelta(minutes=90) and random.random() < 0.5:
            leg_end = cursor + timedelta(minutes=random.randint(25, 50))
            b_prev = pick_borrower(s_info["owner_id"], cursor, leg_end, active_only=False)
            if b_prev:
                record_rental(s_info, b_prev, cursor, leg_end, "Returned")
                cursor = leg_end + timedelta(minutes=random.randint(5, 15))
        # 最後一棒為逾期未還 (Overdue)
        if cursor >= s_info["deadline_dt"]:
            cursor = s_info["open_dt"] + timedelta(minutes=5)
        b_over = pick_borrower(s_info["owner_id"], cursor, now_time + timedelta(hours=12), active_only=True)
        if b_over:
            record_rental(s_info, b_over, cursor, None, "Overdue")

    # 7b. 為 Open 時段建立部分歷史接力（於 now_time 前歸還）及約 60 筆進行中 (Ongoing) 租借
    open_slots = [m for m in slot_meta.values() if m["status"] == "Open"]
    ongoing_target_ids = {s["slot_id"] for s in random.sample(open_slots, min(60, len(open_slots)))}
    for s_info in open_slots:
        cursor = s_info["open_dt"] + timedelta(minutes=random.randint(5, 25))
        # 最多 1 筆已於 now_time 前還車的前置接力
        if (now_time - cursor) >= timedelta(minutes=90) and random.random() < 0.5:
            leg_end = cursor + timedelta(minutes=random.randint(25, 50))
            if leg_end < now_time - timedelta(minutes=20):
                b_prev = pick_borrower(s_info["owner_id"], cursor, leg_end, active_only=False)
                if b_prev:
                    record_rental(s_info, b_prev, cursor, leg_end, "Returned")
                    cursor = leg_end + timedelta(minutes=random.randint(5, 15))
        if s_info["slot_id"] in ongoing_target_ids and cursor < now_time - timedelta(minutes=5):
            b_on = pick_borrower(s_info["owner_id"], cursor, now_time + timedelta(hours=12), active_only=True)
            if b_on:
                record_rental(s_info, b_on, cursor, None, "Ongoing")

    # 7c. 將剩餘租借筆數以接力方式分配至歷史 Closed 時段，補足至 NUM_RENTALS
    closed_slots = [m for m in slot_meta.values() if m["status"] == "Closed"]
    slot_cursors = {s["slot_id"]: s["open_dt"] + timedelta(minutes=random.randint(3, 15)) for s in closed_slots}
    # 第一輪先給每個 Closed 時段平均 2 筆接力，再補足至 NUM_RENTALS
    candidate_slots = list(closed_slots)
    random.shuffle(candidate_slots)

    # 需求越高越常被借（前 20% 每輪都嘗試）
    slot_demand = {
        s["slot_id"]: window_demand(lm_profile[s["landmark_id"]], hour_of(s["open_dt"]), hour_of(s["deadline_dt"])) * math.sqrt(lm_weight[s["landmark_id"]])
        for s in closed_slots
    }
    demand_ref = sorted(slot_demand.values())[int(len(slot_demand) * 0.8)]
    attempt_p = {sid: max(0.1, min(1.0, d / demand_ref)) for sid, d in slot_demand.items()}

    def try_add_closed_leg(s_info):
        sid = s_info["slot_id"]
        cursor = slot_cursors[sid]
        remaining_min = int((s_info["deadline_dt"] - cursor).total_seconds() // 60)
        if remaining_min < 20:
            return False
        # 等待時間依需求曲線加權（最多 90 分鐘，不超出時段）
        max_wait = min(90, remaining_min - 15)
        if max_wait > 0:
            waits = list(range(0, max_wait + 1, 5))
            wait = random.choices(waits, weights=[profile_at(lm_profile[s_info["landmark_id"]], hour_of(cursor + timedelta(minutes=w))) for w in waits])[0]
            cursor = cursor + timedelta(minutes=wait)
            remaining_min -= wait
        dur_min = random.randint(15, min(75, remaining_min))
        ret_dt = cursor + timedelta(minutes=dur_min)
        borrower = pick_borrower(s_info["owner_id"], cursor, ret_dt, active_only=False)
        if not borrower:
            return False
        record_rental(s_info, borrower, cursor, ret_dt, "Returned")
        slot_cursors[sid] = ret_dt + timedelta(minutes=random.randint(5, 15))
        return True

    # 先每輪輪詢 Closed 時段產生接力租借，直到達到 NUM_RENTALS
    relax = False  # 偏好時段排滿後改為全部嘗試
    while next_rental_id <= NUM_RENTALS:
        progressed = False
        random.shuffle(candidate_slots)
        for s_info in candidate_slots:
            if next_rental_id > NUM_RENTALS:
                break
            if not relax and random.random() > attempt_p[s_info["slot_id"]]:
                continue
            if try_add_closed_leg(s_info):
                progressed = True
        if not progressed:
            if relax:
                break
            relax = True

    # 8. REPORT
    # 規則：
    # - Reporter_id != Target_id，且皆為一般使用者
    # - 綁定 Rental_id 時，檢舉人與被檢舉人為該筆租借的當事人，且 Created_At >= Start_At
    # - 保留約 20% Rental_id IS NULL 的非特定租借檢舉
    # - Status = 'Upheld' 的 Target_id 一律對應 USER.Status = 'Deleted'（連動停權）
    report_cols = ["Report_id", "Reporter_id", "Target_id", "Rental_id", "Report_Type", "Evidence_Photo", "Status", "Created_At", "Resolved_At"]
    report_data = []
    deleted_user_set = set(deleted_user_ids)
    rentals_with_deleted_party = [
        rm for rm in rental_meta.values()
        if rm["status"] == "Returned"
        and rm["start_dt"] <= now_time - timedelta(days=4)
        and (rm["borrower_id"] in deleted_user_set or rm["owner_id"] in deleted_user_set)
    ]
    rentals_historical = [
        rm for rm in rental_meta.values()
        if rm["status"] == "Returned" and rm["start_dt"] <= now_time - timedelta(days=4)
    ]

    for i in range(1, 51):
        rep_status = random.choices(["Pending", "Upheld", "Rejected"], weights=[40, 30, 30])[0]
        use_rental = (random.random() < 0.8)

        if rep_status == "Upheld":
            # 檢舉成立：被檢舉者必為 Deleted 帳號
            if use_rental and rentals_with_deleted_party:
                rm = random.choice(rentals_with_deleted_party)
                if rm["borrower_id"] in deleted_user_set:
                    target_id, reporter_id = rm["borrower_id"], rm["owner_id"]
                else:
                    target_id, reporter_id = rm["owner_id"], rm["borrower_id"]
                rental_id = rm["rental_id"]
                created_at = rm["start_dt"] + timedelta(hours=random.randint(2, 36))
            else:
                target_id = random.choice(deleted_user_ids)
                reporter_id = random.choice([u for u in active_user_ids if u != target_id])
                rental_id = None
                created_at = base_time + timedelta(days=random.randint(1, history_days - 5), hours=random.randint(9, 20))
        else:
            if use_rental and rentals_historical:
                rm = random.choice(rentals_historical)
                if random.random() < 0.5:
                    reporter_id, target_id = rm["owner_id"], rm["borrower_id"]
                else:
                    reporter_id, target_id = rm["borrower_id"], rm["owner_id"]
                rental_id = rm["rental_id"]
                created_at = rm["start_dt"] + timedelta(hours=random.randint(2, 36))
            else:
                reporter_id, target_id = random.sample(normal_user_ids, 2)
                rental_id = None
                created_at = base_time + timedelta(days=random.randint(1, history_days - 5), hours=random.randint(9, 20))

        if created_at > now_time - timedelta(hours=2):
            created_at = now_time - timedelta(hours=random.randint(3, 24))

        if rep_status != "Pending":
            resolved_dt = min(created_at + timedelta(days=random.randint(1, 3)), now_time - timedelta(minutes=10))
            if resolved_dt <= created_at:
                resolved_dt = created_at + timedelta(hours=1)
            resolved_at = fmt_ts(resolved_dt)
        else:
            resolved_at = None

        report_data.append({
            "Report_id": i,
            "Reporter_id": reporter_id,
            "Target_id": target_id,
            "Rental_id": rental_id,
            "Report_Type": random.choice(['Abandoned', 'Vandalism', 'Password_Leak', 'Other']),
            "Evidence_Photo": f"ev_{i}.jpg",
            "Status": rep_status,
            "Created_At": fmt_ts(created_at),
            "Resolved_At": resolved_at
        })

    # 9. YBIKE_STATION & YBIKE_HISTORY (從 stations_ntu_2026-10-26.csv 匯入資料)
    station_cols = ["Sno", "Sna", "Capacity", "Latitude", "Longitude"]
    history_cols = ["Sno", "Update_Time", "Available_Rent_Bikes", "Available_Return_Bikes"]
    station_data = []

    # 處理 YBIKE_STATION 資料
    for index, row in df_stations.iterrows():
        station_data.append({
            "Sno": row['StationID'],
            "Sna": row['StationNameZh_tw'],
            "Capacity": int(row['BikesCapacity']),
            "Latitude": row['PositionLat'],
            "Longitude": row['PositionLon']
        })

    # 處理 YBIKE_HISTORY 資料：真實快照（日期為 2026-10-20，與其他表不同）
    station_capacity = {st["Sno"]: st["Capacity"] for st in station_data}
    history_data = []
    for h in ybike_snapshots:
        # 可借車數 + 空位數不得超過 Capacity
        assert h["sno"] in station_capacity and h["rent"] + h["ret"] <= station_capacity[h["sno"]], h
        history_data.append({
            "Sno": h["sno"],
            "Update_Time": fmt_ts(datetime.strptime(h["t"], '%Y-%m-%d %H:%M:%S')),
            "Available_Rent_Bikes": h["rent"],
            "Available_Return_Bikes": h["ret"]
        })

    # ==========================================
    # 匯出資料為 CSV 並打包成 ZIP
    # ==========================================
    datasets = {
        "DEPARTMENT": (dept_cols, dept_data), "app_user": (user_cols, user_data), "BIKE": (bike_cols, bike_data),
        "BIKE_FEATURE": (bike_feat_cols, bike_feat_data), "LANDMARK": (landmark_cols, landmark_data),
        "CLEARANCE_SCHEDULE": (clearance_cols, clearance_data), "AVAILABLE_SLOT": (slot_cols, slot_data),
        "RENTAL": (rental_cols, rental_data), "RATING": (rating_cols, rating_data), "REPORT": (report_cols, report_data),
        "YBIKE_STATION": (station_cols, station_data), "YBIKE_HISTORY": (history_cols, history_data)
    }

    zip_filename = "ntu_p2p_bike_csv_data.zip"
    with zipfile.ZipFile(zip_filename, 'w', zipfile.ZIP_DEFLATED) as zf:
        for table_name, (cols, rows) in datasets.items():
            csv_filename = f"{table_name}.csv"
            with open(csv_filename, 'w', newline='', encoding='utf-8-sig') as f:
                writer = csv.DictWriter(f, fieldnames=cols)
                writer.writeheader()
                writer.writerows(rows)
            zf.write(csv_filename)
            os.remove(csv_filename)
    print(f"✅ 已生成 CSV 壓縮檔: {zip_filename}")

    # ==========================================
    # 匯出資料為 SQL
    # ==========================================
    def format_sql_val(val):
        if val is None: return "NULL"
        if isinstance(val, (int, float)): return str(val)

        # 處理字串中的單引號，避免 SQL injection 語法錯誤 (例如 'YouBike2.0_Foo's_Bar')
        val_str = str(val).replace("'", "''")
        return f"'{val_str}'"

    sql_filename = 'ntu_p2p_bike_massive.sql'
    with open(sql_filename, 'w', encoding='utf-8') as f:
        f.write("-- 建立表結構 (請搭配後端 PostgreSQL migration DDL 使用).\n\n")
        def write_sql_batch(table_name, columns, data_list, batch_size=1000):
            if not data_list: return
            for i in range(0, len(data_list), batch_size):
                batch = data_list[i:i+batch_size]
                f.write(f"INSERT INTO {table_name} ({', '.join(columns)}) VALUES \n")
                values_str = [f"({', '.join(format_sql_val(row[col]) for col in columns)})" for row in batch]
                f.write(",\n".join(values_str) + ";\n")

        for table_name, (cols, rows) in datasets.items():
            write_sql_batch(table_name, cols, rows)

        # 同步 PostgreSQL GENERATED BY DEFAULT AS IDENTITY 主鍵序列
        f.write("\n-- 同步 PostgreSQL IDENTITY 主鍵序列\n")
        f.write("SELECT setval(pg_get_serial_sequence('bike', 'bike_id'), COALESCE((SELECT MAX(bike_id) FROM bike), 1), true);\n")
        f.write("SELECT setval(pg_get_serial_sequence('landmark', 'landmark_id'), COALESCE((SELECT MAX(landmark_id) FROM landmark), 1), true);\n")
        f.write("SELECT setval(pg_get_serial_sequence('available_slot', 'slot_id'), COALESCE((SELECT MAX(slot_id) FROM available_slot), 1), true);\n")
        f.write("SELECT setval(pg_get_serial_sequence('rental', 'rental_id'), COALESCE((SELECT MAX(rental_id) FROM rental), 1), true);\n")
        f.write("SELECT setval(pg_get_serial_sequence('report', 'report_id'), COALESCE((SELECT MAX(report_id) FROM report), 1), true);\n")
        f.write("SELECT setval(pg_get_serial_sequence('clearance_schedule', 'schedule_id'), COALESCE((SELECT MAX(schedule_id) FROM clearance_schedule), 1), true);\n")

    print(f"✅ 已生成 SQL 檔案: {sql_filename}")

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='產生測試資料集')
    parser.add_argument('--now', help='指定「現在」（台北時間）："YYYY-MM-DD HH:MM"；預設為執行時間')
    args = parser.parse_args()
    generate_massive_data(datetime.strptime(args.now, '%Y-%m-%d %H:%M') if args.now else None)
