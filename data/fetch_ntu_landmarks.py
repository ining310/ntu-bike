import json
import os
import re
import ssl
import urllib.parse
import urllib.request

WFS_BASE = (
    "https://map.ntu.edu.tw/geoserver/wfs"
    "?service=WFS&version=1.0.0&request=GetFeature"
    "&outputFormat=application/json&srsName=EPSG:4326&typeName="
)

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

# 台大公館校本部範圍（對齊 src/lib/config.ts CAMPUS_BOUNDS）
LAT_MIN, LAT_MAX = 25.0105, 25.0245
LNG_MIN, LNG_MAX = 121.5325, 121.5475

# 排除農牧設施、後勤機電、倉庫、公廁、警衛室、廢棄與非主要建物
EXCLUDE_RE = re.compile(
    r"(羊舍|豬舍|雞舍|牛棚|溫室|花圃|花卉棚|農機|試驗場|人工氣候|烤葉室|動物房|實驗動物|"
    r"機房|水池|變電站|配電|公廁|廁所|倉庫|警衛室|傳達室|焚化爐|抽水|蓄水|資源回收|"
    r"管理室|作業室|汽車停車|機車停車|立體機車|平房|臨時工廠|附設幼稚園|教職員宿舍|"
    r"中華經濟研究院|中經院|生技中心|實驗室|標本室|展售中心|養殖池|水工試驗所舊館|"
    r"報廢|澤霖館|M47)"
)

# 僅保留 4 個獨立大型車棚（其餘宿舍細分車棚因宿舍本體已收錄而排除）
STANDALONE_SHEDS = {"四號館車棚", "第五車棚", "第七車棚", "第八車棚"}

# Overpass 補充項目：(Landmark_Name, osm_type, osm_id, fallback_lat, fallback_lng)
OVERPASS_SUPPLEMENTS = [
    ("舟山路口", "way", 301520433, 25.014407, 121.534981),
    ("辜振甫先生紀念圖書館", "way", 311536360, 25.020413, 121.542300),
]


