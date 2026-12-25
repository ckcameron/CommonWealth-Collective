import { kmsAgent } from './kms-agent.js'
import {createHash} from 'node:crypto'
import {KMSClient,GetPublicKeyCommand,SignCommand,VerifyCommand} from '@aws-sdk/client-kms'
import QRCode from 'qrcode'
import {certificateDocument} from './certificate.js'

const kms=new KMSClient({ requestHandler: { httpsAgent: kmsAgent() } })
export async function signProof(row:Parameters<typeof certificateDocument>[0] & {total_minutes:number;activity_count:number},
  month:string,image:string,key:string|undefined,client=kms) {
  if(!key || !/^arn:aws:kms:[a-z0-9-]+:\d{12}:key\/[a-f0-9-]{36}$/.test(key))
    throw Error('Immutable certificate key ARN required')
  const pub=await client.send(new GetPublicKeyCommand({KeyId:key}))
  if(pub.KeySpec!=='ML_DSA_87'||pub.KeyId!==key)throw Error('ML-DSA-87 key required')
  const url='https://commonwealthcollective.website/api/public/certificates/'+row.id
  const qr=await QRCode.toDataURL(url)
  // Fixed field order and integer units. Sign the exact UTF-8 bytes, including the print layout.
  const claims=JSON.stringify(['cw-v1',row.id,new Date(row.issued_at).toISOString(),month,row.total_minutes,
    row.activity_count,row.certification_statement,row.signer_name,row.signer_title,key])
  const body=certificateDocument(row,image).replace('</main>',
    '<a href="'+url+'"><img alt="Check certificate status" src="'+qr+'">Check certificate status</a></main>')+
    '<!--CW1 '+Buffer.from(claims).toString('base64')+'-->'
  const digest=createHash('sha384').update(body).digest('hex')
  const args={KeyId:key,SigningAlgorithm:'ML_DSA_SHAKE_256',MessageType:'RAW',
    Message:Buffer.from('CommonWealth certificate v1 SHA384 '+digest)} as const
  const signed=await client.send(new SignCommand(args))
  if(!signed.Signature || signed.KeyId!==key)throw Error('Unexpected certificate signer')
  const verified=await client.send(new VerifyCommand({...args,Signature:signed.Signature}))
  if(!verified.SignatureValid)throw Error('Invalid certificate signature')
  return {document:body+'<!--ML-DSA-87 '+Buffer.from(signed.Signature).toString('base64')+'-->',digest,key}
}
