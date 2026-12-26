import { registerProfileMedia, createProfileMediaStorage, type ProfileMediaStorage } from './profile-media.js'
import {openContact} from './privacy.js'
import {monthlyCertificateLedger,sampleCertificateEvents} from './certificate-ledger.js'
import { signProof } from './proof.js'
import { financialDraft,validFinanceMonth } from './finance.js'
import { archiveMode, archiveDraft, recordingUrl } from './meeting-archive.js'
import { createMeetingRecordingStorage, newRecordingKey, uploadDetails, type MeetingRecordingStorage, type RecordingTarget } from './meeting-recordings.js'
import { signatureImage, certificatePreviewDocument } from './certificate.js'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { registerCommunity } from './community.js'
import type { Pool } from 'pg'
import { normalizeConferenceUrl, canManageAdmin, canReadAdminPortal, sanitizeLogUrl, validateMonth, validateTicketInput, certificationIssuanceEnabled, approvedCertificationSigner } from './security.js'

export async function buildApp(pool: Pool, verifyAccessToken: (authorization?: string) => Promise<{ sub: string }>, env: NodeJS.ProcessEnv, issueProof=signProof, recordingStorage:MeetingRecordingStorage|null=createMeetingRecordingStorage(env), profileMediaStorage:ProfileMediaStorage|null=createProfileMediaStorage(env)) {
const app = Fastify({
  logger: {
    level: env.LOG_LEVEL ?? 'info',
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
const allowedOrigins = (env.APP_ORIGINS ?? '').split(',').map(v => v.trim()).filter(Boolean)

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

const withUserContext = registerCommunity(app, pool, verifyAccessToken, env.API_SURFACE === 'private',env)
registerProfileMedia(app,withUserContext,env,profileMediaStorage)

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
    // Verification decisions are append-only. Count each attested activity once,
    // using the latest attributed decision rather than every historical outcome.
    const verification = await client.query(`
      WITH latest_verification AS (
        SELECT DISTINCT ON (activity_id) activity_id,outcome
        FROM public.activity_verifications ORDER BY activity_id,created_at DESC,id DESC
      )
      SELECT count(*)::integer AS submitted,
        count(*) FILTER (WHERE v.outcome='confirmed')::integer AS confirmed,
        count(*) FILTER (WHERE v.outcome='partially_confirmed')::integer AS partial,
        count(*) FILTER (WHERE v.outcome='disputed')::integer AS disputed
      FROM public.activities a LEFT JOIN latest_verification v ON v.activity_id=a.id
      WHERE a.record_status='submitted' AND a.participant_attested_at IS NOT NULL
    `)
    const ticketCounts = await client.query(`
      SELECT status,count(*)::integer AS count FROM public.site_tickets GROUP BY status
    `)
    const adminEmail = env.SITE_ADMIN_EMAIL ?? null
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

// A volunteer may download the fixed sample regardless of hours, but may only
// retrieve their own current issued certificate or a conspicuously unsigned test preview.
app.get('/api/certifications/example', async () => ({
  document: certificatePreviewDocument('Example Volunteer (fictitious)', '2026-01', 750, true,sampleCertificateEvents),
  kind: 'sample',
}))

app.get('/api/certifications/:month', async (request, reply) => {
  const user=request.user
  if(!user)return reply.code(401).send({error:'unauthorized'})
  const {month}=request.params as {month:string}
  if(!validateMonth(month))return reply.code(400).send({error:'invalid month'})
  return withUserContext(user.cognitoSub,user.displayName,async (client,userId) => {
    if(env.DEPLOYMENT_ENVIRONMENT==='test'){
      const row=await monthlyCertificateLedger(client,userId,month+'-01')
      if(!row || !Number.isInteger(row.total_minutes) || row.total_minutes<=0)
        return reply.code(409).send({error:'No reviewed, participant-attested hours in this month. Use the sample instead.'})
      if(!row.display_name?.trim() || row.display_name.trim().toLowerCase()==='new member')
        return reply.code(409).send({error:'Enter your self-reported name in your profile first.'})
      return {document:certificatePreviewDocument(row.display_name,month,row.total_minutes,false,row.activity_snapshot),kind:'test'}
    }
    if(env.DEPLOYMENT_ENVIRONMENT!=='production')
      return reply.code(409).send({error:'Certification retrieval is unavailable in this environment.'})
    const record=await client.query(`
      SELECT p.document FROM public.monthly_volunteer_certifications c
      JOIN public.certificate_proofs p ON p.certificate_id=c.id
      JOIN LATERAL app.certificate_status(c.id) s ON s.state='issued'
      WHERE c.participant_id=$1 AND c.reporting_month=$2::date AND c.status='issued'
    `,[userId,month+'-01'])
    if(!record.rows[0])return reply.code(404).send({error:'No current issued certificate for this month. A manager must review and issue your certificate.'})
    return {document:record.rows[0].document,kind:'issued'}
  })
})

app.route({method:['GET','POST'],url:'/api/admin/certifications/:month/:participantId',handler: async (request, reply) => {
  const user = request.user
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  const params = request.params as { month: string; participantId: string }
  if (!validateMonth(params.month) || !/^[0-9a-f-]{36}$/i.test(params.participantId)) {
    return reply.code(400).send({ error: 'invalid month or participant id' })
  }
  return withUserContext(user.cognitoSub, user.displayName, async (client) => {
    const access = await client.query<{role:string}>('SELECT role FROM public.member_roles WHERE user_id=app.current_user_id()')
    if (!access.rows.some(row => ['manager','admin'].includes(row.role))) return reply.code(403).send({error:'forbidden'})
    if (!certificationIssuanceEnabled(env)) return reply.code(409).send({error:'official certification issuance is disabled'})
    const setting = await client.query<{setting_value: unknown}>(
      "SELECT setting_value FROM public.organization_settings WHERE setting_key='monthly_certification_signer'")
    const signer = setting.rows[0]?.setting_value
    if (!approvedCertificationSigner(signer, env)) return reply.code(409).send({error:'authorized signature asset and pinned SHA-256 digest have not been verified; certification issuance is disabled'})
    if (signer.name !== 'CK Cameron' || signer.title !== 'Founder and Executive Director')
      return reply.code(409).send({error:'unexpected signer identity'})
    const image = await signatureImage(env.CERTIFICATION_SIGNATURE_FILE, signer.signature_sha256)
    if (!image) return reply.code(409).send({error:'signature file missing or digest mismatch'})
    if (request.method !== 'POST') {
      const existing=await client.query(`
        SELECT id,issued_at,total_minutes,activity_count,certification_statement,signer_name,signer_title
        FROM public.monthly_volunteer_certifications WHERE participant_id=$1 AND reporting_month=$2::date
        AND status='issued' AND signature_sha256=$3 AND signer_name=$4 AND signer_title=$5
        AND EXISTS (SELECT 1 FROM app.certificate_status(id) AS s WHERE s.state='issued')
      `,[params.participantId,params.month+'-01',signer.signature_sha256,signer.name,signer.title])
      const record=existing.rows[0]
      if(!record)return reply.code(404).send({error:'matching issued certificate not found'})
      const proof=await client.query('SELECT document FROM public.certificate_proofs WHERE certificate_id=$1',[record.id])
      if (!proof.rows[0]) return reply.code(409).send({error:'Legacy record has no signed document'})
      return {certification:record,document:proof.rows[0].document}
    }
    const monthStart = params.month + '-01'
    const row = await monthlyCertificateLedger(client,params.participantId,monthStart)
    if (!row) return reply.code(404).send({error:'participant not found'})
    if (!row.last_participant_attested_at || !Number.isInteger(row.total_minutes) || row.total_minutes <= 0)
      return reply.code(409).send({error:'no positive independently reviewed and participant-attested minutes in this reporting period'})
    const input=(request.body as {confirmedName?:unknown}|undefined)?.confirmedName
    const name=typeof input==='string'?input.trim():''
    if (!name || name.length>120 || name.toLowerCase()==='new member' || /[\p{Cc}\p{Cf}]/u.test(name) ||
        row.display_name.trim()!==name)
      return reply.code(409).send({error:'the participant’s self-reported profile name must match'})
    const hours = Math.floor(row.total_minutes/60), minutes = row.total_minutes%60
    const statement = `CommonWealth Collective affirms that ${name} volunteered with the organization for ${hours} hour${hours===1?"":"s"} and ${minutes} minute${minutes===1?"":"s"} during ${params.month}, as reflected in the participant-attested volunteer activity records reviewed and maintained by the organization. Only positively reviewed, participant-attested minutes are certified. Other logged time shown separately is excluded. Participant attestations and any separate third-party verifications are maintained as distinct records.`
    const declaration = 'The participant legally affirmed that the submitted activity descriptions, dates, periods, and durations represent volunteer work personally performed and are true and complete to the best of their knowledge.'
    const result = await client.query(`
      INSERT INTO public.monthly_volunteer_certifications
        (participant_id,reporting_month,total_minutes,activity_count,certification_statement,
         participant_declaration,activity_snapshot,participant_attested_at,signer_name,signer_title,signature_object_key,
         signature_sha256,issued_by)
      VALUES($1,$2::date,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,app.current_user_id())
      ON CONFLICT(participant_id,reporting_month) DO NOTHING
      RETURNING id,issued_at,total_minutes,activity_count,certification_statement,signer_name,signer_title
    `, [params.participantId,monthStart,row.total_minutes,row.activity_count,statement,declaration,
      JSON.stringify(row.activity_snapshot ?? []),row.last_participant_attested_at,signer.name,signer.title,signer.signature_object_key,signer.signature_sha256])
    if (!result.rows[0]) return reply.code(409).send({error:'a certification already exists for this participant and month'})
    const proof=await issueProof({...result.rows[0],activity_snapshot:row.activity_snapshot},params.month,image,env.CERTIFICATION_KEY_ARN)
    await client.query('INSERT INTO public.certificate_proofs(certificate_id,document,digest,signing_key) VALUES($1,$2,$3,$4)',
      [result.rows[0].id,proof.document,proof.digest,proof.key])
    reply.code(201)
    return {certification:result.rows[0],activitySnapshot:row.activity_snapshot,document:proof.document}
  })
}})


/* Member-facing API. Every query runs with transaction-local RLS identity. */
app.post('/api/admin/activities/:activityId/verify',async(request,reply)=>{
 const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
 const {activityId}=request.params as {activityId:string},b=request.body as {outcome?:string;verified_minutes?:number|null;note?:string|null}
 const outcomes=['confirmed','partially_confirmed','unable_to_verify','disputed']
 if(!/^[0-9a-f-]{36}$/i.test(activityId)||!outcomes.includes(b.outcome??'')||
   (b.verified_minutes!=null&&(!Number.isInteger(b.verified_minutes)||b.verified_minutes<0||b.verified_minutes>1440))||(b.note??'').length>2000)
  return reply.code(400).send({error:'invalid verification record'})
 return withUserContext(u.cognitoSub,u.displayName,async(c,id,roles)=>{
  if(!roles.some(r=>['reviewer','manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const a=await c.query<{participant_id:string;duration_minutes:number}>('SELECT participant_id,duration_minutes FROM public.activities WHERE id=$1 AND record_status=\'submitted\' AND participant_attested_at IS NOT NULL AND ended_at<=now()',[activityId])
  if(!a.rows[0])return reply.code(404).send({error:'activity not found'})
  if(a.rows[0].participant_id===id)return reply.code(403).send({error:'self-verification is prohibited'})
  if(b.outcome==='partially_confirmed' && (!b.verified_minutes || b.verified_minutes>=a.rows[0].duration_minutes))return reply.code(400).send({error:'partial approval requires a positive duration below reported minutes'})
  if(b.outcome==='confirmed' && b.verified_minutes!=null && b.verified_minutes!==a.rows[0].duration_minutes)return reply.code(400).send({error:'use partial approval for reduced duration'})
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
  for(let i=0;i<rows.rows.length;i+=8)
    await Promise.all(rows.rows.slice(i,i+8).map(row=>openContact(row.id,row,env)))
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

// Only separately prepared and published records are publicly visible.
const archiveId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const archiveFields='id,meeting_date,title,agenda,minutes,transcript,recording_url,is_test,state,published_at,updated_at'
app.get('/api/public/meeting-archive',async(request,reply)=>{
 const mode=archiveMode(env)
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 const q=request.query as {page?:string}
 const page=Number(q.page??'1')
 if(!Number.isSafeInteger(page)||page<1||page>10000)return reply.code(400).send({error:'invalid page'})
 const result=await pool.query(`SELECT id,meeting_date,title,agenda,(recording_url IS NOT NULL OR EXISTS(SELECT 1 FROM public.meeting_archive_recordings r WHERE r.archive_id=a.id AND r.version_id IS NOT NULL)) AS has_recording,is_test
 FROM public.meeting_archive a WHERE state='published' AND is_test=$1 ORDER BY meeting_date DESC,id DESC LIMIT 4 OFFSET $2`,[mode,(page-1)*3])
 return {meetings:result.rows.slice(0,3),hasMore:result.rows.length>3}
})
app.get('/api/public/meeting-archive/:id',async(request,reply)=>{
 const mode=archiveMode(env),{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 const result=await pool.query(`SELECT id,meeting_date,title,agenda,minutes,transcript,recording_url,is_test,published_at
 FROM public.meeting_archive WHERE id=$1 AND state='published' AND is_test=$2`,[id,mode])
 const row=result.rows[0]
 if(!row)return reply.code(404).send({error:'not found'})
 const uploaded=await pool.query('SELECT 1 FROM public.meeting_archive_recordings WHERE archive_id=$1 AND version_id IS NOT NULL',[id])
 return {meeting:{...row,managed_recording_available:!!recordingStorage&&uploaded.rows.length>0,recording_url:recordingUrl(row.recording_url,env.MEETING_ARCHIVE_RECORDING_BASE_URL)}}
})

// Managed media grants target one generated object key and expire. No URL or
// credential is stored in SQL, and public retrieval pins the reviewed version.
app.post('/api/admin/meeting-archive/:id/recording/upload',async(request,reply)=>{
 const {id}=request.params as {id:string},mode=archiveMode(env),u=request.user!
 if(mode===null||!recordingStorage)return reply.code(503).send({error:'Managed recording uploads are not configured.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 const upload=uploadDetails(request.body,mode)
 if(!upload)return reply.code(400).send({error:'Select an approved audio/video file (maximum 500 MiB); test files must be fictional.'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const archive=await db.query('SELECT state,recording_url FROM public.meeting_archive WHERE id=$1 AND is_test=$2 FOR UPDATE',[id,mode])
  if(archive.rows[0]?.state!=='draft'||archive.rows[0].recording_url)
   return reply.code(409).send({error:'Save a draft with no external recording link first.'})
  const target:RecordingTarget={...upload,storage_key:newRecordingKey(mode),version_id:null}
  let signed
  try{signed=await recordingStorage.upload(target)}catch{return reply.code(503).send({error:'Recording upload authorization unavailable.'})}
  await db.query(`INSERT INTO public.meeting_archive_recordings(archive_id,storage_key,content_type,size_bytes)
   VALUES($1,$2,$3,$4) ON CONFLICT(archive_id) DO UPDATE SET storage_key=excluded.storage_key,content_type=excluded.content_type,
   size_bytes=excluded.size_bytes,version_id=NULL,verified_at=NULL,upload_requested_at=now()`,
   [id,target.storage_key,target.content_type,target.size_bytes])
  return signed
 })
})
app.post('/api/admin/meeting-archive/:id/recording/complete',async(request,reply)=>{
 const {id}=request.params as {id:string},mode=archiveMode(env),u=request.user!
 if(mode===null||!recordingStorage)return reply.code(503).send({error:'Managed recording uploads are not configured.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const archive=await db.query('SELECT state FROM public.meeting_archive WHERE id=$1 AND is_test=$2 FOR UPDATE',[id,mode])
  if(archive.rows[0]?.state!=='draft')return reply.code(409).send({error:'No editable draft found.'})
  const result=await db.query<RecordingTarget>('SELECT storage_key,content_type,size_bytes,version_id FROM public.meeting_archive_recordings WHERE archive_id=$1',[id])
  const target=result.rows[0]
  if(!target)return reply.code(409).send({error:'No recording upload authorized.'})
  let version
  try{version=await recordingStorage.verify(target)}catch{return reply.code(409).send({error:'Upload not yet available or its metadata/encryption/version does not match.'})}
  if(!version||version==='null'||version.length>1024||(target.version_id&&version!==target.version_id))
   return reply.code(409).send({error:'A matching immutable object version is required.'})
  await db.query('UPDATE public.meeting_archive_recordings SET version_id=$2,verified_at=now() WHERE archive_id=$1',[id,version])
  return {verified:true}
 })
})
app.post('/api/admin/meeting-archive/:id/recording/discard',async(request,reply)=>{
 const {id}=request.params as {id:string},mode=archiveMode(env),u=request.user!
 if(mode===null)return reply.code(503).send({error:'Meeting archive unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const r=await db.query('SELECT state FROM public.meeting_archive WHERE id=$1 AND is_test=$2 FOR UPDATE',[id,mode])
  if(r.rows[0]?.state!=='draft')return reply.code(409).send({error:'Save an editable draft first.'})
  await db.query('DELETE FROM public.meeting_archive_recordings WHERE archive_id=$1',[id])
  return {discarded:true}
 })
})
app.get('/api/admin/meeting-archive/:id/recording',async(request,reply)=>{
 const {id}=request.params as {id:string},mode=archiveMode(env),u=request.user!
 if(mode===null||!recordingStorage)return reply.code(503).send({error:'Managed recording downloads are not configured.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canReadAdminPortal(roles))return reply.code(403).send({error:'forbidden'})
  const r=await db.query<RecordingTarget>(`SELECT r.storage_key,r.content_type,r.size_bytes,r.version_id FROM public.meeting_archive_recordings r
  JOIN public.meeting_archive a ON a.id=r.archive_id WHERE a.id=$1 AND a.is_test=$2 AND r.version_id IS NOT NULL`,[id,mode])
  if(!r.rows[0])return reply.code(404).send({error:'No verified recording found.'})
  try{return await recordingStorage.download(r.rows[0])}catch{return reply.code(503).send({error:'Recording link unavailable.'})}
 })
})
app.get('/api/public/meeting-archive/:id/recording',async(request,reply)=>{
 const {id}=request.params as {id:string},mode=archiveMode(env)
 if(mode===null||!recordingStorage)return reply.code(404).send({error:'not found'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 const r=await pool.query<RecordingTarget>(`SELECT r.storage_key,r.content_type,r.size_bytes,r.version_id FROM public.meeting_archive_recordings r
  JOIN public.meeting_archive a ON a.id=r.archive_id WHERE a.id=$1 AND a.is_test=$2 AND a.state='published' AND r.version_id IS NOT NULL`,[id,mode])
 if(!r.rows[0])return reply.code(404).send({error:'not found'})
 try{return await recordingStorage.download(r.rows[0])}catch{return reply.code(503).send({error:'Recording link unavailable.'})}
})

app.get('/api/admin/meeting-archive',async(request,reply)=>{
 const u=request.user!,mode=archiveMode(env)
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canReadAdminPortal(roles))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`SELECT id,meeting_date,title,state,is_test,updated_at FROM public.meeting_archive WHERE is_test=$1 ORDER BY meeting_date DESC,id DESC LIMIT 200`,[mode])
  return {meetings:r.rows,recordingBase:env.MEETING_ARCHIVE_RECORDING_BASE_URL??null,uploadsEnabled:!!recordingStorage}
 })
})
app.get('/api/admin/meeting-archive/:id',async(request,reply)=>{
 const u=request.user!,mode=archiveMode(env),{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canReadAdminPortal(roles))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`SELECT ${archiveFields} FROM public.meeting_archive WHERE id=$1 AND is_test=$2`,[id,mode])
  if(!r.rows[0])return reply.code(404).send({error:'not found'})
  const media=await db.query('SELECT content_type,size_bytes,verified_at FROM public.meeting_archive_recordings WHERE archive_id=$1',[id])
  return {meeting:{...r.rows[0],managed_recording:media.rows[0]??null}}
 })
})
app.post('/api/admin/meeting-archive',async(request,reply)=>{
 const u=request.user!,mode=archiveMode(env)
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const b=archiveDraft(request.body,mode,env.MEETING_ARCHIVE_RECORDING_BASE_URL)
  if(!b)return reply.code(400).send({error:'Invalid archive draft or recording URL. Test records must be fictional.'})
  const r=await db.query(`INSERT INTO public.meeting_archive(meeting_date,title,agenda,minutes,transcript,recording_url,is_test,created_by)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,state`,[b.meeting_date,b.title,b.agenda,b.minutes,b.transcript,b.recording_url,mode,actor])
  return reply.code(201).send({meeting:r.rows[0]})
 })
})
app.patch('/api/admin/meeting-archive/:id',async(request,reply)=>{
 const u=request.user!,mode=archiveMode(env),{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const b=archiveDraft(request.body,mode,env.MEETING_ARCHIVE_RECORDING_BASE_URL)
  if(!b)return reply.code(400).send({error:'Invalid archive draft or recording URL. Test records must be fictional.'})
  const locked=await db.query('SELECT state FROM public.meeting_archive WHERE id=$1 AND is_test=$2 FOR UPDATE',[id,mode])
  if(!locked.rows[0]||locked.rows[0].state==='published')return reply.code(409).send({error:'Archive not found or already published; retract before editing.'})
  if(b.recording_url){
   const upload=await db.query('SELECT 1 FROM public.meeting_archive_recordings WHERE archive_id=$1',[id])
   if(upload.rows.length)return reply.code(409).send({error:'Discard the managed recording before setting an external link.'})
  }
  const r=await db.query(`UPDATE public.meeting_archive SET meeting_date=$2,title=$3,agenda=$4,minutes=$5,transcript=$6,recording_url=$7,
   state='draft',updated_at=now(),published_at=NULL,published_by=NULL,retracted_at=NULL WHERE id=$1 AND is_test=$8 AND state<>'published' RETURNING id,state`,
   [id,b.meeting_date,b.title,b.agenda,b.minutes,b.transcript,b.recording_url,mode])
  return r.rows[0]?{meeting:r.rows[0]}:reply.code(409).send({error:'Archive not found or already published; retract before editing.'})
 })
})
app.post('/api/admin/meeting-archive/:id/publish',async(request,reply)=>{
 const u=request.user!,mode=archiveMode(env),{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const b=request.body as {reviewed?:unknown;consentCleared?:unknown;synthetic?:unknown;recordingChecked?:unknown}|undefined
  if(b?.reviewed!==true||b?.consentCleared!==true||(mode&&b?.synthetic!==true))
   return reply.code(400).send({error:'Explicit review, publication consent and (in test) fictional content are required.'})
  const r=await db.query('SELECT state,agenda,minutes,transcript,recording_url FROM public.meeting_archive WHERE id=$1 AND is_test=$2 FOR UPDATE',[id,mode])
  const row=r.rows[0]
  if(!row||row.state!=='draft'||!row.agenda.trim()||!row.minutes.trim()||!row.transcript.trim()||
   (row.recording_url&&(!recordingUrl(row.recording_url,env.MEETING_ARCHIVE_RECORDING_BASE_URL)||b.recordingChecked!==true)))
   return reply.code(409).send({error:'Draft must include reviewed minutes and transcript; any recording must be an approved, checked media link.'})
  const files=await db.query<RecordingTarget>('SELECT storage_key,content_type,size_bytes,version_id FROM public.meeting_archive_recordings WHERE archive_id=$1',[id])
  if(files.rows[0]){
   const file=files.rows[0]
   if(row.recording_url||!recordingStorage||!file.version_id||b.recordingChecked!==true)
    return reply.code(409).send({error:'Managed recording must be verified and reviewed before publication.'})
   try{if(await recordingStorage.verify(file)!==file.version_id)throw Error('Version changed')}
   catch{return reply.code(409).send({error:'Managed recording is not verified or available.'})}
  }
  const updated=await db.query("UPDATE public.meeting_archive SET state='published',published_at=now(),published_by=$2,updated_at=now() WHERE id=$1 RETURNING id,state",[id,actor])
  return {meeting:updated.rows[0]}
 })
})
app.post('/api/admin/meeting-archive/:id/retract',async(request,reply)=>{
 const u=request.user!,mode=archiveMode(env),{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Meeting archive is unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const r=await db.query("UPDATE public.meeting_archive SET state='retracted',retracted_at=now(),updated_at=now() WHERE id=$1 AND is_test=$2 AND state='published' RETURNING id,state",[id,mode])
  return r.rows[0]?{meeting:r.rows[0]}:reply.code(409).send({error:'No published record found.'})
 })
})

// Published cash accounting, exact cents returned as decimal strings (no floating point).
const financeFields='id,transaction_date::text,kind,amount_cents::text,category,source_label,description,is_test'
app.get('/api/public/finance',async(request,reply)=>{
 const mode=archiveMode(env)
 if(mode===null)return reply.code(503).send({error:'Financial records unavailable.'})
 const q=request.query as {month?:string;page?:string},page=Number(q.page??'1')
 if((q.month!==undefined&&!validFinanceMonth(q.month))||!Number.isSafeInteger(page)||page<1||page>100000)return reply.code(400).send({error:'Invalid month or page.'})
 // A single MVCC snapshot keeps totals and page contents consistent.
 const result=await pool.query(`WITH monthly AS (
 SELECT to_char(transaction_date,'YYYY-MM') AS month,
 COALESCE(sum(amount_cents) FILTER(WHERE kind='funding'),0)::text AS funding_cents,
 COALESCE(sum(amount_cents) FILTER(WHERE kind='expense'),0)::text AS expense_cents,
 count(*) FILTER(WHERE kind='funding')::text AS funding_count,
 count(*) FILTER(WHERE kind='expense')::text AS expense_count
 FROM public.financial_entries WHERE is_test=$1 AND state='published' GROUP BY 1
 ), selected AS (SELECT COALESCE($2::text,max(month)) AS month FROM monthly),
 items AS (SELECT ${financeFields} FROM public.financial_entries,selected
 WHERE is_test=$1 AND state='published' AND transaction_date >= (selected.month||'-01')::date
 AND transaction_date < ((selected.month||'-01')::date+interval '1 month') ORDER BY transaction_date DESC,id DESC LIMIT 5 OFFSET $3)
 SELECT (SELECT coalesce(jsonb_agg(monthly ORDER BY month DESC),'[]'::jsonb) FROM monthly) AS months,
 (SELECT month FROM selected) AS month,
 (SELECT coalesce(jsonb_agg(items ORDER BY transaction_date DESC,id DESC),'[]'::jsonb) FROM items) AS entries`,[mode,q.month??null,(page-1)*4])
 const row=result.rows[0],rows=row.entries
 return {months:row.months,month:row.month,entries:rows.slice(0,4),hasMore:rows.length>4,is_test:mode,currency:'USD'}
})
const financeAdminFields=financeFields+',state,updated_at::text,published_at::text'
app.get('/api/admin/finance',async(request,reply)=>{
 const mode=archiveMode(env),u=request.user!,q=request.query as {page?:string;month?:string},page=Number(q.page??'1')
 if(mode===null)return reply.code(503).send({error:'Financial records unavailable.'})
 if((q.month!==undefined&&!validFinanceMonth(q.month))||!Number.isSafeInteger(page)||page<1||page>100000)return reply.code(400).send({error:'Invalid month or page.'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canReadAdminPortal(roles))return reply.code(403).send({error:'forbidden'})
  const rows=(await db.query(`SELECT ${financeAdminFields} FROM public.financial_entries WHERE is_test=$1
   AND ($2::text IS NULL OR (transaction_date>=($2||'-01')::date AND transaction_date<(($2||'-01')::date+interval '1 month')))
   ORDER BY transaction_date DESC,id DESC LIMIT 101 OFFSET $3`,[mode,q.month??null,(page-1)*100])).rows
  return {entries:rows.slice(0,100),hasMore:rows.length>100,is_test:mode}
 })
})
app.post('/api/admin/finance',async(request,reply)=>{
 const mode=archiveMode(env),u=request.user!
 if(mode===null)return reply.code(503).send({error:'Financial records unavailable.'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const b=financialDraft(request.body,mode)
  if(!b)return reply.code(400).send({error:'Invalid financial draft or non-fictional test record.'})
  const r=await db.query(`INSERT INTO public.financial_entries(transaction_date,kind,amount_cents,category,source_label,description,is_test,created_by)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${financeAdminFields}`,[b.transaction_date,b.kind,b.amount_cents,b.category,b.source_label,b.description,mode,actor])
  return reply.code(201).send({entry:r.rows[0]})
 })
})
app.patch('/api/admin/finance/:id',async(request,reply)=>{
 const mode=archiveMode(env),u=request.user!,{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Financial records unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const b=financialDraft(request.body,mode)
  if(!b)return reply.code(400).send({error:'Invalid financial draft or non-fictional test record.'})
  const r=await db.query(`UPDATE public.financial_entries SET transaction_date=$2,kind=$3,amount_cents=$4,category=$5,source_label=$6,description=$7,
   state='draft',updated_at=now(),published_at=NULL,published_by=NULL,retracted_at=NULL WHERE id=$1 AND is_test=$8 AND state<>'published' RETURNING ${financeAdminFields}`,
   [id,b.transaction_date,b.kind,b.amount_cents,b.category,b.source_label,b.description,mode])
  return r.rows[0]?{entry:r.rows[0]}:reply.code(409).send({error:'Retract the published entry before editing.'})
 })
})
app.post('/api/admin/finance/:id/publish',async(request,reply)=>{
 const mode=archiveMode(env),u=request.user!,{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Financial records unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const b=request.body as {reviewed?:unknown;consentCleared?:unknown;synthetic?:unknown;updated_at?:unknown}|undefined
  if(b?.reviewed!==true||b?.consentCleared!==true||(mode&&b?.synthetic!==true)||typeof b.updated_at!=='string')
   return reply.code(400).send({error:'Review and privacy consent, including the saved version, are required.'})
  const r=await db.query(`UPDATE public.financial_entries SET state='published',published_at=now(),published_by=$2,updated_at=now()
   WHERE id=$1 AND is_test=$3 AND state='draft' AND updated_at::text=$4 RETURNING ${financeAdminFields}`,[id,actor,mode,b.updated_at])
  return r.rows[0]?{entry:r.rows[0]}:reply.code(409).send({error:'Draft changed or unavailable; reload and review again.'})
 })
})
app.post('/api/admin/finance/:id/retract',async(request,reply)=>{
 const mode=archiveMode(env),u=request.user!,{id}=request.params as {id:string}
 if(mode===null)return reply.code(503).send({error:'Financial records unavailable.'})
 if(!archiveId.test(id))return reply.code(404).send({error:'not found'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,_actor,roles)=>{
  if(!canManageAdmin(roles))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`UPDATE public.financial_entries SET state='retracted',retracted_at=now(),updated_at=now()
   WHERE id=$1 AND is_test=$2 AND state='published' RETURNING ${financeAdminFields}`,[id,mode])
  return r.rows[0]?{entry:r.rows[0]}:reply.code(409).send({error:'No published record found.'})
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
 const normalized = normalizeConferenceUrl(b.join_url)
 if((b.title??'').trim().length<1||(b.title??'').length>180||!Number.isFinite(s)||!Number.isFinite(e)||e<=s||
   !['members','directors','manager'].includes(b.visibility??'members')||!normalized)
  return reply.code(400).send({error:'invalid conference details or unsupported provider URL'})
 return withUserContext(u.cognitoSub,u.displayName,async(db,id,roles)=>{
  if(!roles.some(r=>['manager','admin'].includes(r)))return reply.code(403).send({error:'forbidden'})
  const r=await db.query(`INSERT INTO public.web_conferences(title,starts_at,ends_at,provider,join_url,visibility,created_by)
   VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,title,starts_at,ends_at,provider,visibility`,
   [b.title!.trim(),new Date(s).toISOString(),new Date(e).toISOString(),new URL(normalized!).hostname,normalized,b.visibility??'members',id])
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

return app
}