def fetch_wfs_points(layer: str, name_key: str) -> list[tuple[str, str, float, float]]:
    url = WFS_BASE + urllib.parse.quote(layer, safe=":")
    req = urllib.request.Request(url, headers={"User-Agent": "NTU-P2P-Bike-LandmarkFetcher/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except ssl.SSLError:
        ctx = ssl._create_unverified_context()
        with urllib.request.urlopen(req, timeout=30, context=ctx) as resp:
            data = json.loads(resp.read().decode("utf-8"))

    out = []
    for ft in data.get("features", []):
        geom = ft.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        x, y = float(geom["coordinates"][0]), float(geom["coordinates"][1])
        if not (LNG_MIN <= x <= LNG_MAX and LAT_MIN <= y <= LAT_MAX):
            continue
        raw = (ft.get("properties", {}).get(name_key) or "").strip()
        if not raw:
            continue
        # 去除總務處建物代碼前綴（例如 "E11*社會科學院" -> "社會科學院"）
        clean = re.sub(r"^[A-Z]{1,2}\d+[A-Z]?\*\s*", "", raw).strip()
        out.append((clean, raw, round(y, 6), round(x, 6)))
    return out


def fetch_overpass_supplements() -> dict[str, tuple[float, float, str]]:
    query = (
        "[out:json][timeout:30];("
        + "".join(f"{t}({oid});" for _, t, oid, _, _ in OVERPASS_SUPPLEMENTS)
        + ");out center;"
    )
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    by_key = {}
    for url in OVERPASS_ENDPOINTS:
        try:
            req = urllib.request.Request(
                url, data=body, headers={"User-Agent": "NTU-P2P-Bike-LandmarkFetcher/2.0"}
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            for el in payload.get("elements", []):
                center = el.get("center") or el
                if "lat" in center and "lon" in center:
                    by_key[(el["type"], el["id"])] = (
                        round(float(center["lat"]), 6),
                        round(float(center["lon"]), 6),
                    )
            break
        except Exception as e:
            print(f"[warn] Overpass {url} 失敗: {e}")

    resolved = {}
    for name, osm_type, osm_id, fb_lat, fb_lng in OVERPASS_SUPPLEMENTS:
        if (osm_type, osm_id) in by_key:
            lat, lng = by_key[(osm_type, osm_id)]
            resolved[name] = (lat, lng, f"Overpass ({osm_type}/{osm_id})")
        else:
            resolved[name] = (fb_lat, fb_lng, f"Overpass fallback ({osm_type}/{osm_id})")
    return resolved


def main():
    print("正在抓取台大總務處 WFS 圖層（ntu_build_name、ntu_school、ntu_mark_name、building_text）...")
    bnames = fetch_wfs_points("ntuga:ntu_build_name", "bldg_ch")
    schools = fetch_wfs_points("ntuga:ntu_school", "name")
    marks = fetch_wfs_points("ntuga:ntu_mark_name", "mark_ch")
    btexts = fetch_wfs_points("ntuga:building_text", "name")

    print("正在查詢 OSM Overpass API 補充 WFS 缺漏地標...")
    overpass_map = fetch_overpass_supplements()

    by_bn = {c: (y, x, raw) for c, raw, y, x in bnames}
    by_sc = {c: (y, x, raw) for c, raw, y, x in schools}
    by_mk = {c: (y, x, raw) for c, raw, y, x in marks}
    by_bt = {c: (y, x, raw) for c, raw, y, x in btexts}

    landmarks = []
    sources = []
    used_names = set()

    # 已於 seed.ts 既有 10 地標下收錄之同棟建築別名，避免重複
    skip_bn_names = {
        "總圖書館",
        "第一學生活動中心",
        "體育館",
        "普通教學館",
        "計算機及資訊網路中心",
        "第二學生活動中心",
    }

    def add(name: str, lat: float, lng: float, source: str):
        if name in used_names:
            return
        used_names.add(name)
        landmarks.append(
            {
                "Landmark_id": len(landmarks) + 1,
                "Landmark_Name": name,
                "Center_Lat": lat,
                "Center_Lng": lng,
                "Status": "Active",
            }
        )
        sources.append(source)

    # 1. 保留 src/api/seed.ts 既有 10 個地標且名稱完全一致
    add("總圖書館", by_bn["總圖書館"][0], by_bn["總圖書館"][1], "WFS (ntu_build_name)")
    add("校門口", by_sc["臺大校門"][0], by_sc["臺大校門"][1], "WFS (ntu_school)")
    add("學生活動中心", by_bn["第一學生活動中心"][0], by_bn["第一學生活動中心"][1], "WFS (ntu_build_name)")
    add("醉月湖", by_mk["醉月湖"][0], by_mk["醉月湖"][1], "WFS (ntu_mark_name)")
    add("小福樓", by_sc["小福樓"][0], by_sc["小福樓"][1], "WFS (ntu_school)")
    add("體育館", by_bn["體育館"][0], by_bn["體育館"][1], "WFS (ntu_build_name)")
    add("普通大樓", by_bn["普通教學館"][0], by_bn["普通教學館"][1], "WFS (ntu_build_name)")
    add("資訊大樓", by_bt["資訊大樓"][0], by_bt["資訊大樓"][1], "WFS (building_text)")
    add("第二學生活動中心", by_bn["第二學生活動中心"][0], by_bn["第二學生活動中心"][1], "WFS (ntu_build_name)")
    zs_lat, zs_lng, zs_src = overpass_map["舟山路口"]
    add("舟山路口", zs_lat, zs_lng, zs_src)

    # 2. 企劃書淨空排程指定地點與霖澤館
    add("明達館", by_bn["明達館"][0], by_bn["明達館"][1], "WFS (ntu_build_name)")
    add("機械工程館", by_bt["機械工程館"][0], by_bt["機械工程館"][1], "WFS (building_text)")
    add("植物標本館", by_bn["植物標本館"][0], by_bn["植物標本館"][1], "WFS (ntu_build_name)")
    add("霖澤館", by_bn["霖澤館"][0], by_bn["霖澤館"][1], "WFS (ntu_build_name)")

    # 3. 其餘新版 WFS ntu_build_name 公館校本部建物
    for clean, raw, y, x in sorted(bnames, key=lambda t: t[0]):
        if clean in skip_bn_names or clean in used_names:
            continue
        if EXCLUDE_RE.search(clean) or EXCLUDE_RE.search(raw):
            continue
        add(clean, y, x, "WFS (ntu_build_name)")

    # 4. WFS ntu_mark_name 重要非建物地標（含捷運公館站出口觸發 commute 曲線）
    for mk_name in ["捷運公館站(出口2)", "捷運公館站(出口3)", "傅鐘", "鹿鳴廣場", "黑森林"]:
        if mk_name in by_mk:
            add(mk_name, by_mk[mk_name][0], by_mk[mk_name][1], "WFS (ntu_mark_name)")

    # 5. WFS building_text 4 個獨立大型車棚
    for shed_name in ["四號館車棚", "第五車棚", "第七車棚", "第八車棚"]:
        if shed_name in by_bt:
            add(shed_name, by_bt[shed_name][0], by_bt[shed_name][1], "WFS (building_text)")

    # 6. Overpass 補充辜振甫先生紀念圖書館
    ku_lat, ku_lng, ku_src = overpass_map["辜振甫先生紀念圖書館"]
    add("辜振甫先生紀念圖書館", ku_lat, ku_lng, ku_src)

    out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ntu_landmarks.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(landmarks, f, ensure_ascii=False, indent=2)

    wfs_cnt = sum(1 for s in sources if s.startswith("WFS"))
    osm_cnt = len(sources) - wfs_cnt
    print(f"已寫入 {len(landmarks)} 筆地標至 {out_path}（WFS: {wfs_cnt} 筆，Overpass: {osm_cnt} 筆）。")


if __name__ == "__main__":
    main()
