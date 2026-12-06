// YouBike 站點：歷史只有一天（24 小時），以「重播」模擬即時——取與現在同一時刻的快照；
// 換車率 = 近 2 小時相鄰快照可借車數變化量之和 ÷ 經過時數（借出與歸還次數）
export async function stations(db) {
  const { rows } = await db.query(`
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
    ORDER BY s.sno`)
  return rows
}
