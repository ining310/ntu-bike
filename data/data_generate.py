"""產生 P2P 單車互助平台的測試資料集（12 張表）。

執行：python3 data/data_generate.py（任何目錄皆可，需 pandas；Python 3.8 以上）
輸出：data/generated/*.csv（供 backend/dev/load-dataset.mjs 載入）、
      data/ntu_p2p_bike_csv_data.zip、data/ntu_p2p_bike_massive.sql

資料一致性（與後端 schema 的約束對齊）：
- 每台車任一時刻最多一個進行中時段；本腳本只產生已結束的歷史（Closed、Cancelled），
  「現在進行中」的時段與租借由載入器依載入當下時間建立。
- 租借只發生在所屬時段的開放區間內，同一時段的租借依序接力、不重疊；
  同一借車者的租借彼此不重疊，且不借自己的單車。
- 地標取自 data/ntu_landmarks.json 的 Active 項目；淨空排程優先涵蓋計畫書提及的明達館、機械工程館、植物標本館。
- 歸還座標落在時段的容許半徑內；評價只出現在已歸還的租借。
- 檢舉的雙方是對應租借的車主與借車者。
- YBIKE_HISTORY 取自真實的 TDX 每分鐘快照（data/ybike_history_ntu_2026-10-20.jsonl.gz）。
"""
import csv
import gzip
import json
import math
import os
import random
import zipfile
from datetime import datetime, timedelta


HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, 'generated')

SURNAMES = list('陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余盧')
GIVEN = ['宇軒', '怡君', '柏翰', '雅婷', '承恩', '佳穎', '冠廷', '品妤', '子豪', '詩涵', '彥廷', '欣怡', '偉哲', '思妤',
         '家豪', '宜庭', '哲宇', '郁婷', '士傑', '孟潔', '俊宏', '怡臻', '昱廷', '佩珊', '志偉', '雨萱', '柏宇', '芷瑄',
         '建宏', '靜怡', '冠宇', '婉婷', '宗翰', '心怡', '睿哲', '采潔', '明哲', '書瑜', '浩然', '安妮']
DEMO_OWNERS = ['B12901001', 'B12902002', 'B11901003', 'B12102008', 'B11902009']  # 各有 2 台可用的車
FEATURES = ['黑色', '有菜籃', '無變速', '紅色貼紙', '手機架', '坐墊破損']
COMMENTS_BORROWER = ['車況良好，謝謝', '鎖密碼正確，順利取車', '位置與照片相符', '還車流程順暢', '推薦', '剎車有點鬆']
COMMENTS_OWNER = ['準時歸還，謝謝', '停放整齊', '使用愛惜', '溝通順暢', '歸還位置正確']

# 校園範圍（對齊前端 src/lib/config.ts CAMPUS_BOUNDS）
LAT_MIN, LAT_MAX = 25.0105, 25.0245
LNG_MIN, LNG_MAX = 121.5325, 121.5475


