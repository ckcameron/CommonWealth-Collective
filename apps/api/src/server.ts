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
    request.user = { cognitoSub: claims.sub, displayName: 'New member' }
  } catch {
    return reply.code(401).send({ error: 'unauthorized' })
  }
})

async function withUserContext<T>(cognitoSub: string, displayName: string, work: (client: PoolClient, userId: string, roles: string[]) => Promise<T>): Promise<T> {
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
        [cognitoSub, displayName.slice(0, 120)],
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
  return withUserContext(user.cognitoSub, user.displayName, async (client, userId, roles) => {
    const result = await client.query(
      'SELECT id,display_name,email,created_at FROM public.app_users WHERE id=$1',
      [userId],
    )
    return { profile: result.rows[0], roles }
  })
})



app.post('/api/activities/:activityId/attest', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  const params = request.params as { activityId: string }
  const body = request.body as { declaration?: string }
  const declaration = body?.declaration?.trim() ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(params.activityId) || declaration.length < 40 || declaration.length > 2000) {
    return reply.code(400).send({error:'activity id or declaration is invalid'})
  }
  const requiredDeclaration = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'
  if (declaration !== requiredDeclaration) return reply.code(400).send({error:'the complete participant declaration must be affirmed'})
  return withUserContext(user.cognitoSub, user.displayName, async (client,userId) => {
    const result = await client.query(`
      UPDATE public.activities
      SET record_status='submitted', participant_attested_at=now(),
          participant_legal_attestation=$3, updated_at=now()
      WHERE id=$1 AND participant_id=$2 AND record_status IN ('draft','submitted')
      RETURNING id,started_at,ended_at,duration_minutes,participant_attested_at
    `,[params.activityId,userId,declaration])
    if (!result.rows[0]) return reply.code(404).send({error:'activity not found or not owned by this account'})
    return {activity:result.rows[0], declaration}
  })
})

app.get('/api/admin/dashboard', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  return withUserContext(user.cognitoSub, user.displayName, async (client) => {
    const roles = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!roles.rows.some(row => ['manager','admin','director'].includes(row.role))) {
      return reply.code(403).send({ error: 'forbidden' })
    }
    const summary = await client.query(`
      SELECT count(DISTINCT participant_id)::integer AS volunteers,
             COALESCE(sum(duration_minutes),0)::integer AS submitted_minutes,
             count(*)::integer AS submitted_activities,
             COALESCE(sum(duration_minutes) FILTER (WHERE category='collective_building'),0)::integer AS collective_building_minutes
      FROM public.activities WHERE record_status='submitted' AND participant_attested_at IS NOT NULL
    `)
    const monthly = await client.query(`
      SELECT display_name, sum(total_minutes)::integer AS minutes
      FROM public.admin_volunteer_monthly_stats
      WHERE reporting_month=date_trunc('month',now())::date
      GROUP BY user_id,display_name ORDER BY minutes DESC LIMIT 10
    `)
    const leaders = await client.query(`
      SELECT display_name, sum(total_minutes)::integer AS minutes
      FROM public.admin_volunteer_monthly_stats
      GROUP BY user_id,display_name ORDER BY minutes DESC LIMIT 10
    `)
    const policy = await client.query(`
      SELECT minimum_collective_minutes FROM public.membership_policy_versions
      WHERE approved_at IS NOT NULL AND effective_from<=current_date
      ORDER BY effective_from DESC,version DESC LIMIT 1
    `)
    let eligible: {display_name:string; qualifying_minutes:number}[] = []
    if (policy.rows[0]?.minimum_collective_minutes !== null && policy.rows[0]?.minimum_collective_minutes !== undefined) {
      const result = await client.query(`
        SELECT u.display_name, sum(l.minutes)::integer AS qualifying_minutes
        FROM public.membership_qualifying_ledger l JOIN public.app_users u ON u.id=l.user_id
        GROUP BY l.user_id,u.display_name
        HAVING sum(l.minutes) >= $1 ORDER BY qualifying_minutes DESC
      `, [policy.rows[0].minimum_collective_minutes])
      eligible = result.rows
    }
    const verification = await client.query(`
      SELECT count(DISTINCT a.id)::integer AS submitted,
        count(DISTINCT a.id) FILTER (WHERE v.outcome='confirmed')::integer AS confirmed,
        count(DISTINCT a.id) FILTER (WHERE v.outcome='partially_confirmed')::integer AS partial,
        count(DISTINCT a.id) FILTER (WHERE v.outcome='disputed')::integer AS disputed
      FROM public.activities a LEFT JOIN public.activity_verifications v ON v.activity_id=a.id
      WHERE a.record_status='submitted'
    `)
    const ticketCounts = await client.query(`
      SELECT status,count(*)::integer AS count FROM public.site_tickets GROUP BY status
    `)
    const adminEmail = process.env.SITE_ADMIN_EMAIL ?? null
    return { summary: summary.rows[0], monthlyLeaders: monthly.rows, allTimeLeaders: leaders.rows,
      membershipEligibleToApply: eligible, membershipThresholdMinutes: policy.rows[0]?.minimum_collective_minutes ?? null,
      verification: verification.rows[0], ticketCounts: ticketCounts.rows, siteAdminEmail: adminEmail,
      currentMonth: new Date().toISOString().slice(0,7) }
  })
})


