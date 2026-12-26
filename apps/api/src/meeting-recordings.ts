import { S3Client, HeadObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'node:crypto'

export const maxRecordingBytes=500*1024*1024
const recordingTypes={
 'video/mp4':'mp4','video/webm':'webm','audio/mp4':'m4a','audio/mpeg':'mp3',
 'audio/ogg':'ogg','audio/wav':'wav','audio/webm':'webm',
} as const
export type RecordingType=keyof typeof recordingTypes
export type RecordingTarget={storage_key:string;content_type:RecordingType;size_bytes:number;version_id:string|null}
export interface MeetingRecordingStorage {
 upload(target:RecordingTarget):Promise<{url:string;fields:Record<string,string>;expiresIn:number}>
 verify(target:RecordingTarget):Promise<string>
 download(target:RecordingTarget):Promise<{url:string;expiresIn:number}>
}
export function uploadDetails(input:unknown,isTest:boolean){
 if(!input||typeof input!=='object')return null
 const data=input as {content_type?:unknown;size_bytes?:unknown;synthetic?:unknown}
 if(typeof data.content_type!=='string'||!Object.hasOwn(recordingTypes,data.content_type)||
    typeof data.size_bytes!=='number'||!Number.isSafeInteger(data.size_bytes)||data.size_bytes<1||data.size_bytes>maxRecordingBytes||
    (isTest&&data.synthetic!==true))return null
 return {content_type:data.content_type as RecordingType,size_bytes:data.size_bytes}
}
export function newRecordingKey(isTest:boolean){return 'meeting-archive/'+(isTest?'test':'production')+'/'+randomUUID()}
export function createMeetingRecordingStorage(env:NodeJS.ProcessEnv, suppliedClient?:S3Client):MeetingRecordingStorage|null{
 const bucket=env.MEETING_ARCHIVE_BUCKET,region=env.MEETING_ARCHIVE_REGION,kms=env.MEETING_ARCHIVE_KMS_KEY_ARN
 const isTest=env.DEPLOYMENT_ENVIRONMENT==='test'
 if((!isTest&&env.DEPLOYMENT_ENVIRONMENT!=='production')||!bucket||!region||!kms||
   !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)||!/^[a-z]{2}(?:-gov)?-[a-z]+-\d$/.test(region)||
   !new RegExp('^arn:aws:kms:'+region+':\\d{12}:key/[0-9a-f-]{36}$','i').test(kms))return null
 const client=suppliedClient??new S3Client({region,maxAttempts:2})
 const validate=(t:RecordingTarget)=>{
  if(!new RegExp('^meeting-archive/'+(isTest?'test':'production')+'/[a-f0-9-]{36}$').test(t.storage_key)||
    !uploadDetails({content_type:t.content_type,size_bytes:t.size_bytes,synthetic:true},isTest))throw Error('Invalid recording target')
 }
 const uploadExpires=600,downloadExpires=60
 return {
  async upload(target){
   validate(target)
   if(target.version_id)throw Error('Recording already verified')
   const fields={'Content-Type':target.content_type,'x-amz-server-side-encryption':'aws:kms','x-amz-server-side-encryption-aws-kms-key-id':kms}
   const result=await createPresignedPost(client,{Bucket:bucket,Key:target.storage_key,Expires:uploadExpires,Fields:fields,
    Conditions:[['content-length-range',target.size_bytes,target.size_bytes],{'Content-Type':fields['Content-Type']},
     {'x-amz-server-side-encryption':'aws:kms'},{'x-amz-server-side-encryption-aws-kms-key-id':kms}]})
   return {...result,expiresIn:uploadExpires}
  },
  async verify(target){
   validate(target)
   const meta=await client.send(new HeadObjectCommand({Bucket:bucket,Key:target.storage_key,VersionId:target.version_id??undefined}))
   if(meta.ContentLength!==target.size_bytes||meta.ContentType!==target.content_type||meta.ServerSideEncryption!=='aws:kms'||
      meta.SSEKMSKeyId!==kms||!meta.VersionId||meta.VersionId==='null'||meta.VersionId.length>1024||
      (target.version_id&&meta.VersionId!==target.version_id))throw Error('Object does not match configured size, MIME, encryption and version')
   return meta.VersionId
  },
  async download(target){
   validate(target)
   if(!target.version_id||target.version_id==='null')throw Error('A verified object version is required')
   const url=await getSignedUrl(client,new GetObjectCommand({Bucket:bucket,Key:target.storage_key,VersionId:target.version_id,
    ResponseContentType:target.content_type,ResponseContentDisposition:'attachment; filename="meeting-recording.'+recordingTypes[target.content_type]+'"' }),
    {expiresIn:downloadExpires})
   return {url,expiresIn:downloadExpires}
  },
 }
}
