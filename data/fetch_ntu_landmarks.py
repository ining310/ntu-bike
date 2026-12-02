import json
import os
import re
import urllib.parse
import urllib.request

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

# 台大校本部查詢範圍：南 25.0110, 西 121.5310, 北 25.0230, 東 121.5460
BBOX = (25.0110, 121.5310, 25.0230, 121.5460)

OVERPASS_QUERY = f"""
[out:json][timeout:30];
(
  node["name"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["name"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["name"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);
out center;
""".strip()

HAS_CJK = re.compile(r"[\u4e00-\u9fff]")

# 30 個代表性台大校本部地標清單：
# - 前 10 個保留 src/api/seed.ts 既有地標且名稱完全一致
# - 第 11–21 個涵蓋指定教學／熱門地標與企劃書淨空排程地點（明達館、機械系館、植物標本館）
# - 第 22–30 個補足校本部各區代表性院系館舍與宿舍
# 格式：(Landmark_Name, osm_type, osm_id, keyword_fallbacks, fallback_lat, fallback_lng)
TARGET_LANDMARKS = [
    # 1–10: 與 src/api/seed.ts 既有地標名稱完全一致
    ("總圖書館", "relation", 14045849, ["總圖書館"], 25.017549, 121.540946),
    ("校門口", "relation", 2589022, ["台大正門", "臺大正門"], 25.016922, 121.533842),
    ("學生活動中心", "relation", 14045855, ["第一學生活動中心", "活大"], 25.018024, 121.540110),
    ("醉月湖", "relation", 206483, ["醉月湖"], 25.020174, 121.537608),
    ("小福樓", "way", 1323196773, ["小福廣場", "臺大小福樓"], 25.018443, 121.537360),
    ("體育館", "way", 1052252308, ["臺大體育館", "舊體"], 25.019710, 121.536489),
    ("普通大樓", "way", 1303517415, ["普通教學館", "普通大樓"], 25.018548, 121.536743),
    ("資訊大樓", "way", 113547891, ["資訊工程館", "德田館"], 25.019516, 121.541640),
    ("第二學生活動中心", "way", 454017681, ["第二學生活動中心"], 25.012936, 121.536608),
    ("舟山路口", "way", 301520433, ["舟山路"], 25.014407, 121.534981),
    # 11–18: 教學與熱門地標
    ("博雅教學館", "way", 191358132, ["博雅教學館"], 25.018894, 121.536665),
    ("共同教學館", "way", 191350727, ["共同教學館"], 25.015790, 121.537593),
    ("新生教學館", "way", 191354845, ["新生教學館"], 25.019735, 121.538423),
    ("社會科學院", "way", 158624113, ["社會科學院大樓", "社會科學院"], 25.020759, 121.542308),
    ("霖澤館", "way", 191354849, ["霖澤館"], 25.020551, 121.543818),
    ("管理學院一號館", "relation", 13434776, ["管理學院一號館"], 25.013929, 121.538043),
    ("女九宿舍", "way", 191358159, ["女九舍"], 25.019618, 121.539403),
    ("綜合體育館", "way", 39240218, ["綜合體育館"], 25.021608, 121.535175),
    # 19–21: 企劃書淨空排程指定地點
    ("明達館", "way", 191354852, ["明達館"], 25.017831, 121.544355),
    ("機械系館", "way", 1323358387, ["機械系館"], 25.019046, 121.539588),
    ("植物標本館", "way", 1321851971, ["植物標本館"], 25.016466, 121.535192),
    # 22–30: 其他校本部代表性館舍與宿舍
    ("行政大樓", "relation", 2589021, ["行政大樓"], 25.016040, 121.536787),
    ("文學院", "relation", 2586501, ["文學院"], 25.017875, 121.536763),
    ("工學院綜合大樓", "relation", 18154984, ["工學院綜合大樓"], 25.018969, 121.540563),
    ("博理館", "way", 191358145, ["博理館"], 25.019288, 121.542271),
    ("天文數學館", "way", 191354829, ["天文數學館"], 25.021333, 121.538206),
    ("生命科學館", "way", 191350734, ["生命科學大樓", "生命科學館"], 25.015415, 121.538731),
    ("男一舍", "way", 1052496751, ["男一舍"], 25.016444, 121.544413),
    ("大一女舍", "way", 191350744, ["大一女舍"], 25.015031, 121.534865),
    ("小小福", "way", 191358161, ["小小福"], 25.015447, 121.537098),
]


