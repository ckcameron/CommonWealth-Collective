import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync,readdirSync } from 'node:fs'
import { buildApp } from '../src/application.js'
import { recordingUrl,archiveDraft } from '../src/meeting-archive.js'
import type { Pool } from 'pg'

const base='https://records.example.net/approved/'
const media=base+'2025/meeting.mp4'
const data={meeting_date:'2025-01-01',title:'Fictional Meeting',agenda:'A fictional agenda',minutes:'Reviewed fictional minutes',transcript:'Fictional transcript',recording_url:media,synthetic:true}
test('strict approved recording URL does not accept redirects, credentials or arbitrary URLs',()=>{
 assert.equal(recordingUrl(media,base),media)
 for(const url of ['javascript:alert(1)','http://records.example.net/approved/meeting.mp4','https://evil.example/approved/meeting.mp4',
  'https://records.example.net.evil.net/approved/meeting.mp4','https://records.example.net/other/meeting.mp4',
  'https://user@records.example.net/approved/meeting.mp4','https://records.example.net:8443/approved/meeting.mp4',
  'https://records.example.net/approved/../private.mp4',media+'?token=secret',media+'#fragment',base+'recording.html',base+'%2e%2e/private.mp4'])
   assert.equal(recordingUrl(url,base),null,url)
 assert.equal(recordingUrl(media,undefined),null)
 assert.equal(archiveDraft({...data,synthetic:false},true,base),null)
 assert.equal(archiveDraft({...data,meeting_date:'2025-02-30'},true,base),null)
 assert.equal(archiveDraft({...data,meeting_date:'2199-01-01'},true,base),null)
 assert.equal(archiveDraft({...data,recording_url:null},true,undefined)?.recording_url,null)
})

