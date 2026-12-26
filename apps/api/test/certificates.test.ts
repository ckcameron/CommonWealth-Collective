import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import type { Pool } from 'pg'
import { buildApp } from '../src/application.js'
import { participantDeclaration } from '../src/security.js'

test('volunteer samples, reviewed test previews and owner-only issued proof download',async t=>{
  const db=new PGlite({extensions:{pgcrypto}})
  t.after(()=>db.close())
  const root=new URL('../../../database/aurora/',import.meta.url)
  await db.exec('CREATE ROLE rds_iam NOLOGIN')
  for(const file of readdirSync(root).filter(f=>f.endsWith('.sql')).sort())
    await db.exec(readFileSync(new URL(file,root),'utf8'))
  await db.exec(`
    INSERT INTO app_users(cognito_sub,display_name) VALUES
      ('alice','Fictional <Alice>'),('bob','Fictional Bob'),('manager','Test Manager'),('director','Test Director');
    INSERT INTO member_roles(user_id,role) SELECT id,cognito_sub FROM app_users WHERE cognito_sub IN ('manager','director');
    SET ROLE cw_api;
  `)
  const connection={query:db.query.bind(db),release(){}}
  const pool={...connection,async connect(){return connection}} as unknown as Pool
  const verify=async(token?:string)=>{
    if(!token || !['alice','bob','manager','director'].includes(token))throw Error('missing synthetic identity')
    return {sub:token}
  }
  const preview=await buildApp(pool,verify,{LOG_LEVEL:'silent',API_SURFACE:'public',DEPLOYMENT_ENVIRONMENT:'test'})
  const admin=await buildApp(pool,verify,{LOG_LEVEL:'silent',API_SURFACE:'private',DEPLOYMENT_ENVIRONMENT:'test'})
  const production=await buildApp(pool,verify,{LOG_LEVEL:'silent',API_SURFACE:'public',DEPLOYMENT_ENVIRONMENT:'production'})
  t.after(async()=>{await preview.close();await admin.close();await production.close()})
  async function call(who:string,url:string,expected:number,payload?:object,app=preview){
    const r=await app.inject({url,method:payload?'POST':'GET',headers:{authorization:who},payload})
    assert.equal(r.statusCode,expected,url+' '+r.body)
    return r.body?r.json():null
  }
  const month='/api/certifications/2025-04'
  const sample='/api/certifications/example'
  await call('',sample,401)
  const {document:example,kind}=await call('bob',sample,200)
  assert.equal(kind,'sample')
  assert.match(example,/SAMPLE — NOT VALID/)
  assert.match(example,/fictitious/)
  assert.match(example,/12 hours and 30 minutes/)
  assert.match(example,/Community cleanup/)
  assert.match(example,/Other logged events — not certified/)
  assert.doesNotMatch(example,/independently verified legal identity|identity as reported/)
  assert.match(example,/class="letterhead"/)
  assert.match(example,/font-src data:/)
  assert.match(example,/font-family:'Barlow Condensed'/)
  assert.match(example,/font-family:'DM Sans'/)
  assert.match(example,/--red:#f04432/)
  assert.doesNotMatch(example,/data:image|ML-DSA-87|certificate-keys|Fictional Bob/)
  await call('bob',month,409)
  await call('alice','/api/certifications/2025-13',400)
  const agreement=await call('alice','/api/agreements',200)
  assert.equal(agreement.accepted,false)
  await call('alice','/api/agreements',200,{version:agreement.version,accepted:true,eligibilityAttested:true,riskAcknowledged:true})
  const {activity}=await call('alice','/api/activities',201,{category:'education',title:'Class',description:'Fictional lesson',certificate_beneficiary:'Community learners',certificate_description:'Taught basic writing <exercise>',location_label:'Private 123 Hidden Avenue',
    started_at:'2025-04-10T15:00:00Z',ended_at:'2025-04-10T17:00:00Z'})
  await call('alice','/api/activities/'+activity.id+'/attest',200,{declaration:participantDeclaration})
  await call('alice',month,409)
  await call('manager','/api/admin/activities/'+activity.id+'/verify',201,{outcome:'partially_confirmed',verified_minutes:90},admin)
  await call('alice','/api/activities',201,{category:'community_action',title:'Draft entry',description:'Contact private@example.invalid and use password: example-secret',started_at:'2025-04-12T15:00:00Z',ended_at:'2025-04-12T16:00:00Z'})
  const testLetter=await call('alice',month,200)
  assert.equal(testLetter.kind,'test')
  assert.match(testLetter.document,/TEST ENVIRONMENT — NOT VALID/)
  assert.match(testLetter.document,/Fictional &lt;Alice&gt;/)
  assert.match(testLetter.document,/1 hour and 30 minutes/)
  assert.match(testLetter.document,/Taught basic writing &lt;exercise&gt;/)
  assert.match(testLetter.document,/Community learners/)
  assert.match(testLetter.document,/Draft entry/)
  assert.match(testLetter.document,/Not participant-attested — excluded/)
  assert.match(testLetter.document,/Details omitted for privacy/)
  assert.match(testLetter.document,/Partially confirmed/)
  assert.doesNotMatch(testLetter.document,/data:image|ML-DSA-87|private@example.invalid|Hidden Avenue|example-secret|independently verified legal identity/)
  await call('bob',month,409)
  await call('alice',month,404,undefined,production)
  // Seed one immutable synthetic proof as the schema owner, never access a real signer.
  await db.exec(`RESET ROLE;
    INSERT INTO monthly_volunteer_certifications(participant_id,reporting_month,total_minutes,activity_count,
      certification_statement,participant_declaration,activity_snapshot,participant_attested_at,signer_name,
      signer_title,signature_object_key,signature_sha256,issued_by)
    SELECT a.id,'2025-04-01',90,1,'fixture statement','fixture declaration','[]'::jsonb,now(),
      'Fixture signer','Fixture title','fixture-only',repeat('a',64),m.id FROM app_users a,app_users m
      WHERE a.cognito_sub='alice' AND m.cognito_sub='manager';
    INSERT INTO certificate_proofs(certificate_id,document,digest,signing_key)
      SELECT id,'fixture immutable document',repeat('b',96),'fixture key' FROM monthly_volunteer_certifications;
    SET ROLE cw_api;`)
  assert.deepEqual(await call('alice',month,200,undefined,production),
    {document:'fixture immutable document',kind:'issued'})
  for(const who of ['bob','director','manager'])await call(who,month,404,undefined,production)
  await db.exec(`RESET ROLE;
    INSERT INTO certificate_revocations(certificate_id,revoked_by) SELECT c.id,m.id FROM monthly_volunteer_certifications c, app_users m WHERE m.cognito_sub='manager';
    SET ROLE cw_api;`)
  await call('alice',month,404,undefined,production)
  // Test mode does not return even a stored issued document.
  assert.equal((await call('alice',month,200)).kind,'test')
})
