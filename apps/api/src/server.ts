import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import type { PoolClient } from 'pg'
import { pool } from './db.js'
import { verifyAccessToken } from './auth.js'
import { canManageAdmin, canReadAdminPortal, isAnonymousRead, isPrivateAdminRoute, sanitizeLogUrl, validateMonth, validateParticipantDeclaration, validateTicketInput } from './security.js'

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
    serializers: {
      req: request => ({
        method: request.method,
        url: sanitizeLogUrl(request.url ?? ''),
      }),
    },
  },
  trustProxy: false,
  bodyLimit: 1_048_576,
})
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
app.addHook('onSend', async (_request, reply, payload) => {
  reply.header('Cache-Control', 'no-store')
  return payload
})

app.get('/health/live', async () => ({ status: 'ok' }))
app.get('/health/ready', async (_request, reply) => {
  try {
    await pool.query('SELECT 1')
    return { status: 'ready' }
  } catch {
    return reply.code(503).send({ status: 'unavailable' })
  }
})

// Fail closed: only the private admin host may enable the administrative API.
const privateSurface = process.env.API_SURFACE === 'private'
app.addHook('preHandler', async (request, reply) => {
  if (request.url.startsWith('/health/')) return
  const route = request.routeOptions.url ?? ''
  if (!privateSurface && isPrivateAdminRoute(route)) return reply.code(404).send({error:'not found'})
  if (isAnonymousRead(request.method, route)) return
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

// Public reads run as an anonymous, read-only transaction. Clear every identity
// setting explicitly; only published public columns are returned even if an RLS
// policy is changed later. Never resolve a public visitor to an application user.
async function withPublicContext<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN READ ONLY')
    await client.query("SELECT set_config('app.cognito_sub','',true),set_config('app.user_id','',true),set_config('app.roles','',true)")
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
}

app.get('/api/public/announcements', async () => withPublicContext(async c => {
  const r = await c.query(`SELECT id,title,body,publish_at FROM public.announcements
    WHERE published=true AND (publish_at IS NULL OR publish_at<=now())
      AND (expires_at IS NULL OR expires_at>now())
    ORDER BY COALESCE(publish_at,created_at) DESC LIMIT 5`)
  return { announcements:r.rows }
}))
app.get('/api/public/events', async () => withPublicContext(async c => {
  const columns = 'id,title,description,starts_at,ends_at,location_label,status'
  const upcoming = await c.query(`SELECT ${columns} FROM public.events WHERE visibility='public'
    AND status='published' AND ends_at>=now() ORDER BY starts_at ASC LIMIT 250`)
  const past = await c.query(`SELECT ${columns} FROM public.events WHERE visibility='public'
    AND status='completed' AND ends_at<now() ORDER BY starts_at DESC LIMIT 250`)
  return {upcoming:upcoming.rows,past:past.rows}
}))
app.get('/api/public/organizations', async () => withPublicContext(async c => {
  const r = await c.query(`SELECT id,name,description,website_url FROM public.organizations
    WHERE is_active=true ORDER BY name LIMIT 250`)
  return {organizations:r.rows}
}))

app.get('/api/identity/status',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  const r=await c.query('SELECT status,last_checked_at,completed_at FROM public.identity_verifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',[id])
  return {verification:r.rows[0]??null}
 })
})
app.get('/api/organizations',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  const r=await c.query('SELECT id,name,description,website_url FROM public.organizations WHERE is_active=true ORDER BY name LIMIT 250')
  const links=await c.query('SELECT o.id,o.name FROM public.volunteer_organizations v JOIN public.organizations o ON o.id=v.organization_id WHERE v.user_id=$1 ORDER BY o.name',[id])
  return {organizations:r.rows,linkedOrganizations:links.rows}
 })
})
app.post('/api/organizations',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {organizationId?:unknown}|null
 if(typeof b?.organizationId!=='string'||!uuidPattern.test(b.organizationId))return reply.code(400).send({error:'invalid organization id'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  const r=await c.query(`INSERT INTO public.volunteer_organizations(user_id,organization_id,relationship,public_listing)
   SELECT $1,id,'volunteer',false FROM public.organizations WHERE id=$2 AND is_active=true
   ON CONFLICT(user_id,organization_id) DO NOTHING RETURNING organization_id`,[id,b.organizationId])
  if(!r.rowCount){
    const existing=await c.query('SELECT 1 FROM public.volunteer_organizations WHERE user_id=$1 AND organization_id=$2',[id,b.organizationId])
    if(!existing.rowCount)return reply.code(404).send({error:'organization not found'})
  }
  return reply.code(204).send()
 })
})
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

