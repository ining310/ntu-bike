// 依序套用 backend/migrations/*.sql，已套用的略過：
//   NTUBIKE_DATABASE_URL=postgresql://localhost/ntu_bike node backend/dev/migrate.mjs
import '../env.mjs'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

if (!process.env.NTUBIKE_DATABASE_URL) throw new Error('請設定 NTUBIKE_DATABASE_URL')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')
const files = readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()
const client = new pg.Client({ connectionString: process.env.NTUBIKE_DATABASE_URL })
await client.connect()
try {
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
  // 資料庫若已手動套用過 001–004（尚無 schema_migrations），先記為已套用
  if (!done.size && (await client.query("SELECT to_regclass('public.slot_photo') AS t")).rows[0].t) {
    for (const f of files.filter((name) => name < '005')) {
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f])
      done.add(f)
    }
  }
  for (const f of files) {
    if (done.has(f)) continue
    console.log(`套用 ${f}`)
    await client.query(readFileSync(join(dir, f), 'utf8'))
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f])
  }
  console.log('資料庫結構已是最新')
} finally {
  await client.end()
}
