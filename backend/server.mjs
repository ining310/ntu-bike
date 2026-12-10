import './env.mjs'
import { createServer } from 'node:http'
import pg from 'pg'
import { createApiHandler } from './api.mjs'
import { connectMongo } from './searchlogs.mjs'

const db = new pg.Pool({ connectionString: process.env.NTUBIKE_DATABASE_URL })
const port = Number(process.env.NTUBIKE_API_PORT ?? 3001)
db.on('error', (error) => console.error(error))
const { searchLogs } = await connectMongo()
createServer(createApiHandler(db, searchLogs)).listen(port, '127.0.0.1', () => {
  console.log(`NTU Bike API listening on http://127.0.0.1:${port}`)
})