app.post('/api/tickets', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({error:'unauthorized'})
  const body = request.body as {category?:string;title?:string;description?:string;priority?:string;reporterEmail?:string}
  const categories = ['bug','task','content','security','accessibility']
  const priorities = ['low','normal','high','urgent']
  if (!categories.includes(body.category ?? '') || !priorities.includes(body.priority ?? 'normal')
      || (body.title?.trim().length ?? 0)<5 || (body.description?.trim().length ?? 0)<10) {
    return reply.code(400).send({error:'category, title, description or priority is invalid'})
  }
  return withUserContext(user.cognitoSub,user.displayName,async (client,userId) => {
    const result = await client.query(`
      INSERT INTO public.site_tickets(reporter_id,reporter_email,category,title,description,priority)
      VALUES($1,$2,$3,$4,$5,$6)
      RETURNING id,ticket_key,category,title,status,priority,created_at
    `,[userId,body.reporterEmail?.slice(0,320) ?? null,body.category,body.title!.trim(),body.description!.trim(),body.priority ?? 'normal'])
    return reply.code(201).send({ticket:result.rows[0]})
  })
})

app.patch('/api/admin/tickets/:ticketId', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({error:'unauthorized'})
  const params = request.params as {ticketId:string}
  const body = request.body as {status?:string;priority?:string;assignedTo?:string|null}
  if (!/^\\d+$/.test(params.ticketId)) return reply.code(400).send({error:'invalid ticket id'})
  const statuses = ['open','triaged','in_progress','blocked','resolved','closed']
  const priorities = ['low','normal','high','urgent']
  if ((body.status && !statuses.includes(body.status)) || (body.priority && !priorities.includes(body.priority))) {
    return reply.code(400).send({error:'invalid ticket status or priority'})
  }
  return withUserContext(user.cognitoSub,user.displayName,async (client) => {
    const access = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!access.rows.some(row => ['manager','admin'].includes(row.role))) return reply.code(403).send({error:'forbidden'})
    const result = await client.query(`
      UPDATE public.site_tickets SET
        status=COALESCE($2,status), priority=COALESCE($3,priority),
        assigned_to=CASE WHEN $4::boolean THEN $5::uuid ELSE assigned_to END,
        resolved_at=CASE WHEN $2 IN ('resolved','closed') THEN now()
                         WHEN $2 IN ('open','triaged','in_progress','blocked') THEN NULL ELSE resolved_at END,
        updated_at=now()
      WHERE id=$1 RETURNING id,ticket_key,status,priority,assigned_to,updated_at,resolved_at
    `,[Number(params.ticketId),body.status ?? null,body.priority ?? null,
      Object.hasOwn(body,'assignedTo'),body.assignedTo ?? null])
    if (!result.rows[0]) return reply.code(404).send({error:'ticket not found'})
    return {ticket:result.rows[0]}
  })
})

