import {exchangeInput,exchangeKinds} from './skill-exchange.js'
import {openContact,seal} from './privacy.js'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { normalizeConferenceUrl, validateParticipantDeclaration } from './security.js'

declare module 'fastify' {
  interface FastifyRequest {
    user?: { cognitoSub: string; displayName: string }
  }
}

export const agreementVersion = '2026-12-26-v5'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const publicReads = new Set(['/api/public/certificates/:id','/api/public/certificate-keys','/health/live', '/health/ready', '/api/public/events', '/api/public/announcements', '/api/public/organizations','/api/public/finance','/api/public/meeting-archive','/api/public/meeting-archive/:id','/api/public/meeting-archive/:id/recording'])

export function registerCommunity(
  app: FastifyInstance,
  pool: Pool,
  verifyAccessToken: (authorization?: string) => Promise<{ sub: string }>,
  privateSurface = false,
  env:NodeJS.ProcessEnv = process.env,
) {
  // Match the registered route, never a prefix of an untrusted URL.
  app.addHook('preHandler', async (request, reply) => {
    const route = request.routeOptions.url ?? ''
    reply.header('Cache-Control', 'no-store')
    if (!privateSurface && (route === '/api/admin' || route.startsWith('/api/admin/'))) return reply.code(404).send({error:'not found'})
    if ((request.method === 'GET' || request.method === 'HEAD') &&
        publicReads.has(request.routeOptions.url ?? '')) return
    try {
      const claims = await verifyAccessToken(request.headers.authorization)
      request.user = { cognitoSub: claims.sub, displayName: 'New member' }
    } catch {
      return reply.code(401).send({ error: 'unauthorized' })
    }
    // Direct Cognito signUp is not controlled by this service. Require durable
    // acknowledgment for authenticated public application mutations instead.
    if (!privateSurface && !['GET','HEAD','OPTIONS'].includes(request.method) && route !== '/api/agreements') {
      const u=request.user!
      const accepted=await withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
        const r=await c.query('SELECT 1 FROM public.user_agreements WHERE user_id=$1 AND agreement_version=$2',[id,agreementVersion])
        return Boolean(r.rows.length)
      })
      if(!accepted)return reply.code(428).send({error:'Accept the current Terms of Use, Privacy Policy and User Agreement before continuing.'})
    }
  })

  app.get('/api/agreements',async(request)=>{
    const u=request.user!
    return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
      const r=await c.query('SELECT accepted_at FROM public.user_agreements WHERE user_id=$1 AND agreement_version=$2',[id,agreementVersion])
      return {version:agreementVersion,accepted:Boolean(r.rows.length)}
    })
  })
  app.post('/api/agreements',async(request,reply)=>{
    const u=request.user!, b=request.body as {version?:unknown;accepted?:unknown;eligibilityAttested?:unknown;riskAcknowledged?:unknown}|undefined
    if (b?.version!==agreementVersion || b?.accepted!==true || b?.eligibilityAttested!==true || b?.riskAcknowledged!==true) return reply.code(400).send({error:'Explicit acceptance, affirmation of age and residency eligibility, and acknowledgment of the volunteer safety and task-boundary rules are required.'})
    return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
      await c.query('INSERT INTO public.user_agreements(user_id,agreement_version) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,agreementVersion])
      return {version:agreementVersion,accepted:true}
    })
  })

  app.get('/api/public/certificate-keys', async () => {
    const keys=JSON.parse(env.CERTIFICATION_PUBLIC_KEYS_JSON??'[]')
    return {keys:keys.map((k:{id:string;spki:string})=>({id:k.id,spki:k.spki,algorithm:'ML-DSA-87'}))}
  })
  app.get('/api/public/certificates/:id', async (req,reply)=>{
    const {id}=req.params as {id:string}
    if(!uuid.test(id))return reply.code(404).send()
    if(env.CERTIFICATE_STATUS_ENABLED!=="true")return reply.code(404).send()
    const status=await pool.query('SELECT * FROM app.certificate_status($1)',[id])
    return status.rows[0]??reply.code(404).send()
  })
  app.post('/api/admin/certificates/:id/revoke',async(req,reply)=>{
    const {id}=req.params as {id:string}
    if(!uuid.test(id))return reply.code(400).send()
    return withUserContext(req.user!.cognitoSub,req.user!.displayName,async(client,_id,roles)=>{
      if(!roles.some(role=>role==='admin'||role==='manager'))return reply.code(403).send()
      const x=await client.query('INSERT INTO public.certificate_revocations(certificate_id) SELECT certificate_id FROM public.certificate_proofs WHERE certificate_id=$1 ON CONFLICT DO NOTHING RETURNING certificate_id',[id])
      if(!x.rows.length)return reply.code(409).send({error:'Missing or already revoked'})
      return {state:'revoked'}
    })
  })

  app.get('/api/public/announcements', async () => {
    const result = await pool.query(`
      SELECT id,title,body,publish_at FROM public.announcements
      WHERE published AND (publish_at IS NULL OR publish_at <= now())
        AND (expires_at IS NULL OR expires_at > now())
      ORDER BY COALESCE(publish_at,created_at) DESC,id LIMIT 5`)
    return { announcements: result.rows }
  })

  app.get('/api/public/events', async () => {
    const fields = 'id,title,description,starts_at,ends_at,location_label,status'
    const [upcoming, past] = await Promise.all([
      pool.query(`SELECT ${fields} FROM public.events WHERE visibility='public'
        AND status='published' AND ends_at > now() ORDER BY starts_at,id LIMIT 100`),
      pool.query(`SELECT ${fields} FROM public.events WHERE visibility='public'
        AND status='completed' ORDER BY starts_at DESC,id LIMIT 100`),
    ])
    return { upcoming: upcoming.rows, past: past.rows }
  })

  app.get('/api/public/organizations', async () => {
    const result = await pool.query('SELECT id,name,description,website_url FROM public.organizations WHERE is_active ORDER BY name,id LIMIT 250')
    return { organizations: result.rows }
  })

  // Links and governance notes never appear in anonymous public feeds.
  // Explicit role checks complement the database's transaction-local RLS.
  app.get('/api/member/meetings', async (request, reply) => {
    const user = request.user!
    const result = await withUserContext(user.cognitoSub, user.displayName, async (client, _id, roles) => {
      if (!roles.includes('member')) return null
      const conferences = await client.query<{
        id: string; title: string; starts_at: string; ends_at: string; provider: string; join_url: string
      }>(`
        SELECT id,title,starts_at,ends_at,provider,join_url FROM public.web_conferences
        WHERE visibility='members' AND ends_at > now()
        ORDER BY starts_at,id LIMIT 30`)
      const notes = await client.query(`
        SELECT id,title,notes_markdown,published_at FROM public.meeting_notes
        WHERE visibility='members' AND published_at IS NOT NULL AND published_at <= now()
        ORDER BY published_at DESC,id LIMIT 30`)
      return {
        conferences: conferences.rows.flatMap(row => {
          const join_url = normalizeConferenceUrl(row.join_url)
          return join_url ? [{ ...row, join_url }] : []
        }),
        notes: notes.rows,
      }
    })
    return result ?? reply.code(403).send({ error: 'Membership required.' })
  })

  app.get('/api/organizations', async request => {
    const user = request.user!
    return withUserContext(user.cognitoSub, user.displayName, async (client, id) => {
      const result = await client.query(`
        SELECT o.id,o.name,link.user_id IS NOT NULL AS linked
        FROM public.organizations o LEFT JOIN public.volunteer_organizations link
          ON o.id=link.organization_id AND link.user_id=$1
        WHERE o.is_active ORDER BY o.name,o.id`, [id])
      return { organizations: result.rows }
    })
  })

  app.put<{ Params: { id: string } }>('/api/organizations/:id', async (request, reply) => {
    const organization = request.params.id
    if (!uuid.test(organization)) return reply.code(400).send({ error: 'Invalid organization.' })
    const user = request.user!
    const found = await withUserContext(user.cognitoSub, user.displayName, async (client, id) => {
      const active = await client.query('SELECT id FROM public.organizations WHERE id=$1 AND is_active', [organization])
      if (!active.rows.length) return false
      await client.query(`
        INSERT INTO public.volunteer_organizations(user_id,organization_id,relationship,public_listing)
        VALUES ($1,$2,'volunteer',false) ON CONFLICT (user_id,organization_id) DO NOTHING`, [id, organization])
      return true
    })
    if (!found) return reply.code(404).send({ error: 'Organization unavailable.' })
    return { ok: true }
  })

  // Keep the exchange feed bounded for phones. RLS is evaluated on every
  // joined row, so neither filters nor a client-provided category reveal
  // governance posts to volunteers who cannot see those categories.
  app.get('/api/forum', async (request, reply) => {
    const user=request.user!,q=request.query as {page?:string;kind?:string;category?:string;q?:string;open?:string}
    const page=Number(q.page??'1')
    if(!Number.isSafeInteger(page)||page<1||page>10000||(q.kind&&!exchangeKinds.includes(q.kind as typeof exchangeKinds[number]))||
      (q.category&&!uuid.test(q.category))||(q.q!==undefined&&(typeof q.q!=='string'||q.q.length>120))||(q.open!==undefined&&!['true','false'].includes(q.open)))return reply.code(400).send({error:'Invalid exchange filter.'})
    return withUserContext(user.cognitoSub,user.displayName,async(c,id,roles)=>{
      const categories=await c.query('SELECT id,slug,name,description FROM public.forum_categories WHERE NOT is_locked ORDER BY sort_order,id')
      const posts=await c.query(`SELECT p.id,title,body,p.created_at,p.category_id,exchange_kind,organization_label,organization_id,skill_role,location_label,activity_date::text,closed_at,
      (author_id=$1 AND NOT fc.is_locked AND ($7::boolean OR fc.slug IN ('events','help-needed','skills-offered'))) AS owned
      FROM public.forum_posts p JOIN public.forum_categories fc ON fc.id=p.category_id WHERE p.status='published'
      AND ($2::text IS NULL OR exchange_kind=$2) AND ($3::uuid IS NULL OR p.category_id=$3)
      AND ($4::text IS NULL OR strpos(lower(concat_ws(' ',title,body,skill_role,location_label,organization_label)),lower($4))>0)
      AND ($5::boolean IS NOT TRUE OR closed_at IS NULL) ORDER BY p.created_at DESC,p.id DESC LIMIT 4 OFFSET $6`,
      [id,q.kind||null,q.category||null,q.q?.trim()||null,q.open==='true',(page-1)*3,roles.includes('member')])
      const linked=await c.query(`SELECT o.id,o.name FROM public.organizations o JOIN public.volunteer_organizations l ON l.organization_id=o.id
      WHERE l.user_id=$1 AND o.is_active ORDER BY o.name,o.id`,[id])
      return {categories:categories.rows,posts:posts.rows.slice(0,3),hasMore:posts.rows.length>3,organizations:linked.rows}
    })
  })

  // Only return the opted-in card of an author of a visible published
  // post/reply. No arbitrary user lookup or app_users RLS change.
  app.get<{Params:{postId:string}}>('/api/forum/:postId/author-profile',async(request,reply)=>{
    const {postId}=request.params, user=request.user!
    const query=request.query as {reply?:unknown}
    if(!uuid.test(postId)||(query.reply!==undefined&&(typeof query.reply!=='string'||!uuid.test(query.reply))))return reply.code(404).send({error:'Profile unavailable.'})
    return withUserContext(user.cognitoSub,user.displayName,async(c,_id,roles)=>{
      const result=await c.query(`SELECT v.forum_display_name AS display_name,v.biography,v.interests,v.skills_offered
       FROM public.forum_posts p JOIN public.forum_categories fc ON fc.id=p.category_id
       LEFT JOIN public.forum_replies r ON r.post_id=p.id AND r.id=$2::uuid AND r.status='published'
       JOIN public.volunteer_profiles v ON v.user_id=CASE WHEN $2::uuid IS NULL THEN p.author_id ELSE r.author_id END
       WHERE p.id=$1 AND p.status='published' AND v.forum_consent_at IS NOT NULL
       AND (v.profile_visibility='public' OR (v.profile_visibility='members' AND $3::boolean))`,
       [postId,query.reply??null,roles.includes('member')])
      return result.rows[0]?{profile:result.rows[0]}:reply.code(404).send({error:'No shared author profile is available.'})
    })
  })

  app.post('/api/forum',async(request,reply)=>{
    const input=exchangeInput(request.body),b=request.body as {category_id?:unknown}|undefined,user=request.user!
    if(!input||typeof b?.category_id!=='string'||!uuid.test(b.category_id))return reply.code(400).send({error:'Check the topic and exchange fields.'})
    return withUserContext(user.cognitoSub,user.displayName,async(c,id,roles)=>{
      let label=input.label
      if(input.organization){
        const r=await c.query(`SELECT o.name FROM public.organizations o JOIN public.volunteer_organizations l ON l.organization_id=o.id
        WHERE l.user_id=$1 AND o.id=$2 AND o.is_active`,[id,input.organization])
        if(!r.rows.length)return reply.code(400).send({error:'Choose an active organization linked to your account, or enter a self-reported organization name.'})
        label=r.rows[0].name
      }
      const r=await c.query(`INSERT INTO public.forum_posts(category_id,author_id,title,body,exchange_kind,organization_label,organization_id,skill_role,location_label,activity_date)
       SELECT id,$2,$3,$4,$6,$7,$8,$9,$10,$11 FROM public.forum_categories
       WHERE id=$1 AND NOT is_locked AND ($5::boolean OR slug IN ('events','help-needed','skills-offered')) AND ($12::text IS NULL OR slug=$12) RETURNING id`,
       [b.category_id,id,input.title,input.body,roles.includes('member'),input.kind,label,input.organization,input.role,input.location,input.date,input.slug])
      return r.rows[0]?reply.code(201).send({post:r.rows[0]}):reply.code(404).send({error:'Topic unavailable.'})
    })
  })
  // Owner can edit or close/reopen only a visible, published post, never moderation status or category.
  app.put<{Params:{postId:string}}>('/api/forum/:postId',async(request,reply)=>{
    const {postId}=request.params,user=request.user!,b=request.body as {closed?:unknown;title?:unknown;body?:unknown}|undefined
    if(!uuid.test(postId)||!b)return reply.code(400).send({error:'Invalid post.'})
    const closing=typeof b.closed==='boolean'
    if(!closing&&(typeof b.title!=='string'||!b.title.trim()||b.title.length>180||typeof b.body!=='string'||!b.body.trim()||b.body.length>12000||b.title.includes('\0')||b.body.includes('\0')))return reply.code(400).send({error:'Invalid edit.'})
    return withUserContext(user.cognitoSub,user.displayName,async(c,id,roles)=>{
      const guard=" WHERE p.id=$1 AND p.author_id=$2 AND p.status='published' AND EXISTS(SELECT 1 FROM public.forum_categories fc WHERE fc.id=p.category_id AND NOT fc.is_locked AND ($3::boolean OR fc.slug IN ('events','help-needed','skills-offered')))"
      const r=closing?await c.query("UPDATE public.forum_posts p SET closed_at=CASE WHEN $4::boolean THEN now() ELSE NULL END,updated_at=now()"+guard+" AND exchange_kind<>'discussion' RETURNING id",[postId,id,roles.includes('member'),b.closed]):
      await c.query("UPDATE public.forum_posts p SET title=$4,body=$5,updated_at=now()"+guard+" RETURNING id",[postId,id,roles.includes('member'),(b.title as string).trim(),(b.body as string).trim()])
      return r.rows[0]?{post:r.rows[0]}:reply.code(404).send({error:'Post unavailable.'})
    })
  })

  app.get<{Params:{postId:string}}>('/api/forum/:postId/replies', async (request,reply)=>{
    const postId=request.params.postId, user=request.user!
    if(!uuid.test(postId))return reply.code(400).send({error:'invalid post id'})
    return withUserContext(user.cognitoSub,user.displayName,async c=>{
      const parent=await c.query("SELECT id FROM public.forum_posts WHERE id=$1 AND status='published' AND EXISTS(SELECT 1 FROM public.forum_categories fc WHERE fc.id=category_id)",[postId])
      if(!parent.rowCount)return reply.code(404).send({error:'post unavailable'})
      const page=Number((request.query as {page?:string}).page??'1')
      if(!Number.isSafeInteger(page)||page<1||page>10000)return reply.code(400).send({error:'Invalid reply page.'})
      const r=await c.query("SELECT id,body,created_at FROM public.forum_replies WHERE post_id=$1 AND status='published' ORDER BY created_at,id LIMIT 9 OFFSET $2",[postId,(page-1)*8])
      return {replies:r.rows.slice(0,8),hasMore:r.rows.length>8}
    })
  })
  app.post<{Params:{postId:string};Body:{body?:unknown}}>('/api/forum/:postId/replies',async(request,reply)=>{
    const postId=request.params.postId,user=request.user!,body=request.body?.body
    if(!uuid.test(postId)||typeof body!=='string'||!body.trim()||body.length>8000||body.includes('\0'))return reply.code(400).send({error:'invalid reply'})
    return withUserContext(user.cognitoSub,user.displayName,async(c,id,roles)=>{
      const r=await c.query(`INSERT INTO public.forum_replies(post_id,author_id,body)
        SELECT p.id,$2,$3 FROM public.forum_posts p JOIN public.forum_categories fc ON fc.id=p.category_id
        WHERE p.id=$1 AND p.status='published' AND p.closed_at IS NULL AND NOT fc.is_locked AND ($4::boolean OR fc.slug IN ('events','help-needed','skills-offered'))
        RETURNING id,body,created_at`,[postId,id,body.trim(),roles.includes('member')])
      if(!r.rowCount)return reply.code(404).send({error:'post unavailable'})
      return reply.code(201).send({reply:r.rows[0]})
    })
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
      if (user.rows.length === 0) {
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

  app.post('/api/activities/:activityId/attest', async (request, reply) => {
    const user = request.user
    if (!user) return reply.code(401).send({ error: 'unauthorized' })
    const params = request.params as { activityId: string }
    const body = request.body as { declaration?: string }
    const declaration = typeof body?.declaration === 'string' ? body.declaration.trim() : ''
    if (!uuid.test(params.activityId) || declaration.length < 40 || declaration.length > 2000) {
      return reply.code(400).send({error:'activity id or declaration is invalid'})
    }
    if (!validateParticipantDeclaration(declaration)) return reply.code(400).send({error:'the complete participant declaration must be affirmed'})
    return withUserContext(user.cognitoSub, user.displayName, async (client,userId) => {
      const result = await client.query(`
        UPDATE public.activities
        SET record_status='submitted', participant_attested_at=now(),
            participant_legal_attestation=$3, updated_at=now()
        WHERE id=$1 AND participant_id=$2 AND record_status='draft' AND ended_at<=now()
        RETURNING id,started_at,ended_at,duration_minutes,participant_attested_at
      `,[params.activityId,userId,declaration])
      if (!result.rows[0]) return reply.code(404).send({error:'No completed draft found for this account.'})
      return {activity:result.rows[0], declaration}
    })
  })

  app.get('/api/profile', async request => {
    const user = request.user!
    return withUserContext(user.cognitoSub, user.displayName, async (client, id) => {
      const profile = await client.query(`
        SELECT biography,interests,skills_offered,profile_image_key,profile_visibility,forum_consent_at,updated_at
        FROM public.volunteer_profiles WHERE user_id=$1`, [id])
      const contact = await client.query(`
        SELECT contact_email,contact_phone,contact_website FROM public.volunteer_contact_private WHERE user_id=$1`, [id])
      const ledger = await client.query(`
        SELECT COALESCE(sum(minutes),0)::integer AS qualifying_minutes
        FROM public.membership_qualifying_ledger WHERE user_id=$1`, [id])
      const policy = await client.query(`
        SELECT minimum_collective_minutes FROM public.membership_policy_versions
        WHERE approved_at IS NOT NULL AND effective_from<=current_date
        ORDER BY effective_from DESC,version DESC LIMIT 1`)
      const account = await client.query<{display_name:string}>('SELECT display_name FROM public.app_users WHERE id=$1',[id])
      return {
        displayName: account.rows[0]?.display_name ?? null,
        profile: profile.rows[0] ?? null, contact: await openContact(id,contact.rows[0],env),
        qualifyingMinutes: ledger.rows[0].qualifying_minutes,
        membershipThresholdMinutes: policy.rows[0]?.minimum_collective_minutes ?? null,
      }
    })
  })

  app.put('/api/profile',async(request,reply)=>{
   const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
   const b=request.body as {display_name?:string;biography?:string|null;interests?:string[];skills_offered?:string[];profile_visibility?:string;forum_share?:boolean;contact_email?:string|null;contact_phone?:string|null;contact_website?:string|null}
   if(!b || typeof b !== 'object' || Array.isArray(b) ||
     (b.display_name!==undefined && (typeof b.display_name!=='string' || !b.display_name.trim() || b.display_name.length>120 || b.display_name.trim().toLowerCase()==='new member' || /[\p{Cc}\p{Cf}]/u.test(b.display_name))) ||
     [b.biography,b.contact_email,b.contact_phone,b.contact_website].some(v=>v!=null && typeof v!=='string') ||
     (b.forum_share!==undefined&&typeof b.forum_share!=='boolean')||
     (b.forum_share===true&&(!b.display_name||!['members','public'].includes(b.profile_visibility??'private')))||
     (b.biography??'').length>3000||!['private','members','public'].includes(b.profile_visibility??'private')||
     !Array.isArray(b.interests??[])||(b.interests??[]).length>40||!Array.isArray(b.skills_offered??[])||(b.skills_offered??[]).length>40||
     [...(b.interests??[]),...(b.skills_offered??[])].some(value=>typeof value!=='string')||
     (b.contact_email??'').length>254||(b.contact_phone??'').length>40||(b.contact_website??'').length>2048)
    return reply.code(400).send({error:'invalid profile fields'})
   await withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
    if (b.display_name!==undefined) await c.query('UPDATE public.app_users SET display_name=$2,updated_at=now() WHERE id=$1',[id,b.display_name.trim()])
    const shared=b.forum_share===true
    const account=shared?await c.query<{display_name:string}>('SELECT display_name FROM public.app_users WHERE id=$1',[id]):null
    const name=account?.rows[0]?.display_name
    if(shared&&(!name||name.toLowerCase()==='new member'))throw Error('Missing self-reported profile name')
    await c.query(`INSERT INTO public.volunteer_profiles(user_id,biography,interests,skills_offered,profile_visibility,forum_display_name,forum_consent_at,updated_at)
     VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $6::text IS NOT NULL THEN now() END,now()) ON CONFLICT(user_id) DO UPDATE SET biography=EXCLUDED.biography,interests=EXCLUDED.interests,
     skills_offered=EXCLUDED.skills_offered,profile_visibility=EXCLUDED.profile_visibility,forum_display_name=EXCLUDED.forum_display_name,
     forum_consent_at=EXCLUDED.forum_consent_at,updated_at=now()`,
     [id,b.biography??null,b.interests??[],b.skills_offered??[],b.profile_visibility??'private',shared?name:null])
    await c.query(`INSERT INTO public.volunteer_contact_private(user_id,contact_email,contact_phone,contact_website,updated_at)
     VALUES($1,$2,$3,$4,now()) ON CONFLICT(user_id) DO UPDATE SET contact_email=EXCLUDED.contact_email,
     contact_phone=EXCLUDED.contact_phone,contact_website=EXCLUDED.contact_website,updated_at=now()`,
     [id,...await seal(id,b,env)])
   })
   return reply.code(204).send()
  })
  app.get('/api/activities',async(request,reply)=>{
   const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
   return withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
    const r=await c.query(`SELECT id,organization_id,category,title,description,certificate_description,certificate_beneficiary,location_label,started_at,ended_at,duration_minutes,
     visibility,participant_attested_at,record_status,created_at,updated_at FROM public.activities
     WHERE participant_id=$1 ORDER BY started_at DESC LIMIT 100`,[id]);return {activities:r.rows}
   })
  })
  app.post('/api/activities',async(request,reply)=>{
   const u=request.user;if(!u)return reply.code(401).send({error:'unauthorized'})
   const b=request.body as {organization_id?:string|null;category?:string;title?:string;description?:string;certificate_description?:string|null;certificate_beneficiary?:string|null;location_label?:string|null;started_at?:string;ended_at?:string;visibility?:string}
   if(!b || typeof b.title !== 'string' || typeof b.description !== 'string' ||
      typeof b.started_at !== 'string' || typeof b.ended_at !== 'string' ||
      (b.organization_id!=null && !uuid.test(b.organization_id)) ||
      (b.location_label!=null && typeof b.location_label!=='string') ||
      (b.certificate_beneficiary!=null && (typeof b.certificate_beneficiary!=='string' || b.certificate_beneficiary.length>160)) ||
      (b.certificate_description!=null && (typeof b.certificate_description!=='string' || b.certificate_description.length>280)))
     return reply.code(400).send({error:'invalid activity fields'})
   const cats=['mutual_aid','education','storytelling_culture','external_volunteering','community_action','collective_building','other']
   const s=Date.parse(b.started_at??''),e=Date.parse(b.ended_at??''),title=b.title?.trim()??'',description=b.description?.trim()??''
   if(!cats.includes(b.category??'')||!title||title.length>160||!description||description.length>5000||
     !Number.isFinite(s)||!Number.isFinite(e)||e-s<60000||e-s>86400000||!['private','members','public'].includes(b.visibility??'private'))
    return reply.code(400).send({error:'invalid activity fields'})
   const activity = await withUserContext(u.cognitoSub,u.displayName,async(c,id)=>{
    const r=await c.query(`INSERT INTO public.activities(participant_id,organization_id,category,title,description,location_label,started_at,ended_at,visibility,certificate_description,certificate_beneficiary,record_status)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'draft') RETURNING id,title,category,started_at,ended_at,duration_minutes,certificate_description,certificate_beneficiary,record_status`,
     [id,b.organization_id??null,b.category,title,description,b.location_label??null,new Date(s).toISOString(),new Date(e).toISOString(),b.visibility??'private',b.certificate_description?.trim()||null,b.certificate_beneficiary?.trim()||null])
    return r.rows[0]
   })
   return reply.code(201).send({activity})
  })

  return withUserContext
}
