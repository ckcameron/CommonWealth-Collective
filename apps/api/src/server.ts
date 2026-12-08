import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import type { PoolClient } from 'pg'
import { pool } from './db.js'
import { verifyAccessToken } from './auth.js'

const app = Fastify({ logger: true, trustProxy: false, bodyLimit: 1_048_576 })
const allowedOrigins = (process.env.APP_ORIGINS ?? '').split(',').map(v => v.trim()).filter(Boolean)

await app.register(helmet, { contentSecurityPolicy: false })
await app.register(cors, {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) callback(null, true)
    else callback(new Error('Origin not allowed'), false)
  },
  credentials: true,
})
await app.register(rateLimit, { max: 120, timeWindow: '1 minute' })

app.get('/health/live', async () => ({ status: 'ok' }))
app.get('/health/ready', async (_request, reply) => {
  try {
    await pool.query('SELECT 1')
    return { status: 'ready' }
  } catch {
    return reply.code(503).send({ status: 'unavailable' })
  }
})

app.addHook('preHandler', async (request, reply) => {
  if (request.url.startsWith('/health/')) return
  try {
    const claims = await verifyAccessToken(request.headers.authorization)
    request.user = { cognitoSub: claims.sub, username: claims.username ?? claims.sub }
  } catch {
    return reply.code(401).send({ error: 'unauthorized' })
  }
})

async function withUserContext<T>(cognitoSub: string, username: string, work: (client: PoolClient, userId: string, roles: string[]) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT set_config('app.cognito_sub',$1,true)", [cognitoSub])
    let user = await client.query<{id:string}>(
      'SELECT id FROM public.app_users WHERE cognito_sub = $1',
      [cognitoSub],
    )
    if (user.rowCount === 0) {
      await client.query(
        'INSERT INTO public.app_users(cognito_sub,display_name) VALUES($1,$2) ON CONFLICT(cognito_sub) DO NOTHING',
        [cognitoSub, username.slice(0, 120)],
      )
      user = await client.query<{id:string}>(
        'SELECT id FROM public.app_users WHERE cognito_sub = $1',
        [cognitoSub],
      )
    }
    const userId = user.rows[0]?.id
    if (!userId) throw new Error('Unable to map Cognito identity to application profile')
    await client.query("SELECT set_config('app.user_id',$1,true)", [userId])
    const roleResult = await client.query<{role:string}>(
      'SELECT role FROM public.member_roles WHERE user_id = $1',
      [userId],
    )
    const roles = roleResult.rows.map(row => row.role)
    await client.query("SELECT set_config('app.roles',$1,true)", [roles.join(',')])
    const result = await work(client, userId, roles)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

app.get('/api/me', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  return withUserContext(user.cognitoSub, user.username, async (client, userId, roles) => {
    const result = await client.query(
      'SELECT id,display_name,email,created_at FROM public.app_users WHERE id=$1',
      [userId],
    )
    return { profile: result.rows[0], roles }
  })
})

declare module 'fastify' {
  interface FastifyRequest {
    user?: { cognitoSub: string; username: string }
  }
}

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
