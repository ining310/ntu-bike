import argparse
import random
import math
from datetime import datetime, timedelta, timezone
import gzip
import os
import zipfile
import json
import string
import pandas as pd

# 人流：地標依名稱歸類，每類一條需求曲線
PROFILES = {
    'class': (0.10, [(8.5, 0.6, 0.7), (10.2, 0.6, 0.8), (12.2, 0.6, 0.9), (15.2, 0.7, 0.8), (17.2, 0.6, 0.7)]),
    'meal': (0.10, [(12.5, 0.9, 1.0), (18.5, 1.0, 0.8)]),
    'study': (0.15, [(10.0, 1.2, 0.6), (14.5, 1.5, 0.7), (19.5, 1.8, 0.8)]),
    'commute': (0.20, [(8.0, 0.8, 1.0), (12.2, 0.7, 0.7), (17.5, 1.0, 0.9), (21.0, 1.0, 0.5)]),
    'dorm': (0.10, [(7.8, 0.7, 0.8), (18.5, 1.0, 0.9), (21.0, 1.2, 0.8)]),
}

def profile_of(name):
    if '圖書館' in name: return 'study'
    if any(k in name for k in ('小福', '餐廳', '活動中心')): return 'meal'
    if any(k in name for k in ('校門', '路口', '捷運', '車棚')): return 'commute'
    if '舍' in name: return 'dorm'
    return 'class'

def profile_at(profile, hour):
    base, bumps = PROFILES[profile]
    return base + sum(amp * math.exp(-(((hour - c) / w) ** 2) / 2) for c, w, amp in bumps)

def window_demand(profile, start_h, end_h):
    steps = max(1, int((end_h - start_h) * 4))
    return sum(profile_at(profile, start_h + (i + 0.5) * (end_h - start_h) / steps) for i in range(steps)) / steps

def hour_of(dt):
    return dt.hour + dt.minute / 60

def landmark_popularity(rng, name):
    kind = profile_of(name)
    base = {'study': 4.0, 'meal': 4.0, 'commute': 4.0, 'dorm': 1.5, 'class': 1.0}[kind]
    if '餐廳' in name: base = 2.5
    if kind == 'class' and any(k in name for k in ('教學館', '大樓', '學院', '系館')): base *= 1.6
    if name in ('總圖書館', '校門口', '學生活動中心', '小福樓') or name.startswith('捷運公館站'): base *= 1.4
    return base * math.exp(rng.gauss(0, 0.3))