test('manager draft/review/publication/retraction, director read-only, no private notes or test leakage',async t=>{
 const db=new PGlite({extensions:{pgcrypto}})
 t.after(()=>db.close())
 const root=new URL('../../../database/aurora/',import.meta.url)
 await db.exec('CREATE ROLE rds_iam NOLOGIN')
 for(const file of readdirSync(root).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(file,root),'utf8'))
 await db.exec(`INSERT INTO app_users(cognito_sub,display_name) VALUES('manager','Fictional Manager'),('director','Fictional Director'),('volunteer','Fictional Volunteer');
  INSERT INTO member_roles(user_id,role) SELECT id,cognito_sub FROM app_users WHERE cognito_sub IN ('manager','director');
  INSERT INTO meeting_notes(title,notes_markdown,visibility,created_by,published_at) SELECT 'PRIVATE NOTES','Private fictional board notes','directors',id,now() FROM app_users WHERE cognito_sub='manager';
  SET ROLE cw_api;`)
 const connection={query:db.query.bind(db),release(){}}
 const pool={...connection,async connect(){return connection}} as unknown as Pool
 const verify=async(token?:string)=>{if(!token||!['manager','director','volunteer'].includes(token))throw Error('unauthorized');return {sub:token}}
 const env={LOG_LEVEL:'silent',DEPLOYMENT_ENVIRONMENT:'test',MEETING_ARCHIVE_RECORDING_BASE_URL:base}
 const admin=await buildApp(pool,verify,{...env,API_SURFACE:'private'})
 const site=await buildApp(pool,verify,{...env,API_SURFACE:'public'})
 const production=await buildApp(pool,verify,{...env,API_SURFACE:'public',DEPLOYMENT_ENVIRONMENT:'production'})
 t.after(async()=>{await admin.close();await site.close();await production.close()})
 async function invoke(app:typeof site,method:'GET'|'POST'|'PATCH',url:string,who:string,expected:number,payload?:object){
  const r=await app.inject({method,url,headers:who?{authorization:who}:{},payload})
  assert.equal(r.statusCode,expected,url+' '+r.body)
  assert.equal(r.headers['cache-control'],'no-store')
  return r.json()
 }
 const a='/api/admin/meeting-archive',p='/api/public/meeting-archive'
 assert.deepEqual((await invoke(site,'GET',p,'',200)).meetings,[])
 await invoke(site,'GET',a,'manager',404)
 await invoke(admin,'GET',a,'volunteer',403)
 await invoke(admin,'POST',a,'director',403,data)
 await invoke(admin,'POST',a,'manager',400,{...data,synthetic:false})
 await invoke(admin,'POST',a,'manager',400,{...data,recording_url:'https://evil.example/meeting.mp4'})
 const result=await invoke(admin,'POST',a,'manager',201,data)
 const id=result.meeting.id
 assert.equal(result.meeting.state,'draft')
 await invoke(site,'GET',p+'/'+id,'',404)
 assert.equal((await invoke(admin,'GET',a,'director',200)).meetings.length,1)
 assert.match((await invoke(admin,'GET',a+'/'+id,'director',200)).meeting.transcript,/Fictional transcript/)
 await invoke(admin,'PATCH',a+'/'+id,'director',403,data)
 await invoke(admin,'POST',a+'/'+id+'/publish','director',403,{})
 await invoke(admin,'POST',a+'/'+id+'/publish','manager',400,{reviewed:true,synthetic:true})
 await invoke(admin,'POST',a+'/'+id+'/publish','manager',409,{reviewed:true,consentCleared:true,synthetic:true})
 const approval={reviewed:true,consentCleared:true,recordingChecked:true,synthetic:true}
 await invoke(admin,'POST',a+'/'+id+'/publish','manager',200,approval)
 const list=await invoke(site,'GET',p,'',200)
 assert.equal(list.meetings.length,1)
 assert.equal(list.meetings[0].title,data.title)
 assert.equal(list.meetings[0].transcript,undefined)
 assert.equal(list.meetings[0].has_recording,true)
 assert.doesNotMatch(JSON.stringify(list),/PRIVATE NOTES|Private fictional/)
 const entry=await invoke(site,'GET',p+'/'+id,'',200)
 assert.equal(entry.meeting.transcript,data.transcript)
 assert.equal(entry.meeting.recording_url,media)
 assert.equal(entry.meeting.is_test,true)
 assert.deepEqual((await invoke(production,'GET',p,'',200)).meetings,[])
 await invoke(production,'GET',p+'/'+id,'',404)
 await invoke(admin,'PATCH',a+'/'+id,'manager',409,data)
 await invoke(admin,'POST',a+'/'+id+'/retract','director',403,{})
 await invoke(admin,'POST',a+'/'+id+'/retract','manager',200,{})
 await invoke(site,'GET',p+'/'+id,'',404)
 const edited=await invoke(admin,'PATCH',a+'/'+id,'manager',200,{...data,recording_url:null})
 assert.equal(edited.meeting.state,'draft')
 await invoke(admin,'POST',a+'/'+id+'/publish','manager',200,{reviewed:true,consentCleared:true,synthetic:true})
 assert.equal((await invoke(site,'GET',p+'/'+id,'',200)).meeting.recording_url,null)
 await db.exec('RESET ROLE')
 const audits=await db.query("SELECT after_state FROM admin_audit_log WHERE target_table='meeting_archive'")
 assert.equal(audits.rows.length,5)
 assert.doesNotMatch(JSON.stringify(audits.rows),/Fictional transcript/)
})