def fetch_overpass() -> list[dict]:
    data = urllib.parse.urlencode({"data": OVERPASS_QUERY}).encode("utf-8")
    last_err = None
    for url in OVERPASS_ENDPOINTS:
        try:
            req = urllib.request.Request(
                url,
                data=data,
                headers={"User-Agent": "NTU-P2P-Bike-DB115-LandmarkFetcher/1.0"},
            )
            with urllib.request.urlopen(req, timeout=35) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
                return payload.get("elements", [])
        except Exception as e:
            print(f"[warn] {url} 失敗: {e}")
            last_err = e
    raise RuntimeError(f"無法連線至任何 Overpass API 端點: {last_err}")


def get_center(el: dict) -> tuple[float, float] | None:
    if "lat" in el and "lon" in el:
        return round(float(el["lat"]), 6), round(float(el["lon"]), 6)
    if "center" in el:
        return round(float(el["center"]["lat"]), 6), round(float(el["center"]["lon"]), 6)
    return None


def build_landmarks(elements: list[dict]) -> tuple[list[dict], list[str]]:
    by_key = {(el.get("type"), el.get("id")): el for el in elements}
    zh_elements = []
    for el in elements:
        tags = el.get("tags", {})
        name = tags.get("name:zh-Hant") or tags.get("name:zh") or tags.get("name") or ""
        alt = tags.get("alt_name") or ""
        if HAS_CJK.search(name) or HAS_CJK.search(alt):
            zh_elements.append((name, alt, el))

    landmarks = []
    sources = []

    for idx, (lm_name, osm_type, osm_id, kw_list, fb_lat, fb_lng) in enumerate(TARGET_LANDMARKS, start=1):
        matched_el = by_key.get((osm_type, osm_id))
        if matched_el is None:
            for name, alt, el in zh_elements:
                if any(kw == name or kw in alt for kw in kw_list):
                    matched_el = el
                    break

        coords = get_center(matched_el) if matched_el else None
        if coords is not None:
            lat, lng = coords
            osm_name = matched_el.get("tags", {}).get("name", "")
            src = f"OSM {matched_el['type']}/{matched_el['id']} ({osm_name})"
        else:
            lat, lng = fb_lat, fb_lng
            src = "Fallback (公開台大校本部座標)"

        landmarks.append(
            {
                "Landmark_id": idx,
                "Landmark_Name": lm_name,
                "Center_Lat": lat,
                "Center_Lng": lng,
                "Status": "Active",
            }
        )
        sources.append(src)

    return landmarks, sources


def main():
    print("正在呼叫 Overpass API 查詢台大校本部地標...")
    elements = fetch_overpass()
    print(f"成功取得 {len(elements)} 筆 OSM 元素。")

    landmarks, sources = build_landmarks(elements)

    out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ntu_landmarks.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(landmarks, f, ensure_ascii=False, indent=2)

    print(f"\n已寫入 {len(landmarks)} 筆地標至 {out_path}：\n")
    for lm, src in zip(landmarks, sources):
        print(
            f"{lm['Landmark_id']:>2d}. {lm['Landmark_Name']:<10s} "
            f"({lm['Center_Lat']:.6f}, {lm['Center_Lng']:.6f}) [{lm['Status']}] <- {src}"
        )


if __name__ == "__main__":
    main()