def generate_massive_data(now_time=None):
    random.seed(42)

    print("讀取來源設定檔...")
    try:
        with open('ntu_departments_only_bachelor.json', 'r', encoding='utf-8') as f:
            NTU_DEPTS = json.load(f)
        df_stations = pd.read_csv("stations_ntu_2026-10-26.csv")
        with open('ntu_landmarks.json', 'r', encoding='utf-8') as f:
            landmark_data = json.load(f)
        with gzip.open('ybike_history_ntu_2026-10-20.jsonl.gz', 'rt', encoding='utf-8') as f:
            ybike_snapshots = [json.loads(line) for line in f]
    except FileNotFoundError as e:
        print(f"錯誤: 檔案缺失 {e}")
        return

    df_stations = df_stations.dropna(subset=['StationID', 'StationNameZh_tw', 'BikesCapacity', 'PositionLat', 'PositionLon'])
    df_stations['StationID'] = df_stations['StationID'].astype(str)
    valid_station_snos = df_stations['StationID'].tolist()

    landmark_by_id = {lm["Landmark_id"]: lm for lm in landmark_data}
    landmark_ids = list(landmark_by_id.keys())
    active_landmark_ids = [lm["Landmark_id"] for lm in landmark_data if lm.get("Status") == "Active"]

    popularity_rng = random.Random(20261204)
    lm_profile = {lm["Landmark_id"]: profile_of(lm["Landmark_Name"]) for lm in landmark_data}
    lm_weight = {lm["Landmark_id"]: landmark_popularity(popularity_rng, lm["Landmark_Name"]) for lm in landmark_data}

    def pick_landmark():
        return random.choices(active_landmark_ids, weights=[lm_weight[i] for i in active_landmark_ids])[0]

    NUM_USERS = 1000
    NUM_BIKES = 500
    NUM_LANDMARKS = len(landmark_data)
    NUM_SLOTS = 5000
    NUM_RENTALS = 10000

    LAT_MIN, LAT_MAX = 25.0105, 25.0245
    LNG_MIN, LNG_MAX = 121.5325, 121.5475

    def fmt_ts(dt):
        return dt.strftime('%Y-%m-%dT%H:%M:%S+08:00')

    def haversine_m(lat1, lng1, lat2, lng2):
        r = 6371000.0
        p1, p2 = math.radians(lat1), math.radians(lat2)
        dp = math.radians(lat2 - lat1)
        dl = math.radians(lng2 - lng1)
        a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        return 2 * r * math.asin(math.sqrt(a))

    def get_coord_within_radius(center_lat, center_lng, max_radius_m):
        safe_radius = max(0.0, max_radius_m - 0.5)
        for _ in range(50):
            dist_m = math.sqrt(random.random()) * safe_radius
            angle = random.uniform(0, 2 * math.pi)
            dlat = (dist_m * math.cos(angle)) / 110770.0
            dlng = (dist_m * math.sin(angle)) / (111320.0 * math.cos(math.radians(center_lat)))
            lat, lng = round(center_lat + dlat, 6), round(center_lng + dlng, 6)
            if LAT_MIN <= lat <= LAT_MAX and LNG_MIN <= lng <= LNG_MAX and haversine_m(center_lat, center_lng, lat, lng) <= max_radius_m:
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
        return "hash_" + ''.join(random.choices(string.ascii_letters + string.digits, k=8))

    def has_overlap(intervals, start_dt, end_dt):
        for s, e in intervals:
            if start_dt < e and end_dt > s: return True
        return False

    print("開始模擬測試資料 (NoSQL 結構)...")
    if now_time is None:
        now_time = datetime.now(timezone(timedelta(hours=8))).replace(tzinfo=None, second=0, microsecond=0)
    today_date = now_time.replace(hour=0, minute=0, second=0, microsecond=0)
    now_h = now_time.hour + now_time.minute / 60
    live = 7 + 5 / 60 <= now_h < 22 - 5 / 60
    history_days = 30
    base_time = (today_date if now_h >= 22 else today_date - timedelta(days=1)) - timedelta(days=history_days - 1)

    # 1. USER
    user_data = [
        {"User_id": "B11611044", "User_Name": "黃亮諭", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "6110", "Status": "Active"},
        {"User_id": "B10A01244", "User_Name": "高婧窈", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "A012", "Status": "Active"},
        {"User_id": "B11303006", "User_Name": "黃昱祺", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "3030", "Status": "Active"},
        {"User_id": "B11901131", "User_Name": "蔡伊甯", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "9010", "Status": "Active"}
    ]
    user_ids = {u["User_id"] for u in user_data}
    dept_ids = list(NTU_DEPTS.keys())
    
    count = 0
    while count < NUM_USERS:
        chosen_dept = random.choice(dept_ids)
        uid = generate_ntu_studentid(chosen_dept)
        if uid not in user_ids:
            user_ids.add(uid)
            count += 1
            user_status = random.choices(['Active', 'Deleted'], weights=[95, 5])[0]
            user_data.append({
                "User_id": uid, "User_Name": f"User_{count}", "Password_Hash": gen_hash(), 
                "Role": "User", "Dept_id": chosen_dept, "Status": user_status
            })

    normal_user_ids = [u["User_id"] for u in user_data if u["Role"] == "User"]
    active_user_ids = [u["User_id"] for u in user_data if u["Role"] == "User" and u["Status"] == "Active"]
    deleted_user_ids = [u["User_id"] for u in user_data if u["Role"] == "User" and u["Status"] == "Deleted"]
    user_by_id = {u["User_id"]: u for u in user_data}
    user_basics = {u["User_id"]: {"id": u["User_id"], "name": u["User_Name"]} for u in user_data}

    # 2. BIKE
    bike_data = []
    bike_feat_data = []
    for i in range(1, NUM_BIKES + 1):
        owner_id = random.choice(normal_user_ids)
        bike_status = "Removed" if user_by_id[owner_id]["Status"] == "Deleted" else random.choices(['Available', 'Maintenance', 'Removed'], weights=[85, 10, 5])[0]
        bike_data.append({
            "Bike_id": i, "Owner_id": owner_id, "Lock_Password_Encrypted": "",
            "Lock_Password_Updated_At": fmt_ts(base_time - timedelta(days=random.randint(1, 90))), "Status": bike_status
        })
        for feat in random.sample(['黑色', '有菜籃', '無變速', '紅色貼紙', '手機架', '坐墊破損'], random.randint(1, 3)):
            bike_feat_data.append({"Bike_id": i, "Feature": feat})

    bike_by_id = {b["Bike_id"]: b for b in bike_data}
    available_bike_ids = [b["Bike_id"] for b in bike_data if b["Status"] == "Available" and user_by_id[b["Owner_id"]]["Status"] == "Active"]

    # 3. CLEARANCE_SCHEDULE
    clearance_data = []
    preferred_clearance_lms = [lm["Landmark_id"] for lm in landmark_data if lm["Landmark_Name"] in {"明達館", "機械工程館", "植物標本館"}]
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
            "Schedule_id": i, "Landmark_id": lm_id, "Scheduled_Date": sched_dt.strftime('%Y-%m-%d'),
            "Start_Time": st_time, "End_Time": ed_time, "Status": cs_status
        })

    # 4. SLOTS
    slot_data = []
    slot_meta = {}
    bike_slot_intervals = {b["Bike_id"]: [] for b in bike_data}
    active_bikes_for_slots = set()

    def add_slot(slot_id, bike_id, lm_id, open_dt, deadline_dt, slot_status):
        lm_info = landmark_by_id[lm_id]
        allowed_radius = random.randrange(10, 501, 10)
        lat, lng = get_coord_within_radius(lm_info["Center_Lat"], lm_info["Center_Lng"], 50)
        bike_slot_intervals[bike_id].append((open_dt, deadline_dt))
        slot_data.append({
            "Slot_id": slot_id, "Bike_id": bike_id, "Landmark_id": lm_id, "Open_At": open_dt, "Return_Deadline": deadline_dt,
            "Init_Lat": lat, "Init_Lng": lng, "Init_Photo": f"init_{slot_id}.jpg", "Allowed_Radius": allowed_radius, "Status": slot_status
        })
        slot_meta[slot_id] = {
            "slot_id": slot_id, "bike_id": bike_id, "landmark_id": lm_id, "owner_id": bike_by_id[bike_id]["Owner_id"],
            "open_dt": open_dt, "deadline_dt": deadline_dt, "init_lat": lat, "init_lng": lng, "allowed_radius": allowed_radius, "status": slot_status
        }

    next_slot_id = 1
    sampled_active_bikes = random.sample(available_bike_ids, min(190, len(available_bike_ids)))
    open_slot_bikes = sampled_active_bikes[:150] if live else []
    unreturned_slot_bikes = sampled_active_bikes[150:]

    for bike_id in open_slot_bikes:
        active_bikes_for_slots.add(bike_id)
        open_dt = min(today_date + timedelta(hours=random.randint(7, max(7, min(13, int(now_h)-2))), minutes=random.choice([0,15,30,45])), now_time - timedelta(minutes=5))
        deadline_hour = random.randint(max(16, int(now_h)+1), 22)
        deadline_dt = max(today_date + timedelta(hours=deadline_hour, minutes=0 if deadline_hour==22 else random.choice([0,15,30,45])), now_time + timedelta(minutes=5))
        add_slot(next_slot_id, bike_id, pick_landmark(), open_dt, deadline_dt, "Open")
        next_slot_id += 1

    now_m = now_time.hour * 60 + now_time.minute
    for bike_id in unreturned_slot_bikes:
        active_bikes_for_slots.add(bike_id)
        days_ago = random.randint(0 if now_m >= 7*60+35 else 1, 4)
        if days_ago == 0:
            open_m = random.randrange(7*60, min((now_m-35)//15*15, 21*60+30)+1, 15)
            deadline_m = open_m + random.randrange(30, min(240, now_m-5-open_m, 22*60-open_m)//15*15+1, 15)
            open_dt, deadline_dt = today_date + timedelta(minutes=open_m), today_date + timedelta(minutes=deadline_m)
        else:
            day = today_date - timedelta(days=days_ago)
            open_dt = day + timedelta(hours=random.randint(8,16), minutes=random.choice([0,15,30]))
            deadline_dt = min(open_dt + timedelta(hours=random.randint(2,5)), day + timedelta(hours=22))
        add_slot(next_slot_id, bike_id, pick_landmark(), open_dt, deadline_dt, "Unreturned")
        bike_slot_intervals[bike_id][-1] = (open_dt, now_time + timedelta(hours=12))
        next_slot_id += 1

    while next_slot_id <= NUM_SLOTS:
        bike_id = random.randint(1, NUM_BIKES)
        slot_day = base_time + timedelta(days=random.randint(0, history_days - 1))
        lm_id = pick_landmark()
        dur_hours = random.randint(3, 6)
        open_hours = list(range(7, 18))
        open_hour = random.choices(open_hours, weights=[window_demand(lm_profile[lm_id], h, min(h + dur_hours, 22)) for h in open_hours])[0]
        open_dt = slot_day + timedelta(hours=open_hour, minutes=random.choice([0,10,20,30,40,50]))
        deadline_dt = min(open_dt + timedelta(hours=dur_hours), slot_day + timedelta(hours=22))
        if deadline_dt <= open_dt + timedelta(minutes=60) or has_overlap(bike_slot_intervals[bike_id], open_dt, deadline_dt):
            continue
        add_slot(next_slot_id, bike_id, lm_id, open_dt, deadline_dt, random.choices(["Closed", "Cancelled"], weights=[88, 12])[0])
        next_slot_id += 1

    # 5. RENTALS & RATINGS
    rental_data = []
    rating_data = []
    rental_meta = {}
    active_slots_for_rentals = set()
    active_borrowers = set()
    borrower_intervals = {uid: [] for uid in normal_user_ids}

    def pick_borrower(owner_id, start_dt, end_dt, active_only=False):
        pool = active_user_ids if active_only else normal_user_ids
        for uid in random.sample(pool, min(100, len(pool))):
            if uid != owner_id and (not active_only or uid not in active_borrowers) and not has_overlap(borrower_intervals[uid], start_dt, end_dt):
                return uid
        return None

    next_rental_id = 1
    def record_rental(slot_info, borrower_id, start_dt, ret_dt, rental_status):
        nonlocal next_rental_id
        rid = next_rental_id
        next_rental_id += 1

        if rental_status == "Returned":
            lat, lng = get_coord_within_radius(slot_info["init_lat"], slot_info["init_lng"], slot_info["allowed_radius"])
            borrower_intervals[borrower_id].append((start_dt, ret_dt))
            photo = f"ret_{rid}.jpg"
        else:
            lat, lng, ret_dt, photo = None, None, None, None
            active_slots_for_rentals.add(slot_info["slot_id"])
            active_borrowers.add(borrower_id)
            borrower_intervals[borrower_id].append((start_dt, now_time + timedelta(hours=12)))

        rental_data.append({
            "Rental_id": rid, "Borrower_id": borrower_id, "Slot_id": slot_info["slot_id"], "Start_At": start_dt,
            "Actual_Return_At": ret_dt, "Return_Lat": lat, "Return_Lng": lng, "Return_Photo": photo, "Status": rental_status
        })
        rental_meta[rid] = {"rental_id": rid, "borrower_id": borrower_id, "owner_id": slot_info["owner_id"], "start_dt": start_dt, "return_dt": ret_dt, "status": rental_status}

        if rental_status == "Returned":
            rated_at = ret_dt + timedelta(minutes=random.randint(5, 45))
            rating_data.append({"Rental_id": rid, "Rater_Role": "Borrower", "Score": random.randint(2, 5), "Comment": random.choice(["Great!", "Good", "Normal", "Nice bike"]), "Rated_At": rated_at})
            if random.random() > 0.3:
                rating_data.append({"Rental_id": rid, "Rater_Role": "Owner", "Score": random.randint(3, 5), "Comment": random.choice(["Thanks!", "Good borrower", "Returned on time"]), "Rated_At": rated_at + timedelta(minutes=random.randint(15, 90))})

    for s_info in [m for m in slot_meta.values() if m["status"] == "Unreturned"]:
        cursor = s_info["open_dt"] + timedelta(minutes=random.randint(5, 20))
        if (s_info["deadline_dt"] - cursor) >= timedelta(minutes=90) and random.random() < 0.5:
            leg_end = cursor + timedelta(minutes=random.randint(25, 50))
            b_prev = pick_borrower(s_info["owner_id"], cursor, leg_end, False)
            if b_prev:
                record_rental(s_info, b_prev, cursor, leg_end, "Returned")
                cursor = leg_end + timedelta(minutes=random.randint(5, 15))
        if cursor >= s_info["deadline_dt"]: cursor = s_info["open_dt"] + timedelta(minutes=5)
        b_over = pick_borrower(s_info["owner_id"], cursor, now_time + timedelta(hours=12), True)
        if b_over: record_rental(s_info, b_over, cursor, None, "Overdue")

    open_slots = [m for m in slot_meta.values() if m["status"] == "Open"]
    ongoing_target_ids = {s["slot_id"] for s in random.sample(open_slots, min(60, len(open_slots)))}
    for s_info in open_slots:
        cursor = s_info["open_dt"] + timedelta(minutes=random.randint(5, 25))
        if (now_time - cursor) >= timedelta(minutes=90) and random.random() < 0.5:
            leg_end = cursor + timedelta(minutes=random.randint(25, 50))
            if leg_end < now_time - timedelta(minutes=20):
                b_prev = pick_borrower(s_info["owner_id"], cursor, leg_end, False)
                if b_prev:
                    record_rental(s_info, b_prev, cursor, leg_end, "Returned")
                    cursor = leg_end + timedelta(minutes=random.randint(5, 15))
        if s_info["slot_id"] in ongoing_target_ids and cursor < now_time - timedelta(minutes=5):
            b_on = pick_borrower(s_info["owner_id"], cursor, now_time + timedelta(hours=12), True)
            if b_on: record_rental(s_info, b_on, cursor, None, "Ongoing")

    closed_slots = [m for m in slot_meta.values() if m["status"] == "Closed"]
    slot_cursors = {s["slot_id"]: s["open_dt"] + timedelta(minutes=random.randint(3, 15)) for s in closed_slots}
    candidate_slots = list(closed_slots)
    
    slot_demand = {s["slot_id"]: window_demand(lm_profile[s["landmark_id"]], hour_of(s["open_dt"]), hour_of(s["deadline_dt"])) * math.sqrt(lm_weight[s["landmark_id"]]) for s in closed_slots}
    demand_ref = sorted(slot_demand.values())[int(len(slot_demand) * 0.8)]
    attempt_p = {sid: max(0.1, min(1.0, d / demand_ref)) for sid, d in slot_demand.items()}

    def try_add_closed_leg(s_info):
        sid = s_info["slot_id"]
        cursor = slot_cursors[sid]
        remaining_min = int((s_info["deadline_dt"] - cursor).total_seconds() // 60)
        if remaining_min < 20: return False
        max_wait = min(90, remaining_min - 15)
        if max_wait > 0:
            waits = list(range(0, max_wait + 1, 5))
            wait = random.choices(waits, weights=[profile_at(lm_profile[s_info["landmark_id"]], hour_of(cursor + timedelta(minutes=w))) for w in waits])[0]
            cursor += timedelta(minutes=wait)
            remaining_min -= wait
        ret_dt = cursor + timedelta(minutes=random.randint(15, min(75, remaining_min)))
        borrower = pick_borrower(s_info["owner_id"], cursor, ret_dt, False)
        if not borrower: return False
        record_rental(s_info, borrower, cursor, ret_dt, "Returned")
        slot_cursors[sid] = ret_dt + timedelta(minutes=random.randint(5, 15))
        return True

    relax = False
    while next_rental_id <= NUM_RENTALS:
        progressed = False
        random.shuffle(candidate_slots)
        for s_info in candidate_slots:
            if next_rental_id > NUM_RENTALS: break
            if not relax and random.random() > attempt_p[s_info["slot_id"]]: continue
            if try_add_closed_leg(s_info): progressed = True
        if not progressed:
            if relax: break
            relax = True

    # 6. REPORTS
    report_data = []
    deleted_user_set = set(deleted_user_ids)
    rentals_with_deleted_party = [rm for rm in rental_meta.values() if rm["status"] == "Returned" and rm["start_dt"] <= now_time - timedelta(days=4) and (rm["borrower_id"] in deleted_user_set or rm["owner_id"] in deleted_user_set)]
    rentals_historical = [rm for rm in rental_meta.values() if rm["status"] == "Returned" and rm["start_dt"] <= now_time - timedelta(days=4)]

    for i in range(1, 51):
        rep_status = random.choices(["Pending", "Upheld", "Rejected"], weights=[40, 30, 30])[0]
        use_rental = (random.random() < 0.8)

        if rep_status == "Upheld" and use_rental and rentals_with_deleted_party:
            rm = random.choice(rentals_with_deleted_party)
            target_id, reporter_id = (rm["borrower_id"], rm["owner_id"]) if rm["borrower_id"] in deleted_user_set else (rm["owner_id"], rm["borrower_id"])
            rental_id, created_at = rm["rental_id"], rm["start_dt"] + timedelta(hours=random.randint(2, 36))
        elif rep_status == "Upheld":
            target_id = random.choice(deleted_user_ids)
            reporter_id = random.choice([u for u in active_user_ids if u != target_id])
            rental_id, created_at = None, base_time + timedelta(days=random.randint(1, history_days - 5), hours=random.randint(9, 20))
        elif use_rental and rentals_historical:
            rm = random.choice(rentals_historical)
            reporter_id, target_id = (rm["owner_id"], rm["borrower_id"]) if random.random() < 0.5 else (rm["borrower_id"], rm["owner_id"])
            rental_id, created_at = rm["rental_id"], rm["start_dt"] + timedelta(hours=random.randint(2, 36))
        else:
            reporter_id, target_id = random.sample(normal_user_ids, 2)
            rental_id, created_at = None, base_time + timedelta(days=random.randint(1, history_days - 5), hours=random.randint(9, 20))

        if created_at > now_time - timedelta(hours=2): created_at = now_time - timedelta(hours=random.randint(3, 24))
        resolved_dt = min(created_at + timedelta(days=random.randint(1, 3)), now_time - timedelta(minutes=10)) if rep_status != "Pending" else None
        if resolved_dt and resolved_dt <= created_at: resolved_dt = created_at + timedelta(hours=1)

        report_data.append({
            "Report_id": i, "Reporter_id": reporter_id, "Target_id": target_id, "Rental_id": rental_id,
            "Report_Type": random.choice(['Abandoned', 'Vandalism', 'Password_Leak', 'Other']),
            "Evidence_Photo": f"ev_{i}.jpg", "Status": rep_status, "Created_At": created_at, "Resolved_At": resolved_dt
        })
        
    # 6.5 Search Logs
    search_logs_data = []
    log_id_counter = 1
    
    for r in rental_data:
        search_time = r["Start_At"] - timedelta(minutes=random.randint(1, 5))
        s_lat, s_lng = get_coord_within_radius(r["Return_Lat"] or slot_meta[r["Slot_id"]]["init_lat"], r["Return_Lng"] or slot_meta[r["Slot_id"]]["init_lng"], 200)
        search_logs_data.append({
            "_id": f"log_{log_id_counter}",
            "user_id": r["Borrower_id"],
            "timestamp": fmt_ts(search_time),
            "search_location": { "type": "Point", "coordinates": [s_lng, s_lat] },
            "radius_m": random.choice([200, 300, 500]),
            "results_found": random.randint(1, 5),
            "converted_to_rental_id": r["Rental_id"]
        })
        log_id_counter += 1

    for _ in range(8000):
        s_day = base_time + timedelta(days=random.randint(0, history_days))
        s_time = s_day + timedelta(hours=random.randint(7, 21), minutes=random.randint(0, 59))
        if s_time > now_time: continue
        lm_id = pick_landmark()
        s_lat, s_lng = get_coord_within_radius(landmark_by_id[lm_id]["Center_Lat"], landmark_by_id[lm_id]["Center_Lng"], 100)
        search_logs_data.append({
            "_id": f"log_{log_id_counter}",
            "user_id": random.choice(normal_user_ids),
            "timestamp": fmt_ts(s_time),
            "search_location": { "type": "Point", "coordinates": [s_lng, s_lat] },
            "radius_m": random.choice([200, 300]),
            "results_found": random.choices([0, 1, 2], weights=[60, 30, 10])[0],
            "converted_to_rental_id": None
        })
        log_id_counter += 1

    # ==========================================
    # 匯出資料為 NoSQL (MongoDB JSONL) 並打包
    # ==========================================
    print("轉換為 NoSQL 嵌套文件格式...")
    
    nosql_users = [{
        "_id": u["User_id"], "name": u["User_Name"], "password_hash": u["Password_Hash"], "role": u["Role"], "status": u["Status"],
        "department": { "id": u["Dept_id"], "name": NTU_DEPTS.get(u["Dept_id"]) }
    } for u in user_data]

    feat_dict = {}
    for f in bike_feat_data: feat_dict.setdefault(f["Bike_id"], []).append(f["Feature"])
    
    nosql_bikes = [{
        "_id": b["Bike_id"], "owner": user_basics.get(b["Owner_id"]), "status": b["Status"], 
        "lock_password_updated_at": b["Lock_Password_Updated_At"], "features": feat_dict.get(b["Bike_id"], [])
    } for b in bike_data]

    sched_dict = {}
    for c in clearance_data: sched_dict.setdefault(c["Landmark_id"], []).append({
        "schedule_id": c["Schedule_id"], "date": c["Scheduled_Date"], "start_time": c["Start_Time"], "end_time": c["End_Time"], "status": c["Status"]
    })

    nosql_landmarks = [{
        "_id": lm["Landmark_id"], "name": lm["Landmark_Name"], "status": lm["Status"],
        "location": { "type": "Point", "coordinates": [lm["Center_Lng"], lm["Center_Lat"]] },
        "clearance_schedules": sched_dict.get(lm["Landmark_id"], [])
    } for lm in landmark_data]

    rating_dict = {}
    for r in rating_data: rating_dict.setdefault(r["Rental_id"], []).append({
        "role": r["Rater_Role"], "score": r["Score"], "comment": r["Comment"], "rated_at": fmt_ts(r["Rated_At"])
    })

    rental_dict = {}
    for r in rental_data:
        doc = {
            "rental_id": r["Rental_id"], "borrower": user_basics.get(r["Borrower_id"]), 
            "start_at": fmt_ts(r["Start_At"]), "status": r["Status"], "ratings": rating_dict.get(r["Rental_id"], [])
        }
        if r["Actual_Return_At"]: doc["actual_return_at"] = fmt_ts(r["Actual_Return_At"])
        if r["Return_Lng"] and r["Return_Lat"]: doc["return_location"] = { "type": "Point", "coordinates": [r["Return_Lng"], r["Return_Lat"]] }
        if r["Return_Photo"]: doc["return_photo"] = r["Return_Photo"]
        rental_dict.setdefault(r["Slot_id"], []).append(doc)

    nosql_slots = [{
        "_id": s["Slot_id"], "bike_id": s["Bike_id"], "landmark_id": s["Landmark_id"],
        "open_at": fmt_ts(s["Open_At"]), "return_deadline": fmt_ts(s["Return_Deadline"]),
        "init_location": { "type": "Point", "coordinates": [s["Init_Lng"], s["Init_Lat"]] },
        "init_photo": s["Init_Photo"], "allowed_radius_m": s["Allowed_Radius"], "status": s["Status"],
        "rentals": rental_dict.get(s["Slot_id"], [])
    } for s in slot_data]

    nosql_reports = [{
        "_id": r["Report_id"], "reporter": user_basics.get(r["Reporter_id"]), "target": user_basics.get(r["Target_id"]),
        "rental_id": r["Rental_id"], "type": r["Report_Type"], "evidence_photo": r["Evidence_Photo"], "status": r["Status"],
        "created_at": fmt_ts(r["Created_At"]), "resolved_at": fmt_ts(r["Resolved_At"]) if r["Resolved_At"] else None
    } for r in report_data]

    hist_dict = {}
    for h in ybike_snapshots: hist_dict.setdefault(str(h["sno"]), []).append({
        "update_time": fmt_ts(datetime.strptime(h["t"], '%Y-%m-%d %H:%M:%S')), "available_rent": h["rent"], "available_return": h["ret"]
    })

    nosql_ybikes = [{
        "_id": st["StationID"], "name": st["StationNameZh_tw"], "capacity": int(st["BikesCapacity"]),
        "location": { "type": "Point", "coordinates": [st["PositionLon"], st["PositionLat"]] },
        "history": hist_dict.get(st["StationID"], [])
    } for _, st in df_stations.iterrows()]

    zip_filename = "ntu_p2p_bike_nosql_data.zip"
    with zipfile.ZipFile(zip_filename, 'w', zipfile.ZIP_DEFLATED) as zf:
        for coll_name, docs in {
            "users": nosql_users, "bikes": nosql_bikes, "landmarks": nosql_landmarks, 
            "slots": nosql_slots, "reports": nosql_reports, "ybikes": nosql_ybikes,
            "search_logs": search_logs_data
        }.items():
            jsonl_filename = f"{coll_name}.jsonl"
            with open(jsonl_filename, 'w', encoding='utf-8') as f:
                for doc in docs: f.write(json.dumps(doc, ensure_ascii=False) + "\n")
            zf.write(jsonl_filename)
            os.remove(jsonl_filename)
    print(f"✅ 已生成 NoSQL 壓縮檔: {zip_filename} (包含 7 個 JSONL 集合)")

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--now', help='指定「現在」（台北時間）："YYYY-MM-DD HH:MM"')
    args = parser.parse_args()
    generate_massive_data(datetime.strptime(args.now, '%Y-%m-%d %H:%M') if args.now else None)