app.get('/api/forum',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(c)=>{
  const categories=await c.query('SELECT id,name,description,is_locked FROM public.forum_categories ORDER BY sort_order')
  const posts=await c.query("SELECT id,category_id,title,body,created_at FROM public.forum_posts WHERE status='published' ORDER BY created_at DESC LIMIT 100")
  return {categories:categories.rows,posts:posts.rows}
 })
})
app.post('/api/forum',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {category_id?:unknown;title?:unknown;body?:unknown}|null
 if(typeof b?.category_id!=='string'||!uuidPattern.test(b.category_id)||typeof b.title!=='string'||typeof b.body!=='string'||!b.title.trim()||b.title.length>180||!b.body.trim()||b.body.length>12000)return reply.code(400).send({error:'invalid discussion'})
 const title=b.title.trim(),body=b.body.trim()
 return withUserContext(u.cognitoSub,u.displayName,async(c,id,roles)=>{
  const r=await c.query(`INSERT INTO public.forum_posts(category_id,author_id,title,body)
    SELECT id,$2,$3,$4 FROM public.forum_categories WHERE id=$1 AND is_locked=false AND ($5::boolean OR slug IN ('events','help-needed','skills-offered'))
    RETURNING id,category_id,title,body,created_at`,[b.category_id,id,title,body,roles.includes('member')])
  if(!r.rowCount)return reply.code(404).send({error:'forum category unavailable or locked'})
  return reply.code(201).send({post:r.rows[0]})
 })
})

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
  if (!validateParticipantDeclaration(declaration)) return reply.code(400).send({error:'the complete participant declaration must be affirmed'})
  return withUserContext(user.cognitoSub, user.displayName, async (client,userId) => {
    const result = await client.query(`
      UPDATE public.activities
      SET record_status='submitted', participant_attested_at=now(),
          participant_legal_attestation=$3, updated_at=now()
      WHERE id=$1 AND participant_id=$2 AND record_status = 'draft' AND ended_at <= now()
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
    if (!canReadAdminPortal(roles.rows.map(row => row.role))) {
      return reply.code(403).send({ error: 'forbidden' })
    }
    const summary = await client.query(`
      WITH latest_verification AS (
        SELECT DISTINCT ON (activity_id) activity_id,outcome,verified_minutes
        FROM public.activity_verifications ORDER BY activity_id,created_at DESC,id DESC
      )
      SELECT count(DISTINCT a.participant_id)::integer AS volunteers,
        COALESCE(sum(CASE WHEN v.outcome='confirmed' THEN COALESCE(v.verified_minutes,a.duration_minutes)
          WHEN v.outcome='partially_confirmed' THEN COALESCE(v.verified_minutes,0) ELSE 0 END),0)::integer AS verified_minutes,
        count(*) FILTER (WHERE a.record_status='submitted' AND a.participant_attested_at IS NOT NULL)::integer AS submitted_activities,
        COALESCE(sum(CASE WHEN a.category='collective_building' AND v.outcome='confirmed'
          THEN COALESCE(v.verified_minutes,a.duration_minutes)
          WHEN a.category='collective_building' AND v.outcome='partially_confirmed'
          THEN COALESCE(v.verified_minutes,0) ELSE 0 END),0)::integer AS collective_building_minutes
      FROM public.activities a LEFT JOIN latest_verification v ON v.activity_id=a.id
      WHERE a.record_status='submitted' AND a.participant_attested_at IS NOT NULL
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
  const body = request.body as {category?:string;title?:string;description?:string;priority?:string}
  const invalid = validateTicketInput(body)
  if (invalid) return reply.code(400).send({error:invalid})
  return withUserContext(user.cognitoSub,user.displayName,async (client,userId) => {
    const result = await client.query(`
      INSERT INTO public.site_tickets(reporter_id,category,title,description,priority)
      VALUES($1,$2,$3,$4,$5)
      RETURNING id,ticket_key,category,title,status,priority,created_at
    `,[userId,body.category,body.title!.trim(),body.description!.trim(),body.priority ?? 'normal'])
    return reply.code(201).send({ticket:result.rows[0]})
  })
})

app.patch('/api/admin/tickets/:ticketId', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({error:'unauthorized'})
  const params = request.params as {ticketId:string}
  const body = request.body as {status?:string;priority?:string}
  if (!/^\d+$/.test(params.ticketId)) return reply.code(400).send({error:'invalid ticket id'})
  const statuses = ['open','triaged','in_progress','blocked','resolved','closed']
  const priorities = ['low','normal','high','urgent']
  if ((body.status && !statuses.includes(body.status)) || (body.priority && !priorities.includes(body.priority))) {
    return reply.code(400).send({error:'invalid ticket status or priority'})
  }
  return withUserContext(user.cognitoSub,user.displayName,async (client) => {
    const access = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!canManageAdmin(access.rows.map(row => row.role))) return reply.code(403).send({error:'forbidden'})
    const result = await client.query(`
      UPDATE public.site_tickets SET
        status=COALESCE($2,status), priority=COALESCE($3,priority),
        resolved_at=CASE WHEN $2 IN ('resolved','closed') THEN now()
                         WHEN $2 IN ('open','triaged','in_progress','blocked') THEN NULL ELSE resolved_at END,
        updated_at=now()
      WHERE id=$1 RETURNING id,ticket_key,status,priority,assigned_to,updated_at,resolved_at
    `,[Number(params.ticketId),body.status ?? null,body.priority ?? null])
    if (!result.rows[0]) return reply.code(404).send({error:'ticket not found'})
    return {ticket:result.rows[0]}
  })
})

