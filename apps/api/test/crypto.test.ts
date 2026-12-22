import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,randomBytes,sign,verify} from 'node:crypto'
import {seal,openContact} from '../src/privacy.js'
import {signProof} from '../src/proof.js'

test('contact envelope binds the owner, rejects tampering, supports old keys and fails closed',async()=>{
  const raw=randomBytes(32)
  const fake={send:async()=>({Plaintext:Buffer.from(raw),CiphertextBlob:Buffer.from('wrapped'),KeyId:'old'})} as any
  const input={contact_phone:'555',contact_website:null,contact_email:'test@example.org'}
  const [encoded]=await seal('a',input,{CONTACT_KEY_ARN:'old'},fake)
  assert.ok(encoded && !encoded.includes('test@example.org'))
  const env={CONTACT_KEY_ARN:'next',CONTACT_PREVIOUS_KEY_ARNS:'old'}
  assert.deepEqual(await openContact('a',{contact_email:encoded},env,fake),input)
  await assert.rejects(openContact('b',{contact_email:encoded},env,fake))
  await assert.rejects(openContact('a',{contact_email:encoded},{CONTACT_KEY_ARN:'next'},fake))
  const parts=encoded.split('.')
  parts[2]=(parts[2]!.startsWith('A')?'B':'A')+parts[2]!.slice(1)
  await assert.rejects(openContact('a',{contact_email:parts.join('.')},env,fake))
  await assert.rejects(seal('a',input,{},fake))
})

test('real ML-DSA-87 and SLH-DSA signatures reject altered certificates',{skip:Number(process.versions.node.split('.')[0])<24},async()=>{
  const {verifyDocument,archive}=await import('../../../scripts/verify-certificate.mjs')
  const key='arn:aws:kms:us-west-2:000000000000:key/00000000-0000-0000-0000-000000000000'
  const pair=generateKeyPairSync('ml-dsa-87')
  const fake={send:async({input:i}:any)=>({KeySpec:'ML_DSA_87',KeyId:key,
    Signature:i.Message?sign(null,i.Message,pair.privateKey):null,
    SignatureValid:i.Signature?verify(null,i.Message,pair.publicKey,i.Signature):false})} as any
  const proof=await signProof({id:'fixture',issued_at:new Date(),total_minutes:90,activity_count:1,
    certification_statement:'90 minutes',signer_name:'Fixture',signer_title:'Test'},'2026-01','',key,fake)
  const bytes=Buffer.from(proof.document)
  assert.equal(verifyDocument(bytes,pair.publicKey).digest,proof.digest)
  const changed=Buffer.from(proof.document.replace('90 minutes','99 minutes'))
  assert.throws(()=>verifyDocument(changed,pair.publicKey))
  const keys=generateKeyPairSync('slh-dsa-sha2-256s')
  const signature=archive('seal',bytes,keys.privateKey)
  archive('check',bytes,keys.publicKey,signature)
  assert.throws(()=>archive('check',changed,keys.publicKey,signature))
})