app.get('/api/admin/tickets', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  return withUserContext(user.cognitoSub, user.displayName, async (client) => {
    const access = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!access.rows.some(row => ['manager','admin','director'].includes(row.role))) return reply.code(403).send({error:'forbidden'})
    const tickets = await client.query(`
      SELECT t.id,t.ticket_key,t.category,t.title,t.description,t.status,t.priority,
             t.reporter_email,t.created_at,t.updated_at,t.resolved_at,
             u.display_name AS assignee
      FROM public.site_tickets t LEFT JOIN public.app_users u ON u.id=t.assigned_to
      ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
               t.created_at DESC LIMIT 250
    `)
    return { tickets: tickets.rows }
  })
})

app.post('/api/admin/certifications/:month/:participantId', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  const params = request.params as { month: string; participantId: string }
  if (!/^\\d{4}-\\d{2}$/.test(params.month) || !/^[0-9a-f-]{36}$/i.test(params.participantId)) {
    return reply.code(400).send({ error: 'invalid month or participant id' })
  }
  return withUserContext(user.cognitoSub, user.displayName, async (client) => {
    const access = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!access.rows.some(row => ['manager','admin'].includes(row.role))) return reply.code(403).send({error:'forbidden'})
    const setting = await client.query<{setting_value: {name:string;title:string;signature_object_key:string|null;signature_sha256:string|null}}>(
      "SELECT setting_value FROM public.organization_settings WHERE setting_key='monthly_certification_signer'")
    const signer = setting.rows[0]?.setting_value
    if (!signer?.signature_object_key || !signer.signature_sha256) return reply.code(409).send({error:'founder signature asset and SHA-256 digest have not been configured; certificate issuance is disabled'})
    const monthStart = params.month + '-01'
    const aggregate = await client.query(`
      SELECT u.display_name,count(a.id)::integer AS activity_count,
             COALESCE(sum(a.duration_minutes),0)::integer AS total_minutes,
             jsonb_agg(jsonb_build_object('activity_id',a.id,'title',a.title,'started_at',a.started_at,
               'ended_at',a.ended_at,'duration_minutes',a.duration_minutes,'category',a.category,
               'participant_attested_at',a.participant_attested_at) ORDER BY a.started_at)
               FILTER (WHERE a.id IS NOT NULL) AS activity_snapshot
      FROM public.app_users u LEFT JOIN public.activities a
        ON a.participant_id=u.id AND a.record_status='submitted'
        AND a.participant_attested_at IS NOT NULL
        AND a.started_at >= $2::date AND a.started_at < ($2::date + interval '1 month')
      WHERE u.id=$1 GROUP BY u.id,u.display_name
    `, [params.participantId,monthStart])
    const row = aggregate.rows[0]
    if (!row) return reply.code(404).send({error:'participant not found'})
    const hours = Math.floor(row.total_minutes/60), minutes = row.total_minutes%60
    const statement = `CommonWealth Collective affirms that ${row.display_name} volunteered with the organization for ${hours} hours and ${minutes} minutes during ${params.month}, as reflected in the volunteer activity records submitted by the participant and maintained by the organization. Participant attestations and any separate third-party verifications are maintained as distinct records.`
    const declaration = 'The participant legally affirmed that the submitted activity descriptions, dates, periods, and durations represent volunteer work personally performed and are true and complete to the best of their knowledge.'
    const result = await client.query(`
      INSERT INTO public.monthly_volunteer_certifications
        (participant_id,reporting_month,total_minutes,activity_count,certification_statement,
         participant_declaration,activity_snapshot,participant_attested_at,signer_name,signer_title,signature_object_key,
         signature_sha256,issued_by)
      VALUES($1,$2::date,$3,$4,$5,$6,$7::jsonb,now(),$8,$9,$10,$11,app.current_user_id())
      ON CONFLICT(participant_id,reporting_month) DO NOTHING
      RETURNING id,issued_at,total_minutes,activity_count,certification_statement,signer_name,signer_title
    `, [params.participantId,monthStart,row.total_minutes,row.activity_count,statement,declaration,
      JSON.stringify(row.activity_snapshot ?? []),signer.name,signer.title,signer.signature_object_key,signer.signature_sha256])
    if (!result.rows[0]) return reply.code(409).send({error:'a certification already exists for this participant and month'})
    return reply.code(201).send({certification:result.rows[0],activitySnapshot:row.activity_snapshot})
  })
})

declare module 'fastify' {
  interface FastifyRequest {
    user?: { cognitoSub: string; displayName: string }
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