app.get('/api/admin/tickets', async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  return withUserContext(user.cognitoSub, user.displayName, async (client) => {
    const access = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!canReadAdminPortal(access.rows.map(row => row.role))) return reply.code(403).send({error:'forbidden'})
    const tickets = await client.query(`
      SELECT t.id,t.ticket_key,t.category,t.title,t.description,t.status,t.priority,
             t.created_at,t.updated_at,t.resolved_at,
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
  if (!validateMonth(params.month) || !/^[0-9a-f-]{36}$/i.test(params.participantId)) {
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
      WITH verified AS (
        SELECT a.id,a.title,a.started_at,a.ended_at,a.duration_minutes,a.category,a.participant_attested_at,
          CASE WHEN v.outcome='confirmed' THEN COALESCE(v.verified_minutes,a.duration_minutes)
               WHEN v.outcome='partially_confirmed' THEN COALESCE(v.verified_minutes,0) ELSE 0 END::integer AS verified_minutes
        FROM public.activities a
        JOIN LATERAL (SELECT outcome,verified_minutes FROM public.activity_verifications
          WHERE activity_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1) v
          ON v.outcome IN ('confirmed','partially_confirmed')
        WHERE a.participant_id=$1 AND a.record_status='submitted' AND a.participant_attested_at IS NOT NULL
          AND a.started_at >= $2::date AND a.started_at < ($2::date + interval '1 month')
      )
      SELECT u.display_name,count(v.id)::integer AS activity_count,
        COALESCE(sum(v.verified_minutes),0)::integer AS total_minutes,
        COALESCE(jsonb_agg(jsonb_build_object('activity_id',v.id,'title',v.title,'started_at',v.started_at,
          'ended_at',v.ended_at,'reported_minutes',v.duration_minutes,'verified_minutes',v.verified_minutes,
          'category',v.category,'participant_attested_at',v.participant_attested_at) ORDER BY v.started_at)
          FILTER (WHERE v.id IS NOT NULL),'[]'::jsonb) AS activity_snapshot
      FROM public.app_users u LEFT JOIN verified v ON true WHERE u.id=$1 GROUP BY u.id,u.display_name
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


/* Member-facing API. Every query runs with transaction-local RLS identity. */
app.get('/api/profile',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  const [p,k,l,t]=await Promise.all([
   c.query('SELECT biography,interests,skills_offered,profile_image_key,profile_visibility,updated_at FROM public.volunteer_profiles WHERE user_id=$1',[id]),
   c.query('SELECT contact_email,contact_phone,contact_website FROM public.volunteer_contact_private WHERE user_id=$1',[id]),
   c.query('SELECT COALESCE(sum(minutes),0)::integer AS qualifying_minutes FROM public.membership_qualifying_ledger WHERE user_id=$1',[id]),
   c.query("SELECT minimum_collective_minutes FROM public.membership_policy_versions WHERE approved_at IS NOT NULL AND effective_from<=current_date ORDER BY effective_from DESC,version DESC LIMIT 1")
  ])
  return {profile:p.rows[0]??null,contact:k.rows[0]??null,qualifyingMinutes:l.rows[0]?.qualifying_minutes??0,membershipThresholdMinutes:t.rows[0]?.minimum_collective_minutes??null}
 })
})
app.put('/api/profile',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {biography?:string|null;interests?:string[];skills_offered?:string[];profile_visibility?:string;contact_email?:string|null;contact_phone?:string|null;contact_website?:string|null}
 if((b.biography??'').length>3000||!['private','members','public'].includes(b.profile_visibility??'members')||
   !Array.isArray(b.interests??[])||(b.interests??[]).length>40||!Array.isArray(b.skills_offered??[])||(b.skills_offered??[]).length>40||
   (b.contact_email??'').length>254||(b.contact_phone??'').length>40||(b.contact_website??'').length>2048)
  return reply.code(400).send({error:'invalid profile fields'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  await c.query(`INSERT INTO public.volunteer_profiles(user_id,biography,interests,skills_offered,profile_visibility,updated_at)
   VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(user_id) DO UPDATE SET biography=EXCLUDED.biography,interests=EXCLUDED.interests,
   skills_offered=EXCLUDED.skills_offered,profile_visibility=EXCLUDED.profile_visibility,updated_at=now()`,
   [id,b.biography??null,b.interests??[],b.skills_offered??[],b.profile_visibility??'members'])
  await c.query(`INSERT INTO public.volunteer_contact_private(user_id,contact_email,contact_phone,contact_website,updated_at)
   VALUES($1,$2,$3,$4,now()) ON CONFLICT(user_id) DO UPDATE SET contact_email=EXCLUDED.contact_email,
   contact_phone=EXCLUDED.contact_phone,contact_website=EXCLUDED.contact_website,updated_at=now()`,
   [id,b.contact_email??null,b.contact_phone??null,b.contact_website??null])
  return reply.code(204).send()
 })
})
app.get('/api/activities',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  const r=await c.query(`SELECT id,organization_id,category,title,description,location_label,started_at,ended_at,duration_minutes,
   visibility,participant_attested_at,record_status,created_at,updated_at FROM public.activities
   WHERE participant_id=$1 ORDER BY started_at DESC LIMIT 100`,[id]);return {activities:r.rows}
 })
})
app.post('/api/activities',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {organization_id?:string|null;category?:string;title?:string;description?:string;location_label?:string|null;started_at?:string;ended_at?:string;visibility?:string;declaration?:string}|null
 if(!b||typeof b.title!=='string'||typeof b.description!=='string'||typeof b.started_at!=='string'||typeof b.ended_at!=='string')return reply.code(400).send({error:'invalid activity fields'})
 const cats=['mutual_aid','education','storytelling_culture','external_volunteering','community_action','collective_building','other']
 const s=Date.parse(b.started_at),e=Date.parse(b.ended_at),title=b.title.trim(),description=b.description.trim()
 const affirm=b.declaration!==undefined
 if(!cats.includes(b.category??'')||!title||title.length>160||!description||description.length>5000||
   !Number.isFinite(s)||!Number.isFinite(e)||e-s<60000||e-s>86400000||!['private','members','public'].includes(b.visibility??'private')||
   (b.organization_id!=null&&(typeof b.organization_id!=='string'||!uuidPattern.test(b.organization_id)))||
   (b.location_label!=null&&(typeof b.location_label!=='string'||b.location_label.length>500))||
   (affirm&&(typeof b.declaration!=='string'||!validateParticipantDeclaration(b.declaration)||e>Date.now())))
  return reply.code(400).send({error:'invalid activity fields or affirmation; only completed activities may be affirmed'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
  if(b.organization_id){
   const org=await c.query('SELECT 1 FROM public.organizations WHERE id=$1 AND is_active=true',[b.organization_id])
   if(!org.rowCount)return reply.code(400).send({error:'organization is not active'})
  }
  const r=await c.query(`INSERT INTO public.activities(participant_id,organization_id,category,title,description,location_label,started_at,ended_at,visibility,record_status,participant_attested_at,participant_legal_attestation)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $11::boolean THEN now() ELSE NULL END,$12)
   RETURNING id,title,category,started_at,ended_at,duration_minutes,record_status`,
   [id,b.organization_id??null,b.category,title,description,b.location_label??null,new Date(s).toISOString(),new Date(e).toISOString(),b.visibility??'private',affirm?'submitted':'draft',affirm,affirm?b.declaration:null])
  return reply.code(201).send({activity:r.rows[0]})
 })
})

app.post('/api/admin/activities/:activityId/verify',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const {activityId}=request.params as {activityId:string},b=request.body as {outcome?:string;verified_minutes?:number|null;note?:string|null}
 const outcomes=['confirmed','partially_confirmed','unable_to_verify','disputed']
 if(!/^[0-9a-f-]{36}$/i.test(activityId)||!outcomes.includes(b.outcome??'')||
   (b.verified_minutes!=null&&(!Number.isInteger(b.verified_minutes)||b.verified_minutes<0||b.verified_minutes>1440))||(b.note??'').length>2000)
  return reply.code(400).send({error:'invalid verification record'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id,roles)=>{
  if(!roles.some(r=>['reviewer','manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const a=await c.query<{participant_id:string;duration_minutes:number}>('SELECT participant_id,duration_minutes FROM public.activities WHERE id=$1',[activityId])
  if(!a.rows[0])return reply.code(404).send({error:'activity not found'})
  if(a.rows[0].participant_id===id)return reply.code(403).send({error:'self-verification is prohibited'})
  const minutes=b.outcome==='confirmed'?(b.verified_minutes??a.rows[0].duration_minutes):b.outcome==='partially_confirmed'?(b.verified_minutes??0):0
  if(minutes>a.rows[0].duration_minutes)return reply.code(400).send({error:'verified minutes exceed reported duration'})
  const r=await c.query(`INSERT INTO public.activity_verifications(activity_id,verifier_id,outcome,verified_minutes,note)
   VALUES($1,$2,$3,$4,$5) RETURNING id,activity_id,outcome,verified_minutes,note,created_at`,
   [activityId,id,b.outcome,minutes,b.note??null]);return reply.code(201).send({verification:r.rows[0]})
 })
})
app.post('/api/admin/membership-ledger',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {user_id?:string;minutes?:number;reason?:string;source_activity_id?:string|null;policy_version_id?:string|null}
 const requestedMinutes=b.minutes??0
 if(!/^[0-9a-f-]{36}$/i.test(b.user_id??'')||!Number.isInteger(requestedMinutes)||requestedMinutes===0||Math.abs(requestedMinutes)>100000||
   (b.reason??'').trim().length<5||(b.reason??'').length>2000)return reply.code(400).send({error:'invalid ledger entry'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,actor,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  if(b.source_activity_id){
   const a=await c.query<{participant_id:string;duration_minutes:number}>('SELECT participant_id,duration_minutes FROM public.activities WHERE id=$1',[b.source_activity_id])
   if(!a.rows[0]||a.rows[0].participant_id!==b.user_id||requestedMinutes>a.rows[0].duration_minutes)return reply.code(400).send({error:'source activity mismatch or excessive qualifying time'})
   const v=await c.query("SELECT outcome,verified_minutes FROM public.activity_verifications WHERE activity_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1",[b.source_activity_id])
   if(!v.rows[0]||!['confirmed','partially_confirmed'].includes(v.rows[0].outcome)||requestedMinutes>(v.rows[0].verified_minutes??0))
    return reply.code(409).send({error:'qualifying time must be supported by the latest verification record'})
  }
  const r=await c.query(`INSERT INTO public.membership_qualifying_ledger(user_id,minutes,reason,source_activity_id,policy_version_id,entered_by)
   VALUES($1,$2,$3,$4,$5,$6) RETURNING id,user_id,minutes,reason,source_activity_id,policy_version_id,entered_by,created_at`,
   [b.user_id,requestedMinutes,b.reason!.trim(),b.source_activity_id??null,b.policy_version_id??null,actor])
  return reply.code(201).send({ledgerEntry:r.rows[0]})
 })
})
app.get('/api/forum/:postId/replies',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const {postId}=request.params as {postId:string};if(!uuidPattern.test(postId))return reply.code(400).send({error:'invalid post id'})
 return withUserContext(u.cognitoSub,u.displayName,async(c)=>{
  const r=await c.query("SELECT id,post_id,author_id,body,created_at,updated_at FROM public.forum_replies WHERE post_id=$1 AND status='published' AND EXISTS(SELECT 1 FROM public.forum_posts p WHERE p.id=post_id AND p.status='published') ORDER BY created_at LIMIT 200",[postId])
  return {replies:r.rows}
 })
})
app.post('/api/forum/:postId/replies',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const {postId}=request.params as {postId:string},b=request.body as {body?:unknown}|null
 if(!uuidPattern.test(postId)||typeof b?.body!=='string'||b.body.trim().length<1||b.body.length>8000)return reply.code(400).send({error:'invalid reply'})
 const body=b.body.trim()
 return withUserContext(u.cognitoSub,u.displayName,async(c,id,roles)=>{
  const r=await c.query(`INSERT INTO public.forum_replies(post_id,author_id,body)
   SELECT p.id,$2,$3 FROM public.forum_posts p JOIN public.forum_categories fc ON fc.id=p.category_id WHERE p.id=$1 AND p.status='published' AND fc.is_locked=false AND ($4::boolean OR fc.slug IN ('events','help-needed','skills-offered')) RETURNING id,post_id,author_id,body,created_at`,
   [postId,id,body,roles.includes('member')])
  if(!r.rows[0])return reply.code(404).send({error:'post not found'})
  return reply.code(201).send({reply:r.rows[0]})
 })
})


/* Governance, event publishing and moderation workflows. */
app.get('/api/membership/policy',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id)=>{
  const [p,l,a]=await Promise.all([
   db.query("SELECT id,version,minimum_collective_minutes,effective_from,policy_text FROM public.membership_policy_versions WHERE approved_at IS NOT NULL AND effective_from<=current_date ORDER BY effective_from DESC,version DESC LIMIT 1"),
   db.query('SELECT COALESCE(sum(minutes),0)::integer AS qualifying_minutes FROM public.membership_qualifying_ledger WHERE user_id=$1',[id]),
   db.query("SELECT id,status,submitted_at,decided_at FROM public.membership_applications WHERE applicant_id=$1 ORDER BY created_at DESC LIMIT 1",[id])
  ])
  return {policy:p.rows[0]??null,qualifyingMinutes:l.rows[0]?.qualifying_minutes??0,latestApplication:a.rows[0]??null}
 })
})
app.post('/api/membership/applications',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {statement?:string}
 if((b.statement??'').trim().length<10||(b.statement??'').length>5000)return reply.code(400).send({error:'application statement must be 10-5000 characters'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id)=>{
  const policy=await db.query<{id:string;minimum_collective_minutes:number|null}>(
   "SELECT id,minimum_collective_minutes FROM public.membership_policy_versions WHERE approved_at IS NOT NULL AND effective_from<=current_date ORDER BY effective_from DESC,version DESC LIMIT 1")
  if(!policy.rows[0]||policy.rows[0].minimum_collective_minutes===null)return reply.code(409).send({error:'membership contribution criteria have not been adopted'})
  const total=await db.query<{minutes:number}>('SELECT COALESCE(sum(minutes),0)::integer AS minutes FROM public.membership_qualifying_ledger WHERE user_id=$1',[id])
  if((total.rows[0]?.minutes??0)<policy.rows[0].minimum_collective_minutes)return reply.code(409).send({error:'published qualifying contribution threshold has not been met'})
  const existing=await db.query("SELECT id FROM public.membership_applications WHERE applicant_id=$1 AND status IN ('submitted','under_review')",[id])
  if(existing.rows[0])return reply.code(409).send({error:'an active membership application already exists'})
  const result=await db.query(`INSERT INTO public.membership_applications(applicant_id,policy_version_id,statement,status,submitted_at)
   VALUES($1,$2,$3,'submitted',now()) RETURNING id,status,submitted_at,policy_version_id`,
   [id,policy.rows[0].id,b.statement!.trim()])
  return reply.code(201).send({application:result.rows[0]})
 })
})
app.get('/api/admin/activity-review',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_id,roles)=>{
  if(!roles.some(r=>['reviewer','manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const rows=await db.query(`SELECT a.id,a.participant_id,u.display_name,a.title,a.description,a.category,a.started_at,a.ended_at,
   a.duration_minutes,a.location_label,a.participant_attested_at,v.outcome AS latest_outcome,v.verified_minutes,v.created_at AS reviewed_at
   FROM public.activities a JOIN public.app_users u ON u.id=a.participant_id
   LEFT JOIN LATERAL(SELECT outcome,verified_minutes,created_at FROM public.activity_verifications
    WHERE activity_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1)v ON true
   WHERE a.record_status='submitted' AND a.participant_attested_at IS NOT NULL
    AND (v.outcome IS NULL OR v.outcome IN ('unable_to_verify','disputed'))
   ORDER BY a.started_at ASC LIMIT 250`)
  return {activities:rows.rows}
 })
})
app.get('/api/admin/members',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_id,roles)=>{
  if(!roles.some(r=>['director','manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const rows=await db.query(`SELECT u.id,u.display_name,u.email,u.created_at,p.biography,p.interests,p.skills_offered,
   p.profile_visibility,c.contact_email,c.contact_phone,c.contact_website,
   COALESCE(l.minutes,0)::integer AS qualifying_minutes
   FROM public.app_users u LEFT JOIN public.volunteer_profiles p ON p.user_id=u.id
   LEFT JOIN public.volunteer_contact_private c ON c.user_id=u.id
   LEFT JOIN(SELECT user_id,sum(minutes) AS minutes FROM public.membership_qualifying_ledger GROUP BY user_id)l ON l.user_id=u.id
   ORDER BY u.display_name LIMIT 500`)
  return {members:rows.rows}
 })
})
app.get('/api/admin/membership/applications',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_id,roles)=>{
  if(!roles.some(r=>['director','manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const rows=await db.query(`SELECT a.id,a.applicant_id,u.display_name,a.policy_version_id,a.statement,a.status,
   a.submitted_at,a.decided_at,a.decision_record FROM public.membership_applications a
   JOIN public.app_users u ON u.id=a.applicant_id ORDER BY a.created_at DESC LIMIT 250`)
  return {applications:rows.rows}
 })
})
app.get('/api/events',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 return withUserContext(u.cognitoSub,u.displayName,async(db)=>{
  const rows=await db.query(`SELECT id,title,description,starts_at,ends_at,timezone_name,location_label,visibility,status
   FROM public.events WHERE status IN ('published','completed') ORDER BY starts_at DESC LIMIT 250`)
  return {events:rows.rows}
 })
})
app.post('/api/admin/events',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {title?:string;description?:string;starts_at?:string;ends_at?:string;timezone_name?:string;location_label?:string|null;visibility?:string;status?:string}
 const s=Date.parse(b.starts_at??''),e=Date.parse(b.ends_at??'')
 if((b.title??'').trim().length<1||(b.title??'').length>180||(b.description??'').trim().length<1||(b.description??'').length>5000||
   !Number.isFinite(s)||!Number.isFinite(e)||e<=s||!['public','members'].includes(b.visibility??'public')||
   !['draft','published','cancelled','completed'].includes(b.status??'draft'))return reply.code(400).send({error:'invalid event'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`INSERT INTO public.events(title,description,starts_at,ends_at,timezone_name,location_label,visibility,status,created_by)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,title,starts_at,ends_at,visibility,status`,
   [b.title!.trim(),b.description!.trim(),new Date(s).toISOString(),new Date(e).toISOString(),b.timezone_name??'America/Los_Angeles',b.location_label??null,b.visibility??'public',b.status??'draft',id])
  return reply.code(201).send({event:r.rows[0]})
 })
})
app.post('/api/admin/announcements',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {title?:string;body?:string;published?:boolean;publish_at?:string|null;expires_at?:string|null}
 if((b.title??'').trim().length<1||(b.title??'').length>180||(b.body??'').trim().length<1||(b.body??'').length>10000||
  (b.publish_at&&!Number.isFinite(Date.parse(b.publish_at)))||(b.expires_at&&!Number.isFinite(Date.parse(b.expires_at)))||
  (b.publish_at&&b.expires_at&&Date.parse(b.expires_at)<=Date.parse(b.publish_at)))return reply.code(400).send({error:'invalid announcement'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`INSERT INTO public.announcements(title,body,published,publish_at,expires_at,created_by)
   VALUES($1,$2,$3,$4,$5,$6) RETURNING id,title,published,publish_at,expires_at,created_at`,
   [b.title!.trim(),b.body!.trim(),b.published??false,b.publish_at??null,b.expires_at??null,id])
  return reply.code(201).send({announcement:r.rows[0]})
 })
})
app.post('/api/admin/meeting-notes',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {event_id?:string|null;title?:string;notes_markdown?:string;visibility?:string;published?:boolean}
 if((b.title??'').trim().length<1||(b.title??'').length>180||(b.notes_markdown??'').length>50000||
   !['members','directors','manager'].includes(b.visibility??'members'))return reply.code(400).send({error:'invalid meeting notes'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`INSERT INTO public.meeting_notes(event_id,title,notes_markdown,visibility,published_at,created_by)
   VALUES($1,$2,$3,$4,$5,$6) RETURNING id,event_id,title,visibility,published_at,created_at`,
   [b.event_id??null,b.title!.trim(),b.notes_markdown??'',b.visibility??'members',b.published?new Date().toISOString():null,id])
  return reply.code(201).send({notes:r.rows[0]})
 })
})
app.post('/api/admin/web-conferences',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const b=request.body as {title?:string;starts_at?:string;ends_at?:string;provider?:string;join_url?:string;visibility?:string}
 const s=Date.parse(b.starts_at??''),e=Date.parse(b.ends_at??'')
 let parsed:URL|undefined;try{parsed=new URL(b.join_url??'')}catch{}
 if((b.title??'').trim().length<1||(b.title??'').length>180||!Number.isFinite(s)||!Number.isFinite(e)||e<=s||
   !['members','directors','manager'].includes(b.visibility??'members')||!parsed||parsed.protocol!=='https:'||
   !['zoom.us','meet.google.com','teams.microsoft.com','whereby.com'].some(host=>parsed!.hostname===host||parsed!.hostname.endsWith('.'+host)))
  return reply.code(400).send({error:'invalid conference details or unsupported provider URL'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`INSERT INTO public.web_conferences(title,starts_at,ends_at,provider,join_url,visibility,created_by)
   VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,title,starts_at,ends_at,provider,visibility`,
   [b.title!.trim(),new Date(s).toISOString(),new Date(e).toISOString(),b.provider??parsed!.hostname,parsed!.toString(),b.visibility??'members',id])
  return reply.code(201).send({conference:r.rows[0]})
 })
})
app.patch('/api/admin/forum/:kind/:id',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const {kind,id}=request.params as {kind:string;id:string},b=request.body as {status?:string}
 if(!['posts','replies'].includes(kind)||!/^([0-9a-f-]{36})$/i.test(id)||!['published','hidden','removed'].includes(b.status??''))
  return reply.code(400).send({error:'invalid moderation request'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const table=kind==='posts'?'forum_posts':'forum_replies'
  const r=await db.query(`UPDATE public.${table} SET status=$2,updated_at=now() WHERE id=$1 RETURNING id,status,updated_at`,[id,b.status])
  if(!r.rows[0])return reply.code(404).send({error:'content not found'})
  return {content:r.rows[0]}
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