test('managed recording grants require private manager, verify and pin version, publish/retract safely',async t=>{
 const db=new PGlite({extensions:{pgcrypto}})
 t.after(()=>db.close())
 const root=new URL('../../../database/aurora/',import.meta.url)
 await db.exec('CREATE ROLE rds_iam NOLOGIN')
 for(const file of readdirSync(root).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(file,root),'utf8'))
 await db.exec(`INSERT INTO app_users(cognito_sub,display_name) VALUES('manager','Fictional Manager'),('director','Fictional Director'),('volunteer','Fictional Volunteer');
  INSERT INTO member_roles(user_id,role) SELECT id,cognito_sub FROM app_users WHERE cognito_sub IN ('manager','director'); SET ROLE cw_api;`)
 const conn={query:db.query.bind(db),release(){}}
 const pool={...conn,async connect(){return conn}} as unknown as Pool
 const verify=async(token?:string)=>{if(!token||!['manager','director','volunteer'].includes(token))throw Error('unauthorized');return {sub:token}}
 let uploaded=false,downloaded:string|null=null
 const storage:import('../src/meeting-recordings.js').MeetingRecordingStorage={
  upload:async target=>{assert.match(target.storage_key,/^meeting-archive\/test\/[0-9a-f-]{36}$/);assert.equal(target.size_bytes,1024);return {url:'https://bucket.s3.us-west-2.amazonaws.com/',fields:{key:target.storage_key},expiresIn:600}},
  verify:async target=>{if(!uploaded)throw Error('missing synthetic object');return target.version_id??'fixture-version'},
  download:async target=>{downloaded=target.version_id;return {url:'https://bucket.s3.us-west-2.amazonaws.com/fixture?versionId=fixture-version',expiresIn:60}},
 }
 const env={LOG_LEVEL:'silent',DEPLOYMENT_ENVIRONMENT:'test'}
 const admin=await buildApp(pool,verify,{...env,API_SURFACE:'private'},undefined,storage)
 const site=await buildApp(pool,verify,{...env,API_SURFACE:'public'},undefined,storage)
 const disabled=await buildApp(pool,verify,{...env,API_SURFACE:'private'},undefined,null)
 t.after(async()=>{await admin.close();await site.close();await disabled.close()})
 async function call(app:typeof site,method:'GET'|'POST'|'PATCH',url:string,who:string,expected:number,payload?:object){
  const r=await app.inject({method,url,headers:who?{authorization:who}:{},payload})
  assert.equal(r.statusCode,expected,url+' '+r.body);assert.equal(r.headers['cache-control'],'no-store');return r.json()
 }
 const a='/api/admin/meeting-archive',p='/api/public/meeting-archive'
 const id=(await call(admin,'POST',a,'manager',201,{...data,recording_url:null})).meeting.id
 const up=a+'/'+id+'/recording/upload',complete=a+'/'+id+'/recording/complete',publicGet=p+'/'+id+'/recording'
 const file={size_bytes:1024,content_type:'video/mp4',synthetic:true}
 await call(disabled,'POST',up,'manager',503,file)
 await call(admin,'POST',up,'director',403,file)
 await call(site,'POST',up,'manager',404,file)
 await call(admin,'POST',up,'manager',400,{...file,size_bytes:524288001})
 await call(admin,'POST',up,'manager',400,{...file,synthetic:false})
 await call(admin,'POST',up,'manager',400,{...file,content_type:'text/html'})
 const signed=await call(admin,'POST',up,'manager',200,file)
 assert.match(signed.fields.key,/^meeting-archive\/test\//)
 await call(site,'GET',publicGet,'',404)
 await call(admin,'POST',complete,'manager',409,{})
 const review={reviewed:true,consentCleared:true,recordingChecked:true,synthetic:true}
 await call(admin,'POST',a+'/'+id+'/publish','manager',409,review)
 uploaded=true
 await call(admin,'POST',complete,'director',403,{})
 assert.equal((await call(admin,'POST',complete,'manager',200,{})).verified,true)
 assert.equal((await call(admin,'GET',a+'/'+id+'/recording','director',200)).expiresIn,60)
 assert.equal(downloaded,'fixture-version')
 await call(admin,'GET',a+'/'+id+'/recording','volunteer',403)
 await call(site,'GET',publicGet,'',404)
 await call(admin,'POST',a+'/'+id+'/publish','manager',409,{...review,recordingChecked:false})
 await call(admin,'POST',a+'/'+id+'/publish','manager',200,review)
 assert.equal((await call(site,'GET',p+'/'+id,'',200)).meeting.managed_recording_available,true)
 assert.equal((await call(site,'GET',publicGet,'',200)).expiresIn,60)
 assert.equal(downloaded,'fixture-version')
 await call(admin,'POST',up,'manager',409,file)
 await call(admin,'POST',a+'/'+id+'/recording/discard','manager',409,{})
 await call(admin,'POST',a+'/'+id+'/retract','manager',200,{})
 await call(site,'GET',publicGet,'',404)
 await db.exec('RESET ROLE')
 const rows=await db.query('SELECT storage_key,version_id FROM meeting_archive_recordings')
 assert.equal(rows.rows.length,1)
 assert.equal((rows.rows[0] as any).version_id,'fixture-version')
 assert.doesNotMatch(JSON.stringify(rows.rows),/https:/)
})
