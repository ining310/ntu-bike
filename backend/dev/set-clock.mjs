// 設定資料庫的應用程式時鐘 app_now()（新連線生效，設定後請重啟後端）：
//   node backend/dev/set-clock.mjs "2026-12-16 15:00"   # 讓 app_now() 變成這個台北時間，之後照常走
//   node backend/dev/set-clock.mjs --reset              # 還原為系統時間
//   node backend/dev/set-clock.mjs                      # 顯示目前的 app_now()
import '../env.mjs'
import pg from 'pg'

if (!process.env.NTUBIKE_DATABASE_URL) throw new Error('請設定 NTUBIKE_DATABASE_URL')
const arg = process.argv[2]
if (arg && arg !== '--reset' && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(arg)) {
  throw new Error('時間格式須為 "YYYY-MM-DD HH:MM"（台北時間），或使用 --reset')
}
const connect = async () => {
  const client = new pg.Client({ connectionString: process.env.NTUBIKE_DATABASE_URL })
  await client.connect()
  return client
}
const client = await connect()
try {
  const { rows: [{ db }] } = await client.query('SELECT current_database() AS db')
  if (arg === '--reset') {
    await client.query(`ALTER DATABASE ${client.escapeIdentifier(db)} RESET app.clock_offset`)
  } else if (arg) {
    const { rows: [{ offset }] } = await client.query('SELECT ($1::timestamptz - clock_timestamp())::text AS "offset"', [`${arg}+08`])
    await client.query(`ALTER DATABASE ${client.escapeIdentifier(db)} SET app.clock_offset = ${client.escapeLiteral(offset)}`)
  }
  // 設定只對新連線生效，所以用另一條連線讀取
  const check = await connect()
  const { rows: [t] } = await check.query(`SELECT to_char(clock_timestamp() AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD HH24:MI') AS real,
    to_char(app_now() AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD HH24:MI') AS app`)
  await check.end()
  console.log(`${db}：系統時間 ${t.real}，app_now() = ${t.app}（台北）`)
} finally {
  await client.end()
}
