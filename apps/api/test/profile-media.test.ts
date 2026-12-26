import assert from 'node:assert/strict'
import { test } from 'node:test'
import {readFileSync,readdirSync} from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import type {Pool} from 'pg'
import {buildApp} from '../src/application.js'
import {matchesMagic,mediaInput,consentVersion,createProfileMediaStorage,type ProfileMediaStorage} from '../src/profile-media.js'
test('format and consent validation',()=>{
 assert.equal(matchesMagic('image/png',Buffer.from([137,80,78,71,13,10,26,10])),true)
 assert.equal(matchesMagic('image/png',Buffer.from('<html>')),false)
 assert.equal(matchesMagic('image/jpeg',Buffer.from([255,216,255,224])),true)
 assert.equal(matchesMagic('image/webp',Buffer.from('RIFF0000WEBP')),true)
 assert.equal(matchesMagic('video/mp4',Buffer.from('000000186674797069736f6d','hex')),true)
 assert.equal(matchesMagic('video/webm',Buffer.concat([Buffer.from([26,69,223,163]),Buffer.from('webm')])),true)
 assert.equal(mediaInput({content_type:'video/mp4',size_bytes:100*1048576,consent:false,synthetic:true},true)?.size_bytes,100*1048576)
 assert.equal(mediaInput({content_type:'image/png',size_bytes:10*1048576+1,consent:false,synthetic:true},true),null)
 assert.equal(mediaInput({content_type:'video/mp4',size_bytes:100*1048576+1,consent:false,synthetic:true},true),null)

 assert.equal(mediaInput({content_type:'image/svg+xml',size_bytes:500,consent:false,synthetic:true},true),null)
 assert.equal(mediaInput({content_type:'image/png',size_bytes:500,consent:false},true),null)
 assert.equal(mediaInput({content_type:'image/png',size_bytes:500,consent:true,synthetic:true},true),null)
 assert.equal(createProfileMediaStorage({DEPLOYMENT_ENVIRONMENT:'production',PROFILE_MEDIA_BUCKET:'fictional-test-bucket',PROFILE_MEDIA_REGION:'us-west-2',PROFILE_MEDIA_KMS_KEY_ARN:'arn:aws:kms:us-west-2:000000000000:key/00000000-0000-0000-0000-000000000000'}),null)
})
test('private media flow, owner-only RLS, consent withdrawal, deletion',async t=>{
 const db=new PGlite({extensions:{pgcrypto}});t.after(()=>db.close())
 const root=new URL('../../../database/aurora/',import.meta.url)
 await db.exec('CREATE ROLE rds_iam NOLOGIN')
 for(const f of readdirSync(root).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(f,root),'utf8'))
 await db.exec("INSERT INTO app_users(cognito_sub,display_name) VALUES ('alice','Alice'),('bob','Bob'); SET ROLE cw_api;")
 const conn={query:db.query.bind(db),release(){}}
 const pool={...conn,async connect(){return conn}} as unknown as Pool
 const storage:ProfileMediaStorage={async upload(){return {url:'https://example.invalid',fields:{}}},async verify(){return 'v1'},async download(){return {url:'https://example.invalid/private',expiresIn:60}},async delete(){}}
 const app=await buildApp(pool,async token=>{if(!token)throw Error();return {sub:token}},{LOG_LEVEL:'silent',API_SURFACE:'public',DEPLOYMENT_ENVIRONMENT:'test'},undefined,null,storage)
 t.after(()=>app.close())
 async function call(who:string,url:string,status:number,payload?:object){
 const r=await app.inject({url,headers:{authorization:who},method:payload?'POST':'GET',payload});assert.equal(r.statusCode,status,r.body);return r.body?r.json():null
 }
 for(const who of ['alice','bob']){const a=await call(who,'/api/agreements',200);await call(who,'/api/agreements',200,{version:a.version,accepted:true,eligibilityAttested:true,riskAcknowledged:true})}
 const base='/api/profile/media',b={content_type:'image/png',size_bytes:1024,synthetic:true,consent:true,consent_version:consentVersion}
 const {id}=await call('alice',base,201,b)
 assert.deepEqual((await call('bob',base,200)).media,[])
 await call('bob',base+'/'+id+'/verify',404,{})
 await call('alice',base+'/'+id+'/verify',200,{})
 await call('bob',base+'/'+id+'/download',404,{})
 assert.equal((await call('alice',base+'/'+id+'/download',200,{})).expiresIn,60)
 await call('alice',base+'/'+id+'/revoke',200,{})
 assert.ok((await call('alice',base,200)).media[0].consent_revoked_at)
 await call('alice',base+'/'+id+'/delete',200,{})
 assert.deepEqual((await call('alice',base,200)).media,[])
 // Even an injected/configured storage client may not enable production uploads.
 const prod=await buildApp(pool,async token=>{if(!token)throw Error();return {sub:token}},{LOG_LEVEL:'silent',API_SURFACE:'public',DEPLOYMENT_ENVIRONMENT:'production'},undefined,null,storage)
 t.after(()=>prod.close())
 const disabled=await prod.inject({url:base,headers:{authorization:'alice'}})
 assert.deepEqual(disabled.json(),{enabled:false,media:[]})
 const denied=await prod.inject({method:'POST',url:base,headers:{authorization:'alice'},payload:b})
 assert.equal(denied.statusCode,503)
})
