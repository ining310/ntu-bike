import random
import math
from datetime import datetime, timedelta
import csv
import os
import zipfile
import json
import string
import pandas as pd

def generate_massive_data():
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

    landmark_by_id = {lm["Landmark_id"]: lm for lm in landmark_data}
    landmark_ids = list(landmark_by_id.keys())

    # 資料規模設定
    NUM_USERS = 1000
    NUM_BIKES = 500
    NUM_LANDMARKS = len(landmark_data)
    NUM_SLOTS = 5000
    NUM_RENTALS = 10000
    NUM_HISTORY = 2000

    # 台大校本部經緯度範圍（對齊前端 src/lib/config.ts CAMPUS_BOUNDS）
    LAT_MIN, LAT_MAX = 25.0105, 25.0245
    LNG_MIN, LNG_MAX = 121.5325, 121.5475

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

    print("開始生成 15,000+ 筆測試資料...")
    base_time = datetime(2026, 11, 1)

    # 1. DEPARTMENT
    dept_cols = ["Dept_id", "Dept_Name"]
    dept_data = [{"Dept_id": k, "Dept_Name": v} for k, v in NTU_DEPTS.items()]
    dept_ids = list(NTU_DEPTS.keys())

    # 2. USER
    user_cols = ["User_id", "User_Name", "Password_Hash", "Role", "Dept_id", "Status"]
    user_data = [
        {"User_id": "B11611044", "User_Name": "黃亮諭", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "6110", "Status": "Active"},
        {"User_id": "B10A01244", "User_Name": "高婧窈", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "A012", "Status": "Active"},
        {"User_id": "B11303006", "User_Name": "黃昱祺", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "3030", "Status": "Active"},
        {"User_id": "B11901131", "User_Name": "蔡伊甯", "Password_Hash": gen_hash(), "Role": "Admin", "Dept_id": "9010", "Status": "Active"}
    ]
    user_ids = {u["User_id"] for u in user_data}
    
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
                "User_Name": f"User_{count}", 
                "Password_Hash": gen_hash(), 
                "Role": "User", 
                "Dept_id": chosen_dept, 
                "Status": user_status 
            })

    user_ids_list = list(user_ids)

    # 3. BIKE & BIKE_FEATURE
    bike_cols = ["Bike_id", "Owner_id", "Lock_Password_Hash", "Lock_Password_Updated_At", "Status"]
    bike_feat_cols = ["Bike_id", "Feature"]
    bike_data = []
    bike_feat_data = []
    for i in range(1, NUM_BIKES + 1):
        # 單車狀態隨機：85% Available, 10% Maintenance, 5% Removed
        bike_status = random.choices(['Available', 'Maintenance', 'Removed'], weights=[85, 10, 5])[0]
        bike_data.append({ 
            "Bike_id": i, 
            "Owner_id": random.choice(user_ids_list), 
            "Lock_Password_Hash": gen_hash(), 
            "Lock_Password_Updated_At": (base_time - timedelta(days=random.randint(1, 100))).strftime('%Y-%m-%d %H:%M:%S'), 
            "Status": bike_status 
        })
        for feat in random.sample(['黑色', '有菜籃', '無變速', '紅色貼紙', '手機架', '坐墊破損'], random.randint(1, 3)):
            bike_feat_data.append({ "Bike_id": i, "Feature": feat })

    # 4. LANDMARK (由 ntu_landmarks.json 匯入真實台大校本部地標)
    landmark_cols = ["Landmark_id", "Landmark_Name", "Center_Lat", "Center_Lng", "Status"]

    # 5. CLEARANCE_SCHEDULE
    clearance_cols = ["Schedule_id", "Landmark_id", "Scheduled_Date", "Start_Time", "End_Time", "Status"]
    clearance_data = []
    for i in range(1, 6):
        cs_status = random.choices(['Planned', 'Completed', 'Cancelled'], weights=[50, 40, 10])[0]
        clearance_data.append({ "Schedule_id": i, "Landmark_id": random.choice(landmark_ids), "Scheduled_Date": "2026-12-10", "Start_Time": "08:00:00", "End_Time": "12:00:00", "Status": cs_status })

    # 6. AVAILABLE_SLOT
    slot_cols = ["Slot_id", "Bike_id", "Landmark_id", "Open_At", "Return_Deadline", "Init_Lat", "Init_Lng", "Init_Photo", "Allowed_Radius", "Status"]
    slot_data = []
    
    # 追蹤每個單車的「進行中」時段 (Open, Unreturned)，避免違反 UNIQUE(Bike_id) 約束
    active_bikes_for_slots = set()
    
    for i in range(1, NUM_SLOTS + 1):
        bike = random.randint(1, NUM_BIKES)
        lm = random.choice(landmark_ids)
        lm_info = landmark_by_id[lm]
        open_at = base_time + timedelta(days=random.randint(0, 30), hours=random.randint(7, 18))
        deadline = open_at + timedelta(hours=random.randint(2, 4))
        allowed_radius = random.randrange(10, 501, 10)
        lat, lng = get_coord_within_radius(lm_info["Center_Lat"], lm_info["Center_Lng"], max_radius_m=50)
        
        # 開放時段狀態隨機：20% Open, 60% Closed, 10% Cancelled, 10% Unreturned
        slot_status = random.choices(["Open", "Closed", "Cancelled", "Unreturned"], weights=[20, 60, 10, 10])[0]
        
        # 檢查約束：同一台車在任一時刻最多只能有一個進行中的開放時段
        if slot_status in ["Open", "Unreturned"]:
            if bike in active_bikes_for_slots:
                # 已經有進行中的時段了，強制轉為 Closed 或 Cancelled
                slot_status = random.choice(["Closed", "Cancelled"])
            else:
                active_bikes_for_slots.add(bike)
                
        slot_data.append({ "Slot_id": i, "Bike_id": bike, "Landmark_id": lm, "Open_At": open_at.strftime('%Y-%m-%d %H:%M:%S'), "Return_Deadline": deadline.strftime('%Y-%m-%d %H:%M:%S'), "Init_Lat": lat, "Init_Lng": lng, "Init_Photo": f"init_{i}.jpg", "Allowed_Radius": allowed_radius, "Status": slot_status })

    # 7. RENTAL & RATING
    rental_cols = ["Rental_id", "Borrower_id", "Slot_id", "Start_At", "Actual_Return_At", "Return_Lat", "Return_Lng", "Return_Photo", "Status"]
    rating_cols = ["Rental_id", "Rater_Role", "Score", "Comment", "Rated_At"]
    rental_data = []
    rating_data = []
    slot_by_id = {s["Slot_id"]: s for s in slot_data}
    
    # 追蹤每個開放時段的「進行中」租借 (Ongoing, Overdue)，避免違反 UNIQUE(Slot_id) 約束
    active_slots_for_rentals = set()
    
    for i in range(1, NUM_RENTALS + 1):
        slot = random.randint(1, NUM_SLOTS)
        slot_info = slot_by_id[slot]
        borrower = random.choice(user_ids_list)
        start_at = base_time + timedelta(days=random.randint(0, 30), hours=random.randint(7, 20))
        
        # 租借狀態隨機：15% Ongoing, 75% Returned, 10% Overdue
        rental_status = random.choices(["Ongoing", "Returned", "Overdue"], weights=[15, 75, 10])[0]
        
        # 檢查約束：同一個開放時段在任一時刻最多只能有一位使用中的借車者
        if rental_status in ["Ongoing", "Overdue"]:
            if slot in active_slots_for_rentals:
                # 已經有人正在借這時段了，強制轉為 Returned
                rental_status = "Returned"
            else:
                active_slots_for_rentals.add(slot)
                
        if rental_status == "Returned":
            ret_at = (start_at + timedelta(minutes=random.randint(15, 120))).strftime('%Y-%m-%d %H:%M:%S')
            lat, lng = get_coord_within_radius(slot_info["Init_Lat"], slot_info["Init_Lng"], slot_info["Allowed_Radius"])
            photo = f"ret_{i}.jpg"
        else:
            # 尚未歸還或逾期未還，這些欄位應為 NULL
            ret_at = None
            lat = None
            lng = None
            photo = None
            
        rental_data.append({ "Rental_id": i, "Borrower_id": borrower, "Slot_id": slot, "Start_At": start_at.strftime('%Y-%m-%d %H:%M:%S'), "Actual_Return_At": ret_at, "Return_Lat": lat, "Return_Lng": lng, "Return_Photo": photo, "Status": rental_status })
        
        # 評價資料 (僅針對已歸還的租借產生評價，較為合理)
        if rental_status == "Returned":
            rated_at = datetime.strptime(ret_at, '%Y-%m-%d %H:%M:%S') + timedelta(minutes=5)
            rating_data.append({ "Rental_id": i, "Rater_Role": "Borrower", "Score": random.randint(2,5), "Comment": random.choice(["Great!", "Good", "Normal", "Nice bike"]), "Rated_At": rated_at.strftime('%Y-%m-%d %H:%M:%S') })
            if random.random() > 0.3:
                rated_at_owner = rated_at + timedelta(hours=1)
                rating_data.append({ "Rental_id": i, "Rater_Role": "Owner", "Score": random.randint(3,5), "Comment": random.choice(["Thanks!", "Good borrower", "Returned on time"]), "Rated_At": rated_at_owner.strftime('%Y-%m-%d %H:%M:%S') })

    # 8. REPORT
    report_cols = ["Report_id", "Reporter_id", "Target_id", "Rental_id", "Report_Type", "Evidence_Photo", "Status", "Created_At", "Resolved_At"]
    report_data = []
    for i in range(1, 51):
        created_at = base_time + timedelta(days=random.randint(0,30))
        rep_status = random.choices(["Pending", "Upheld", "Rejected"], weights=[40, 30, 30])[0]
        
        if rep_status != "Pending":
            resolved_at = (created_at + timedelta(days=random.randint(1, 5))).strftime('%Y-%m-%d %H:%M:%S')
        else:
            resolved_at = None
            
        report_data.append({ 
            "Report_id": i, 
            "Reporter_id": random.choice(user_ids_list), 
            "Target_id": random.choice(user_ids_list), 
            "Rental_id": random.randint(1, NUM_RENTALS), 
            "Report_Type": random.choice(['Abandoned', 'Vandalism', 'Password_Leak', 'Other']), 
            "Evidence_Photo": f"ev_{i}.jpg", 
            "Status": rep_status, 
            "Created_At": created_at.strftime('%Y-%m-%d %H:%M:%S'), 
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

    # 處理 YBIKE_HISTORY 資料
    history_data = []
    for i in range(NUM_HISTORY):
        up_time = base_time + timedelta(minutes=i*10)
        
        # 隨機挑選一個真實存在的 Sno
        sno = random.choice(valid_station_snos)
        
        # 找到該站點的 Capacity，用來限制產生的剩餘車輛數
        capacity = df_stations.loc[df_stations['StationID'] == sno, 'BikesCapacity'].values[0]
        
        avail_rent = random.randint(0, capacity)
        avail_return = capacity - avail_rent
        
        history_data.append({ 
            "Sno": sno, 
            "Update_Time": up_time.strftime('%Y-%m-%d %H:%M:%S'), 
            "Available_Rent_Bikes": avail_rent, 
            "Available_Return_Bikes": avail_return 
        })

    # ==========================================
    # 匯出資料為 CSV 並打包成 ZIP
    # ==========================================
    datasets = {
        "DEPARTMENT": (dept_cols, dept_data), "USER": (user_cols, user_data), "BIKE": (bike_cols, bike_data),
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
        f.write("-- 建立表結構 (請搭配先前的 DDL CREATE TABLE 語法使用).\n\n")
        def write_sql_batch(table_name, columns, data_list, batch_size=1000):
            if not data_list: return
            for i in range(0, len(data_list), batch_size):
                batch = data_list[i:i+batch_size]
                f.write(f"INSERT INTO {'"USER"' if table_name == 'USER' else table_name} ({', '.join(columns)}) VALUES \n")
                values_str = [f"({', '.join(format_sql_val(row[col]) for col in columns)})" for row in batch]
                f.write(",\n".join(values_str) + ";\n")

        for table_name, (cols, rows) in datasets.items():
            write_sql_batch(table_name, cols, rows)
            
    print(f"✅ 已生成 SQL 檔案: {sql_filename}")

if __name__ == '__main__':
    generate_massive_data()