def haversine_m(lat1, lng1, lat2, lng2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def point_within(rng, center_lat, center_lng, max_radius_m):
    safe = max(0.0, max_radius_m - 0.5)
    for _ in range(50):
        dist = math.sqrt(rng.random()) * safe
        angle = rng.uniform(0, 2 * math.pi)
        lat = round(center_lat + dist * math.cos(angle) / 110770.0, 6)
        lng = round(center_lng + dist * math.sin(angle) / (111320.0 * math.cos(math.radians(center_lat))), 6)
        if LAT_MIN <= lat <= LAT_MAX and LNG_MIN <= lng <= LNG_MAX and haversine_m(center_lat, center_lng, lat, lng) <= max_radius_m:
            return lat, lng
    return round(center_lat, 6), round(center_lng, 6)


def fmt(dt):
    return dt.strftime('%Y-%m-%d %H:%M:%S')


def student_id(rng, dept_id):
    year = str(rng.randint(11, 15))
    suffix = dept_id[3] if len(dept_id) >= 4 else '0'
    seq = f"{rng.randint(1, 400):03d}" if suffix == '0' else f"{suffix}{rng.randint(1, 99):02d}"
    return 'B' + year + dept_id[:3] + seq


def read_json(name):
    with open(os.path.join(HERE, name), 'r', encoding='utf-8') as f:
        return json.load(f)


def generate():
    rng = random.Random(42)
    depts = read_json('ntu_departments_only_bachelor.json')
    landmarks = read_json('ntu_landmarks.json')
    with open(os.path.join(HERE, 'stations_ntu_2026-10-26.csv'), 'r', encoding='utf-8-sig', newline='') as f:
        stations = [r for r in csv.DictReader(f)
                    if all(r.get(k) for k in ('StationID', 'StationNameZh_tw', 'BikesCapacity', 'PositionLat', 'PositionLon'))]
    lm_by_id = {lm['Landmark_id']: lm for lm in landmarks}
    lm_ids = [lm['Landmark_id'] for lm in landmarks if lm.get('Status') == 'Active']
    clearance_names = {'明達館', '機械工程館', '植物標本館'}  # 計畫書提及的淨空地點
    clearance_first = [lm['Landmark_id'] for lm in landmarks if lm['Landmark_Name'] in clearance_names and lm.get('Status') == 'Active']

    NUM_USERS, NUM_BIKES, NUM_SLOTS, NUM_RENTALS, NUM_REPORTS = 1000, 500, 5000, 10000, 50
    history_start = datetime(2026, 11, 1)
    history_days = 33  # 11/01 – 12/03；12/04 起的資料由載入器依當下時間建立

    # 1. DEPARTMENT
    dept_data = [{'Dept_id': k, 'Dept_Name': v} for k, v in depts.items()]
    dept_ids = list(depts)

    # 2. USER：組員 Admin、展示帳號、一般使用者
    pw = 'demo-password'  # 載入器會以 scrypt 雜湊後寫入，此欄僅為佔位
    users = [
        ('B11611044', '黃亮諭', 'Admin', '6110'), ('B10A01244', '高婧窈', 'Admin', 'A012'),
        ('B11303006', '黃昱祺', 'Admin', '3030'), ('B11901131', '蔡伊甯', 'Admin', '9010'),
        ('admin01', '業務經營者', 'Admin', '9020'),
        ('B12901001', '王小明', 'User', '9020'), ('B12902002', '林雅婷', 'User', '5020'),
        ('B11901003', '陳柏宇', 'User', '9010'), ('B11501007', '吳冠廷', 'User', '5010'),
        ('B12102008', '劉宇軒', 'User', '1020'), ('B11902009', '蔡佩珊', 'User', '9020'),
    ]
    user_data = [{'User_id': u, 'User_Name': n, 'Password_Hash': pw, 'Role': r, 'Dept_id': d, 'Status': 'Active'} for u, n, r, d in users]
    taken = {u[0] for u in users}
    demo_ids = {u[0] for u in users}
    while len(user_data) < len(users) + NUM_USERS:
        dept = rng.choice(dept_ids)
        uid = student_id(rng, dept)
        if uid in taken:
            continue
        taken.add(uid)
        user_data.append({'User_id': uid, 'User_Name': rng.choice(SURNAMES) + rng.choice(GIVEN), 'Password_Hash': pw, 'Role': 'User',
                          'Dept_id': dept, 'Status': rng.choices(['Active', 'Deleted'], weights=[96, 4])[0]})
    active_users = [u['User_id'] for u in user_data if u['Role'] == 'User' and u['Status'] == 'Active']
    owners_pool = [u for u in active_users if u not in ('B11501007',)]

    # 3. BIKE & BIKE_FEATURE
    bike_data, feat_data = [], []
    for i in range(1, NUM_BIKES + 1):
        owner = DEMO_OWNERS[(i - 1) // 2] if i <= 2 * len(DEMO_OWNERS) else rng.choice(owners_pool)
        bike_data.append({
            'Bike_id': i, 'Owner_id': owner, 'Lock_Password_Hash': f"{rng.randint(1000, 999999)}",  # 載入器視為明文大鎖密碼，轉為雜湊與加密後寫入
            'Lock_Password_Updated_At': fmt(history_start - timedelta(days=rng.randint(1, 100))),
            'Status': 'Available' if i <= 2 * len(DEMO_OWNERS) else rng.choices(['Available', 'Maintenance', 'Removed'], weights=[85, 10, 5])[0],
        })
        for feat in rng.sample(FEATURES, rng.randint(1, 3)):
            feat_data.append({'Bike_id': i, 'Feature': feat})
    owner_of = {b['Bike_id']: b['Owner_id'] for b in bike_data}

    # 4. LANDMARK（真實台大校本部地標）
    landmark_data = landmarks

    # 5. CLEARANCE_SCHEDULE：以載入當下為基準，位置為地標之一；日期由載入器平移，這裡先放相對日期
    clearance_data = []
    plan = [('Planned', 1), ('Planned', 2), ('Planned', 6), ('Completed', -3), ('Cancelled', 4)]
    for i, (status, offset) in enumerate(plan, 1):
        landmark_id = clearance_first[i - 1] if i <= len(clearance_first) else rng.choice(lm_ids)
        clearance_data.append({'Schedule_id': i, 'Landmark_id': landmark_id, 'Scheduled_Date': offset,
                               'Start_Time': '08:00:00', 'End_Time': '12:00:00', 'Status': status})

    # 6. AVAILABLE_SLOT（歷史，已結束）：同一台車同一天的時段不重疊
    slot_data = []
    busy = {}  # (bike, date) -> [(start, end)]
    sid = 0
    attempts = 0
    while sid < NUM_SLOTS and attempts < NUM_SLOTS * 20:
        attempts += 1
        bike = rng.randint(1, NUM_BIKES)
        day = history_start + timedelta(days=rng.randrange(history_days))
        start_h = rng.randint(7, 17)
        open_at = day + timedelta(hours=start_h, minutes=rng.choice([0, 15, 30, 45]))
        deadline = min(open_at + timedelta(hours=rng.randint(2, 4)), day + timedelta(hours=22))
        if deadline - open_at < timedelta(hours=1):
            continue
        if any(open_at < e and s < deadline for s, e in busy.get((bike, day), [])):
            continue
        busy.setdefault((bike, day), []).append((open_at, deadline))
        sid += 1
        lm = rng.choice(lm_ids)
        lat, lng = point_within(rng, lm_by_id[lm]['Center_Lat'], lm_by_id[lm]['Center_Lng'], 50)
        slot_data.append({'Slot_id': sid, 'Bike_id': bike, 'Landmark_id': lm, 'Open_At': fmt(open_at), 'Return_Deadline': fmt(deadline),
                          'Init_Lat': lat, 'Init_Lng': lng, 'Init_Photo': f'init_{sid}.jpg', 'Allowed_Radius': rng.randrange(10, 501, 10),
                          'Status': 'Closed', '_open': open_at, '_deadline': deadline})

    # 7. RENTAL & RATING：依序接力填入已結束時段；取消的時段沒有租借
    rentals, ratings = [], []
    borrower_busy = {}  # user -> [(start, end)]
    cancelled = set(rng.sample(range(len(slot_data)), int(len(slot_data) * 0.12)))
    for idx in cancelled:
        slot_data[idx]['Status'] = 'Cancelled'
    order = [i for i in range(len(slot_data)) if i not in cancelled]
    rng.shuffle(order)
    rid = 0
    cursors = {}
    for _pass in range(6):
        before = rid
        for idx in order:
            if rid >= NUM_RENTALS:
                break
            s = slot_data[idx]
            cursor = cursors.get(idx) or s['_open'] + timedelta(minutes=rng.randint(2, 20))
            for _ in range(rng.randint(1, 3)):
                if rid >= NUM_RENTALS:
                    break
                duration = timedelta(minutes=rng.randint(10, 60))
                if cursor + duration > s['_deadline']:
                    break
                borrower = None
                for _ in range(30):
                    cand = rng.choice(active_users)
                    if cand == owner_of[s['Bike_id']] or (cand == 'B11501007' and rng.random() < 0.3):
                        continue
                    if any(cursor < e and st < cursor + duration for st, e in borrower_busy.get(cand, [])):
                        continue
                    borrower = cand
                    break
                if borrower is None:
                    break
                borrower_busy.setdefault(borrower, []).append((cursor, cursor + duration))
                rid += 1
                ret_at = cursor + duration
                lat, lng = point_within(rng, s['Init_Lat'], s['Init_Lng'], s['Allowed_Radius'])
                rentals.append({'Rental_id': rid, 'Borrower_id': borrower, 'Slot_id': s['Slot_id'], 'Start_At': fmt(cursor),
                                'Actual_Return_At': fmt(ret_at), 'Return_Lat': lat, 'Return_Lng': lng, 'Return_Photo': f'ret_{rid}.jpg',
                                'Status': 'Returned'})
                # 借車者評車主（多數給好評）、車主評借車者（B11501007 偏低，作為信用不足的展示）
                if rng.random() < 0.92:
                    ratings.append({'Rental_id': rid, 'Rater_Role': 'Borrower', 'Score': rng.choices([2, 3, 4, 5], weights=[3, 8, 35, 54])[0],
                                    'Comment': rng.choice(COMMENTS_BORROWER), 'Rated_At': fmt(ret_at + timedelta(minutes=rng.randint(3, 60)))})
                if rng.random() < 0.75:
                    low = borrower == 'B11501007'
                    score = rng.choice([2, 3]) if low else rng.choices([3, 4, 5], weights=[8, 40, 52])[0]
                    ratings.append({'Rental_id': rid, 'Rater_Role': 'Owner', 'Score': score,
                                    'Comment': '多次逾時，請留意' if low else rng.choice(COMMENTS_OWNER),
                                    'Rated_At': fmt(ret_at + timedelta(minutes=rng.randint(30, 240)))})
                cursor = ret_at + timedelta(minutes=rng.randint(3, 25))
            cursors[idx] = cursor
        if rid >= NUM_RENTALS or rid == before:
            break
    # 沒有任何租借的已結束時段維持 Closed（開放過但無人借用）
    slot_cols = ['Slot_id', 'Bike_id', 'Landmark_id', 'Open_At', 'Return_Deadline', 'Init_Lat', 'Init_Lng', 'Init_Photo', 'Allowed_Radius', 'Status']

    # 8. REPORT：針對真實租借的雙方（車主或借車者檢舉對方），另有少數與租借無關
    slot_by_id = {s['Slot_id']: s for s in slot_data}
    report_data = []
    for i in range(1, NUM_REPORTS + 1):
        created = history_start + timedelta(days=rng.randrange(history_days), hours=rng.randint(8, 21))
        status = rng.choices(['Pending', 'Upheld', 'Rejected'], weights=[40, 30, 30])[0]
        if rng.random() < 0.85:
            r = rng.choice(rentals)
            owner = owner_of[slot_by_id[r['Slot_id']]['Bike_id']]
            reporter, target = (r['Borrower_id'], owner) if rng.random() < 0.5 else (owner, r['Borrower_id'])
            rental_id = r['Rental_id']
            created = max(created, datetime.strptime(r['Actual_Return_At'], '%Y-%m-%d %H:%M:%S') + timedelta(hours=1))
        else:
            reporter, target = rng.sample(active_users, 2)
            rental_id = None
        report_data.append({
            'Report_id': i, 'Reporter_id': reporter, 'Target_id': target, 'Rental_id': rental_id,
            'Report_Type': rng.choice(['Abandoned', 'Vandalism', 'Password_Leak', 'Other']), 'Evidence_Photo': f'ev_{i}.jpg',
            'Status': status, 'Created_At': fmt(created),
            'Resolved_At': None if status == 'Pending' else fmt(created + timedelta(days=rng.randint(1, 5))),
        })

    # 9. YBIKE_STATION & YBIKE_HISTORY（真實資料）
    station_data = [{'Sno': str(r['StationID']), 'Sna': r['StationNameZh_tw'], 'Capacity': int(float(r['BikesCapacity'])),
                     'Latitude': float(r['PositionLat']), 'Longitude': float(r['PositionLon'])} for r in stations]
    history_data = []
    hist_path = os.path.join(HERE, 'ybike_history_ntu_2026-10-20.jsonl.gz')
    if os.path.exists(hist_path):
        with gzip.open(hist_path, 'rt', encoding='utf-8') as f:
            for line in f:
                h = json.loads(line)
                history_data.append({'Sno': h['sno'], 'Update_Time': h['t'], 'Available_Rent_Bikes': h['rent'], 'Available_Return_Bikes': h['ret']})
    else:
        print('提醒：找不到 ybike_history_ntu_2026-10-20.jsonl.gz，YBIKE_HISTORY 為空')

    datasets = {
        'DEPARTMENT': (['Dept_id', 'Dept_Name'], dept_data),
        'USER': (['User_id', 'User_Name', 'Password_Hash', 'Role', 'Dept_id', 'Status'], user_data),
        'BIKE': (['Bike_id', 'Owner_id', 'Lock_Password_Hash', 'Lock_Password_Updated_At', 'Status'], bike_data),
        'BIKE_FEATURE': (['Bike_id', 'Feature'], feat_data),
        'LANDMARK': (['Landmark_id', 'Landmark_Name', 'Center_Lat', 'Center_Lng', 'Status'], landmark_data),
        'CLEARANCE_SCHEDULE': (['Schedule_id', 'Landmark_id', 'Scheduled_Date', 'Start_Time', 'End_Time', 'Status'], clearance_data),
        'AVAILABLE_SLOT': (slot_cols, slot_data),
        'RENTAL': (['Rental_id', 'Borrower_id', 'Slot_id', 'Start_At', 'Actual_Return_At', 'Return_Lat', 'Return_Lng', 'Return_Photo', 'Status'], rentals),
        'RATING': (['Rental_id', 'Rater_Role', 'Score', 'Comment', 'Rated_At'], ratings),
        'REPORT': (['Report_id', 'Reporter_id', 'Target_id', 'Rental_id', 'Report_Type', 'Evidence_Photo', 'Status', 'Created_At', 'Resolved_At'], report_data),
        'YBIKE_STATION': (['Sno', 'Sna', 'Capacity', 'Latitude', 'Longitude'], station_data),
        'YBIKE_HISTORY': (['Sno', 'Update_Time', 'Available_Rent_Bikes', 'Available_Return_Bikes'], history_data),
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    zip_path = os.path.join(HERE, 'ntu_p2p_bike_csv_data.zip')
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for name, (cols, rows) in datasets.items():
            path = os.path.join(OUT_DIR, f'{name}.csv')
            with open(path, 'w', newline='', encoding='utf-8-sig') as f:
                w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore')
                w.writeheader()
                w.writerows(rows)
            zf.write(path, f'{name}.csv')
            print(f'{name:20s}{len(rows):>9,d}')

    def sql_val(v):
        if v is None:
            return 'NULL'
        if isinstance(v, (int, float)):
            return str(v)
        return "'" + str(v).replace("'", "''") + "'"

    with open(os.path.join(HERE, 'ntu_p2p_bike_massive.sql'), 'w', encoding='utf-8') as f:
        f.write('-- 示意用 INSERT；實際載入請用 backend/dev/load-dataset.mjs（會轉換為後端 schema）。\n\n')
        for name, (cols, rows) in datasets.items():
            table = '"USER"' if name == 'USER' else name
            for i in range(0, len(rows), 1000):
                f.write(f"INSERT INTO {table} ({', '.join(cols)}) VALUES\n")
                f.write(',\n'.join('(' + ', '.join(sql_val(r.get(c)) for c in cols) + ')' for r in rows[i:i + 1000]) + ';\n')
    print(f'已輸出：{OUT_DIR}、{zip_path}')


if __name__ == '__main__':
    generate()
