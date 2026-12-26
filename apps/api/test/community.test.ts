import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import Fastify from 'fastify'
import type { Pool } from 'pg'
import { registerCommunity } from '../src/community.js'

const migrations = new URL('../../../database/aurora/', import.meta.url)
const sql = (name: string) => readFileSync(new URL(name, migrations), 'utf8')

test('community API with transaction-local identity on a reused PostgreSQL connection', async t => {
  const db = new PGlite({ extensions: { pgcrypto } })
  const app = Fastify()
  t.after(async () => { await app.close(); await db.close() })
  await db.exec('CREATE ROLE rds_iam NOLOGIN')
  for (const file of readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(sql(file))
  }
  await db.exec(sql('tests/workspace.sql'))
  await db.exec(sql('tests/governance.sql'))
  await db.exec(`
    INSERT INTO app_users(cognito_sub,display_name) VALUES ('member','Volunteer');
    INSERT INTO member_roles(user_id,role) SELECT id,'member' FROM app_users;
    INSERT INTO user_agreements(user_id,agreement_version) SELECT id,'2026-12-25-v2' FROM app_users WHERE cognito_sub='member';
    INSERT INTO organizations(name) VALUES ('Garden');
    INSERT INTO events(title,description,starts_at,ends_at,visibility,status)
      SELECT audience||status,'description',now(),now()+interval '1 hour',audience,status FROM
      (VALUES ('public','published'), ('public','completed'), ('public','draft'), ('members','published')) AS e(audience,status);
    INSERT INTO announcements(title,body,published,created_by) SELECT 'Open','Test',true,id FROM app_users;
    INSERT INTO web_conferences(title,starts_at,ends_at,provider,join_url,visibility,created_by)
      SELECT c.title,now()+c.start_offset::interval,now()+c.end_offset::interval,'meet.google.com',c.url,c.audience,id
      FROM app_users CROSS JOIN (VALUES
      ('Member meeting','1 hour','2 hours','https://meet.google.com/abc-defg-hij','members'),
      ('Directors only','1 hour','2 hours','https://meet.google.com/dir-ectors','directors'),
      ('Manager only','1 hour','2 hours','https://meet.google.com/man-ager','manager'),
      ('Expired','-2 hours','-1 hour','https://meet.google.com/expired','members'),
      ('Unsafe link','1 hour','2 hours','https://meet.google.com@evil.invalid/','members')
      ) c(title,start_offset,end_offset,url,audience);
    INSERT INTO meeting_notes(title,notes_markdown,visibility,published_at,created_by)
      SELECT n.title,'Example notes',n.audience,now()+n.publish_offset::interval,id
      FROM app_users CROSS JOIN (VALUES
      ('Published','members','-1 hour'),('Not published','members',NULL),
      ('Future','members','1 hour'),('Directors notes','directors','-1 hour')
      ) n(title,audience,publish_offset);
    SET ROLE cw_api;
  `)
  const connection = { query: db.query.bind(db), release() {} }
  const pool = { ...connection, async connect() { return connection } } as unknown as Pool
  registerCommunity(app, pool, async header => {
    if (header === 'Bearer volunteer') return { sub: 'volunteer' }
    if (header === 'Bearer member') return { sub: 'member' }
    throw new Error('No test identity')
  }, false, {DEPLOYMENT_ENVIRONMENT:'test'})
  app.get('/api/admin/example', async () => ({ private: true }))
  const member = { authorization: 'Bearer member' }
  const volunteer = { authorization: 'Bearer volunteer' }

  await t.test('anonymous reads are limited to published public feeds', async () => {
    for (const url of ['/api/profile','/api/forum','/api/activities','/api/organizations']) {
      assert.equal((await app.inject({ url })).statusCode, 401)
    }
    assert.equal((await app.inject({ url:'/api/admin/example',headers:member })).statusCode,404)
    assert.equal((await app.inject({ url:'/api/admin/example' })).statusCode,404)
    assert.deepEqual((await app.inject({url:'/api/public/organizations'})).json().organizations.map((o:{name:string})=>o.name),['Garden'])
    const { upcoming, past } = (await app.inject({ url: '/api/public/events' })).json()
    assert.deepEqual(upcoming.map(e => e.title), ['publicpublished'])
    assert.deepEqual(past.map(e => e.title), ['publiccompleted'])
    const notices = (await app.inject({ url: '/api/public/announcements' })).json().announcements
    assert.deepEqual(notices.map(n => n.title), ['Open'])
    assert.equal('created_by' in notices[0], false)
  })

  await t.test('member meeting links and published notes are private and time-limited', async () => {
    const url='/api/member/meetings'
    assert.equal((await app.inject({url})).statusCode,401)
    assert.equal((await app.inject({url,headers:volunteer})).statusCode,403)
    const response=await app.inject({url,headers:member})
    assert.equal(response.statusCode,200,response.body)
    assert.equal(response.headers['cache-control'],'no-store')
    const {conferences,notes}=response.json()
    assert.deepEqual(conferences.map(c=>c.title),['Member meeting'])
    assert.equal(conferences[0].join_url,'https://meet.google.com/abc-defg-hij')
    assert.deepEqual(notes.map(n=>n.title),['Published'])
    assert.equal(notes[0].notes_markdown,'Example notes')
    const publicEvents=await app.inject({url:'/api/public/events'})
    assert.equal(publicEvents.body.includes('meet.google.com'),false)
  })

  await t.test('agreement acceptance is explicit, versioned, and account scoped', async()=>{
    const get=async(headers:typeof member)=>app.inject({url:'/api/agreements',headers})
    const accept=(headers:typeof member,payload:object)=>app.inject({method:'POST',url:'/api/agreements',headers,payload})
    const status=await get(member)
    assert.equal(status.json().accepted,false)
    const version=status.json().version
    assert.equal(version,'2026-12-26-v5')
    assert.equal((await app.inject({method:'PUT',url:'/api/profile',headers:member,payload:{biography:'No agreement'}})).statusCode,428)
    assert.equal((await accept(member,{version,accepted:false,eligibilityAttested:true,riskAcknowledged:true})).statusCode,400)
    assert.equal((await accept(member,{version,accepted:true})).statusCode,400)
    assert.equal((await accept(member,{version,accepted:true,eligibilityAttested:false,riskAcknowledged:true})).statusCode,400)
    assert.equal((await accept(member,{version,accepted:true,eligibilityAttested:true})).statusCode,400)
    assert.equal((await accept(member,{version,accepted:true,eligibilityAttested:true,riskAcknowledged:false})).statusCode,400)
    assert.equal((await accept(member,{version:'2026-12-25-v4',accepted:true,eligibilityAttested:true,riskAcknowledged:true})).statusCode,400)
    assert.equal((await accept(member,{version:'2026-12-25-v3',accepted:true,eligibilityAttested:true,riskAcknowledged:true})).statusCode,400)
    assert.equal((await accept(member,{version:'2026-12-25-v2',accepted:true,eligibilityAttested:true,riskAcknowledged:true})).statusCode,400)
    assert.equal((await accept(member,{version,accepted:true,eligibilityAttested:true,riskAcknowledged:true})).statusCode,200)
    assert.equal((await get(member)).json().accepted,true)
    assert.equal((await get(volunteer)).json().accepted,false)
    assert.equal((await accept(volunteer,{version,accepted:true,eligibilityAttested:true,riskAcknowledged:true})).statusCode,200)
    assert.equal((await accept(member,{version,accepted:true,eligibilityAttested:true,riskAcknowledged:true})).statusCode,200)
  })

  await t.test('self-reported name and profile changes stay with the authenticated account', async () => {
    const url = '/api/profile'
    const payload = { display_name:'Example volunteer',biography: 'Example', contact_email: 'member@example.org', profile_visibility: 'private' }
    const save = await app.inject({ method: 'PUT', url, headers: member, payload })
    assert.equal(save.statusCode, 204, save.body)
    const own = await app.inject({ url, headers: member })
    assert.equal(own.json().displayName,payload.display_name)
    assert.equal(own.json().contact.contact_email, payload.contact_email, own.body)
    assert.equal(own.headers['cache-control'], 'no-store')
    const other = await app.inject({ url, headers: volunteer })
    assert.notEqual(other.json().displayName,payload.display_name)
    assert.equal(other.json().contact, null, other.body)
    assert.equal(other.json().profile, null)
  })

  await t.test('links are idempotent and private', async () => {
    const url = '/api/organizations'
    const list = async headers => (await app.inject({ url, headers })).json().organizations
    const [{ id }] = await list(member)
    for (let i = 0; i < 2; i++) {
      const save = await app.inject({ method: 'PUT', url: url + '/' + id, headers: member })
      assert.equal(save.statusCode, 200, save.body)
    }
    assert.equal((await list(member))[0].linked, true)
    assert.equal((await list(volunteer))[0].linked, false)
  })

  await t.test('volunteer community forums and members-only governance are isolated', async () => {
    const url = '/api/forum'
    const forum = async (headers:typeof member) => (await app.inject({ url, headers })).json()
    const general=(await forum(volunteer)).categories
    assert.deepEqual(general.map((c:{name:string})=>c.name),['Events','Help needed','Skills offered'])
    const governance=(await forum(member)).categories.find((c:{name:string})=>c.name==='Collective structure & bylaws').id
    const create=async(headers:typeof member,category_id:string)=>app.inject({method:'POST',url,headers,payload:{category_id,title:'Question',body:'Community discussion'}})
    assert.equal((await create(volunteer,governance)).statusCode,404)
    const privatePost=await create(member,governance)
    assert.equal(privatePost.statusCode,201,privatePost.body)
    const publicPost=await create(volunteer,general[0].id)
    assert.equal(publicPost.statusCode,201,publicPost.body)
    const privateId=privatePost.json().post.id, publicId=publicPost.json().post.id
    assert.equal((await forum(volunteer)).posts.some((p:{id:string})=>p.id===privateId),false)
    assert.equal((await app.inject({url:url+'/'+privateId+'/replies',headers:volunteer})).statusCode,404)
    assert.equal((await app.inject({method:'POST',url:url+'/'+privateId+'/replies',headers:volunteer,payload:{body:'test'}})).statusCode,404)
    const reply=await app.inject({method:'POST',url:url+'/'+publicId+'/replies',headers:member,payload:{body:'A reply'}})
    assert.equal(reply.statusCode,201,reply.body)
    assert.equal((await app.inject({url:url+'/'+publicId+'/replies',headers:volunteer})).json().replies[0].body,'A reply')
  })

  await t.test('forum author cards require explicit consent, honor visibility and disappear on withdrawal', async()=>{
    const url='/api/forum'
    const feed=(await app.inject({url,headers:member})).json()
    const general=feed.categories.find(c=>c.slug==='events').id
    const governance=feed.categories.find(c=>c.slug==='structure-bylaws'||c.name==='Collective structure & bylaws').id
    const create=async(category_id:string)=>(await app.inject({method:'POST',url,headers:member,payload:{category_id,title:'Card test',body:'Example'}})).json().post.id
    const post=await create(general), secret=await create(governance)
    const path=url+'/'+post+'/author-profile', privatePath=url+'/'+secret+'/author-profile'
    const body={display_name:'Example author',biography:'A synthetic biography',interests:['Gardening'],skills_offered:['Teaching'],profile_visibility:'public',contact_email:'private@example.invalid'}
    const save=(payload:object)=>app.inject({method:'PUT',url:'/api/profile',headers:member,payload})
    const get=(p:string,headers=volunteer)=>app.inject({url:p,headers})
    assert.equal((await save(body)).statusCode,204)
    assert.equal((await get(path)).statusCode,404)
    assert.equal((await save({...body,forum_share:true,profile_visibility:'members'})).statusCode,204)
    assert.equal((await get(path)).statusCode,404)
    assert.equal((await get(path,member)).statusCode,200)
    assert.equal((await save({...body,forum_share:true})).statusCode,204)
    const card=await get(path)
    assert.equal(card.statusCode,200,card.body)
    assert.deepEqual(card.json(),{profile:{display_name:'Example author',biography:'A synthetic biography',interests:['Gardening'],skills_offered:['Teaching']}})
    // The privileged profile editor may change the owner's record but
    // must not inherit their consent or grant consent on their behalf.
    await db.exec(`RESET ROLE;
      INSERT INTO app_users(cognito_sub,display_name) VALUES ('manager-test','Manager test');
      INSERT INTO member_roles(user_id,role) SELECT id,'manager' FROM app_users WHERE cognito_sub='manager-test';
      SET ROLE cw_api; BEGIN;
      SELECT set_config('app.cognito_sub','manager-test',true);
      SELECT set_config('app.user_id',(SELECT id::text FROM app_users WHERE cognito_sub='manager-test'),true);
      UPDATE volunteer_profiles SET biography='Manager changed content',forum_consent_at=now()
        WHERE user_id=(SELECT id FROM app_users WHERE cognito_sub='member');
      COMMIT;`)
    assert.equal((await get(path)).statusCode,404)
    const own=(await app.inject({url:'/api/profile',headers:member})).json().profile
    assert.equal(own.biography,'Manager changed content')
    assert.equal(own.forum_consent_at,null)
    await db.exec(`BEGIN;
      SELECT set_config('app.cognito_sub','manager-test',true);
      SELECT set_config('app.user_id',(SELECT id::text FROM app_users WHERE cognito_sub='manager-test'),true);
      UPDATE volunteer_profiles SET forum_display_name='Manager approved?',forum_consent_at=now()
        WHERE user_id=(SELECT id FROM app_users WHERE cognito_sub='member');
      COMMIT;`)
    assert.equal((await get(path)).statusCode,404)
    assert.equal((await save({...body,forum_share:true})).statusCode,204)
    assert.equal((await get(path)).statusCode,200)
    assert.equal((await get(privatePath)).statusCode,404)
    assert.equal((await app.inject({url:path})).statusCode,401)
    const reply=await app.inject({method:'POST',url:url+'/'+post+'/replies',headers:member,payload:{body:'Synthetic reply'}})
    assert.equal(reply.statusCode,201)
    assert.equal((await get(path+'?reply='+reply.json().reply.id)).statusCode,200)
    assert.equal((await get(privatePath+'?reply='+reply.json().reply.id,member)).statusCode,404)
    assert.equal((await save({...body,forum_share:false})).statusCode,204)
    assert.equal((await get(path)).statusCode,404)
    assert.equal((await get(path+'?reply='+reply.json().reply.id)).statusCode,404)
    assert.equal((await save({...body,forum_share:true,profile_visibility:'private'})).statusCode,400)
  })

  await t.test('structured skill exchange validates organization claims, filters, ownership and closure',async()=>{
    const url='/api/forum',fetchForum=async(headers:typeof member,q='')=>(await app.inject({url:url+q,headers})).json()
    const feed=await fetchForum(member),help=feed.categories.find(c=>c.slug==='help-needed').id,skills=feed.categories.find(c=>c.slug==='skills-offered').id
    const org=feed.organizations[0]
    assert.ok(org)
    const payload={category_id:help,exchange_kind:'organization_need',title:'Fictional project',body:'We need woodworking help',skill_role:'Carpentry',organization_id:org.id,location_label:'Remote'}
    assert.equal((await app.inject({method:'POST',url,headers:volunteer,payload})).statusCode,400)
    const create=await app.inject({method:'POST',url,headers:member,payload})
    assert.equal(create.statusCode,201,create.body)
    const id=create.json().post.id
    const result=await fetchForum(volunteer,'?kind=organization_need&q=carpentry')
    assert.equal(result.posts.length,1)
    assert.equal(result.posts[0].organization_label,org.name)
    assert.equal(result.posts[0].owned,false)
    assert.equal(result.posts[0].author_id,undefined)
    const offer={category_id:skills,exchange_kind:'skill_offer',title:'Fictional offer',body:'Teaching repair',skill_role:'Repair'}
    assert.equal((await app.inject({method:'POST',url,headers:volunteer,payload:{...offer,category_id:help}})).statusCode,404)
    assert.equal((await app.inject({method:'POST',url,headers:volunteer,payload:offer})).statusCode,201)
    assert.equal((await app.inject({method:'PUT',url:url+'/'+id,headers:volunteer,payload:{closed:true}})).statusCode,404)
    assert.equal((await app.inject({method:'PUT',url:url+'/'+id,headers:member,payload:{title:'Edited project',body:'Updated description'}})).statusCode,200)
    assert.equal((await app.inject({method:'PUT',url:url+'/'+id,headers:member,payload:{closed:true}})).statusCode,200)
    assert.equal((await fetchForum(volunteer,'?kind=organization_need&open=true')).posts.length,0)
    assert.equal((await app.inject({method:'POST',url:url+'/'+id+'/replies',headers:volunteer,payload:{body:'No reply after close'}})).statusCode,404)
    assert.equal((await app.inject({method:'PUT',url:url+'/'+id,headers:member,payload:{closed:false}})).statusCode,200)
    assert.equal((await app.inject({method:'POST',url:url+'/'+id+'/replies',headers:volunteer,payload:{body:'Fictional response'}})).statusCode,201)
    assert.equal((await app.inject({url:url+'?page=0',headers:member})).statusCode,400)
  })
  await t.test('only the participant may attest a completed draft, once', async () => {
    const payload = {
      title: 'Planting', description: 'Garden', category: 'community_action',
      started_at: '2024-05-01T09:00:00Z', ended_at: '2024-05-01T10:00:00Z',
    }
    const draft = await app.inject({ method: 'POST', url: '/api/activities', headers: member, payload })
    assert.equal(draft.statusCode, 201, draft.body)
    const url = '/api/activities/' + draft.json().activity.id + '/attest'
    const declaration = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'
    const attest = async headers => app.inject({ method: 'POST', url, headers, payload: { declaration } })
    assert.equal((await attest(volunteer)).statusCode, 404)
    assert.equal((await attest(member)).statusCode, 200)
    assert.equal((await attest(member)).statusCode, 404)
    const activities = (await app.inject({ url: '/api/activities', headers: member })).json().activities
    assert.equal(activities[0].record_status, 'submitted')
    assert.equal((await db.query('SELECT app.current_user_id() AS id')).rows[0].id, null)
  })
})
