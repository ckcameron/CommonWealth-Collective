import { kmsAgent } from './kms-agent.js'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { KMSClient, GenerateDataKeyCommand, DecryptCommand } from '@aws-sdk/client-kms'

const kms = new KMSClient({ requestHandler: { httpsAgent: kmsAgent() } })
const fields = ['contact_email','contact_phone','contact_website'] as const
type Contact = Partial<Record<typeof fields[number],string|null>>
const prefix = 'cw:v1:'
const context = (id:string) => ({ purpose:'volunteer-contact-v1', owner:id })

// KMS generates a new data key per profile revision. Only the wrapped key is persisted.
export async function seal(id:string, input:Contact, env:NodeJS.ProcessEnv, client=kms) {
  const values = fields.map(f=>input[f]??null)
  if (!env.CONTACT_KEY_ARN) {
    if(env.DEPLOYMENT_ENVIRONMENT!=='test' || values.some(v=>v?.startsWith(prefix))) throw Error('Contact encryption unavailable')
    return values
  }
  const {Plaintext, CiphertextBlob}=await client.send(new GenerateDataKeyCommand({
    KeyId:env.CONTACT_KEY_ARN, KeySpec:'AES_256', EncryptionContext:context(id)
  }))
  if(!Plaintext || !CiphertextBlob) throw Error('Data key unavailable')
  try {
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',Plaintext,iv)
    cipher.setAAD(Buffer.from('cw:v1:'+id))
    const ct=Buffer.concat([cipher.update(JSON.stringify(values)),cipher.final()])
    return [prefix+[CiphertextBlob,iv,ct,cipher.getAuthTag()].map(v=>Buffer.from(v).toString('base64')).join('.'),null,null]
  } finally { Plaintext.fill(0) }
}

export async function openContact(id:string,row:Contact|undefined,env:NodeJS.ProcessEnv,client=kms) {
  if(!row) return null
  if(!row.contact_email?.startsWith(prefix)) {
    if(fields.some(f=>row[f]!=null) && env.DEPLOYMENT_ENVIRONMENT!=='test' && env.CONTACT_MIGRATION_READ!=='true')
      throw Error('Contact migration required')
    return row
  }
  const [wrapped,iv,ct,tag,...extra]=row.contact_email.slice(prefix.length).split('.').map(x=>Buffer.from(x,'base64'))
  if(!wrapped || !iv || iv.length!==12 || !ct || !tag || tag.length!==16 || extra.length || row.contact_phone || row.contact_website)
    throw Error('Invalid encrypted contact')
  const allowed=[env.CONTACT_KEY_ARN,...(env.CONTACT_PREVIOUS_KEY_ARNS??'').split(',')].filter(Boolean)
  if(!allowed.length) throw Error('Contact decryption unavailable')
  const {Plaintext,KeyId}=await client.send(new DecryptCommand({CiphertextBlob:wrapped,EncryptionContext:context(id)}))
  if(!Plaintext) throw Error('Data key unavailable')
  try {
    if(!KeyId || !allowed.includes(KeyId)) throw Error('Untrusted contact key')
    const cipher=createDecipheriv('aes-256-gcm',Plaintext,iv)
    cipher.setAAD(Buffer.from('cw:v1:'+id))
    cipher.setAuthTag(tag)
    const values=JSON.parse(Buffer.concat([cipher.update(ct),cipher.final()]).toString())
    fields.forEach((f,i)=>{row[f]=values[i]})
    return row
  } finally { Plaintext.fill(0) }
}
