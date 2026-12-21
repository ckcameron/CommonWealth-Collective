import { buildApp } from './application.js'
import { pool } from './db.js'
import { verifyAccessToken } from './auth.js'

const app = await buildApp(pool, verifyAccessToken, process.env)
const port = Number(process.env.PORT ?? '8080')
const host = process.env.HOST ?? '0.0.0.0'
await app.listen({ port, host })

const shutdown = async () => {
  await app.close()
  await pool.end()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
