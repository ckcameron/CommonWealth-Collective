import { test } from 'node:test'
import assert from 'node:assert/strict'
import { S3Client, HeadObjectCommand } from '@aws-sdk/client-s3'
import { createMeetingRecordingStorage, newRecordingKey, type RecordingTarget } from '../src/meeting-recordings.js'

test('presigned POST policy binds exact size, MIME, generated key, KMS and expiry; GET binds version',async t=>{
 const key='arn:aws:kms:us-west-2:000000000000:key/00000000-0000-0000-0000-000000000000'
 const env={DEPLOYMENT_ENVIRONMENT:'test',MEETING_ARCHIVE_BUCKET:'fictional-recordings',MEETING_ARCHIVE_REGION:'us-west-2',MEETING_ARCHIVE_KMS_KEY_ARN:key}
 const client=new S3Client({region:'us-west-2',credentials:{accessKeyId:'fixture-access',secretAccessKey:'fixture-signing-material'}})
 t.after(()=>client.destroy())
 // Network is never contacted; SDK constructs signatures locally and HEAD is mocked.
 let matching=true
 t.mock.method(client,'send',async (cmd:HeadObjectCommand)=>{
  assert.ok(cmd instanceof HeadObjectCommand)
  assert.equal(cmd.input.Key,target.storage_key)
  return {ContentLength:matching?1024:512,ContentType:'video/mp4',ServerSideEncryption:'aws:kms',SSEKMSKeyId:key,VersionId:'fixture-version'}
 })
 const storage=createMeetingRecordingStorage(env,client)!
 assert.equal(createMeetingRecordingStorage({},client),null)
 const target:RecordingTarget={storage_key:newRecordingKey(true),size_bytes:1024,content_type:'video/mp4',version_id:null}
 const grant=await storage.upload(target)
 assert.equal(grant.expiresIn,600)
 assert.match(grant.url,/^https:\/\/fictional-recordings\.s3\./)
 const policy=JSON.parse(Buffer.from(grant.fields.Policy!,'base64').toString('utf8'))
 assert.ok(policy.conditions.some((c:any)=>Array.isArray(c)&&c[0]==='content-length-range'&&c[1]===1024&&c[2]===1024))
 assert.ok(policy.conditions.some((c:any)=>c['Content-Type']==='video/mp4'))
 assert.ok(policy.conditions.some((c:any)=>c['x-amz-server-side-encryption']==='aws:kms'))
 assert.ok(policy.conditions.some((c:any)=>c['x-amz-server-side-encryption-aws-kms-key-id']===key))
 assert.ok(policy.conditions.some((c:any)=>c.key===target.storage_key))
 assert.ok(Date.parse(policy.expiration)<=Date.now()+601000)
 assert.equal(await storage.verify(target),'fixture-version')
 matching=false;await assert.rejects(storage.verify(target))
 matching=true
 const pinned={...target,version_id:'fixture-version'}
 const download=await storage.download(pinned),url=new URL(download.url)
 assert.equal(download.expiresIn,60)
 assert.equal(url.searchParams.get('versionId'),'fixture-version')
 assert.match(url.searchParams.get('response-content-disposition')??'',/attachment/)
 await assert.rejects(storage.download(target))
 await assert.rejects(storage.upload({...target,storage_key:newRecordingKey(false)}))
})
