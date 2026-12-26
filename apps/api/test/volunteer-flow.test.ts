import {signProof} from '../src/proof.js'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import type { Pool } from 'pg'
import { buildApp } from '../src/application.js'
import { participantDeclaration } from '../src/security.js'

test('first login through reviewed monthly certificate in a disposable database', async t => {
  const db = new PGlite({ extensions: { pgcrypto } })
  t.after(() => db.close())
  const root = new URL('../../../database/aurora/',import.meta.url)
  await db.exec('CREATE ROLE rds_iam NOLOGIN')
  for (const file of readdirSync(root).filter(f=>f.endsWith('.sql')).sort())
    await db.exec(readFileSync(new URL(file,root),'utf8'))
  await db.exec(`
    INSERT INTO app_users(cognito_sub,display_name) VALUES ('manager','Test Manager'),('director','Test Director');
    INSERT INTO member_roles(user_id,role) SELECT id,cognito_sub FROM app_users;
    SET ROLE cw_api;
  `)
  const connection = { query: db.query.bind(db), release() {} }
  const pool = { ...connection, async connect(){ return connection } } as unknown as Pool
  const verify = async (token?:string) => {
    if (!token || !['volunteer','director','manager'].includes(token)) throw Error('missing synthetic identity')
    return { sub: token }
  }
  // This fixture exists only in memory. No environment variables, AWS calls or signature files.
  const dir=mkdtempSync(join(tmpdir(),'cw-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'fixture.png')
  // One transparent pixel. No real artwork or production data in tests.
  const fixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  const digest=createHash('sha256').update(fixture).digest('hex')
  const env = { LOG_LEVEL:'silent', API_SURFACE:'private', DEPLOYMENT_ENVIRONMENT:'test',
    CERTIFICATION_ISSUANCE_ENABLED:'true', CERTIFICATION_APPROVED_SIGNATURE_SHA256:digest, CERTIFICATION_SIGNATURE_FILE:file }
  const site=await buildApp(pool,verify,{...env,API_SURFACE:'public',CERTIFICATE_STATUS_ENABLED:'true'})
  const key='arn:aws:kms:us-west-2:000000000000:key/00000000-0000-0000-0000-000000000000'
  const admin=await buildApp(pool,verify,env,(row,month,image)=>signProof(row,month,image,key,{
    send:async()=>({KeyId:key,KeySpec:'ML_DSA_87',Signature:Buffer.from('fixture'),SignatureValid:true})
  } as any))
  t.after(async()=>{await site.close(); await admin.close()})
  async function call(who:string,url:string,expected:number,payload?:object,app=url.startsWith('/api/admin/')?admin:site){
    const res=await app.inject({method:url==='/api/profile'?'PUT':payload?'POST':'GET',url,headers:{authorization:who},payload})
    assert.equal(res.statusCode,expected,url+' '+res.body)
    return res.body?res.json():null
  }
  const {profile,roles}=await call('volunteer','/api/me',200)
  assert.deepEqual(roles,[])
  assert.equal((await site.inject({method:'PUT',url:'/api/profile',headers:{authorization:'volunteer'},payload:{display_name:'Volunteer <test>'}})).statusCode,428)
  const currentAgreement=await call('volunteer','/api/agreements',200)
  assert.equal(currentAgreement.accepted,false)
  await call('volunteer','/api/agreements',200,{version:currentAgreement.version,accepted:true,eligibilityAttested:true,riskAcknowledged:true})
  await call('volunteer','/api/profile',204,{display_name:'Volunteer <test>',biography:'Synthetic volunteer',interests:['education']})
  const {activity}=await call('volunteer','/api/activities',201,{category:'education',title:'Class',description:'Synthetic lesson',certificate_beneficiary:'Community learners',certificate_description:'Taught a workshop',
    started_at:'2025-04-10T15:00:00Z',ended_at:'2025-04-10T17:00:00Z'})
  const review='/api/admin/activities/'+activity.id+'/verify'
  const attest='/api/activities/'+activity.id+'/attest'
  const issue='/api/admin/certifications/2025-04/'+profile.id
  const approved={outcome:'confirmed'}
  await call('manager',review,404,approved,site)
  await call('manager',review,404,approved)
  await call('volunteer',attest,400,{declaration:'incomplete'})
  await call('volunteer',attest,200,{declaration:participantDeclaration})
  await call('director',review,403,approved)
  await call('volunteer',review,403,approved)
  await call('manager',review,400,{outcome:'partially_confirmed',verified_minutes:121})
  await call('manager',review,201,approved)
  // A subsequent correction must not leave the same activity counted in
  // multiple dashboard outcomes or inflate the verified duration.
  await call('manager',review,201,{outcome:'partially_confirmed',verified_minutes:90})
  const dashboard = await call('director','/api/admin/dashboard',200)
  assert.deepEqual(dashboard.verification,{submitted:1,confirmed:0,partial:1,disputed:0})
  assert.equal(dashboard.summary.verified_minutes,90)
  await call('director',issue,403,{})
  assert.match((await call('manager',issue,409,{})).error,/disabled/)
  env.DEPLOYMENT_ENVIRONMENT='production'
  assert.match((await call('manager',issue,409,{})).error,/signature/)
  await db.exec(`RESET ROLE;
    UPDATE organization_settings SET setting_value=jsonb_build_object('name','CK Cameron','title','Founder and Executive Director',
      'signature_asset_status','verified','signature_object_key','fixture/never-published','signature_sha256','${digest}')
      WHERE setting_key='monthly_certification_signer';
    SET ROLE cw_api;`)
  writeFileSync(file,Buffer.concat([fixture,Buffer.from('changed')]))
  assert.match((await call('manager',issue,409,{})).error,/digest mismatch/)
  writeFileSync(file,fixture)
  assert.match((await call('manager',issue,409,{})).error,/self-reported profile name/)
  assert.match((await call('manager',issue,409,{confirmedName:'Wrong name'})).error,/self-reported profile name/)
  await call('volunteer','/api/activities',201,{category:'education',title:'Unreviewed lesson',description:'Not submitted',started_at:'2025-04-11T15:00:00Z',ended_at:'2025-04-11T16:00:00Z'})
  const confirmed={confirmedName:'Volunteer <test>'}
  const {certification,activitySnapshot,document}=await call('manager',issue,201,confirmed)
  assert.ok(document.includes(fixture.toString('base64')))
  assert.ok(document.includes('Volunteer &lt;test&gt;'))
  assert.ok(document.includes('Founder and Executive Director'))
  assert.equal(certification.total_minutes,90)
  assert.equal(certification.activity_count,1)
  assert.equal(activitySnapshot[0].activity_id,activity.id)
  assert.match(certification.certification_statement,/1 hour and 30 minutes/)
  assert.doesNotMatch(certification.certification_statement,/identity as reported by them|independently verified legal identity/)
  assert.match(document,/Community learners/)
  assert.match(document,/Taught a workshop/)
  assert.match(document,/Other logged events — not certified/)
  assert.match(document,/Unreviewed lesson/)
  assert.match(document,/ML-DSA-87/)
  assert.equal(activitySnapshot.length,2)
  assert.equal(activitySnapshot[1].reviewed_minutes,0)
  assert.match((await call('manager',issue,409,confirmed)).error,/already exists/)
  await call('director',issue,403)
  await call('manager',issue,404,undefined,site)
  assert.equal((await call('manager',issue,200)).document,document)
  const status='/api/public/certificates/'+certification.id
  assert.equal((await site.inject({url:status})).json().state,'issued')
  const revoke='/api/admin/certificates/'+certification.id+'/revoke'
  await call('director',revoke,403,{})
  await call('manager',revoke,200,{})
  assert.equal((await site.inject({url:status})).json().state,'revoked')
})
