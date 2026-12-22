// Node 24.8+ with ML-DSA and SLH-DSA. Never execute the submitted HTML.
import {createHash, createPublicKey, createPrivateKey, sign, verify} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function verifyDocument(bytes, trustedKey) {
  const html=bytes.toString('utf8')
  const match=/<!--ML-DSA-87 ([A-Za-z0-9+/]+=*)-->$/.exec(html)
  if(!match || trustedKey.asymmetricKeyType!=='ml-dsa-87' || !Buffer.from(html).equals(bytes))
    throw Error('Expected signed UTF-8 document and pinned ML-DSA-87 public key')
  const body=html.slice(0,match.index)
  const digest=createHash('sha384').update(body).digest('hex')
  const sig=Buffer.from(match[1],'base64')
  if(sig.toString('base64')!==match[1] || !verify(null,Buffer.from('CommonWealth certificate v1 SHA384 '+digest),trustedKey,sig))
    throw Error('Signature mismatch')
  const claims=JSON.parse(Buffer.from(/<!--CW1 ([A-Za-z0-9+/]+=*)-->$/.exec(body)[1],'base64').toString())
  return {digest,claims}
}

export function archive(mode,bytes,key,signature) {
  if(key.asymmetricKeyType!=='slh-dsa-sha2-256s') throw Error('Expected SLH-DSA-SHA2-256s')
  if(mode==='seal')return sign(null,bytes,key)
  if(mode!=='check'||!verify(null,bytes,key,signature))throw Error('Invalid archive signature')
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,file,pem,mode,archiveKey,sidecar]=process.argv
  const bytes=readFileSync(file)
  const proof=verifyDocument(bytes,createPublicKey(readFileSync(pem)))
  if(mode==='seal'){
    const key=createPrivateKey({key:readFileSync(archiveKey),passphrase:readFileSync(3)})
    writeFileSync(sidecar,archive(mode,bytes,key),{flag:'wx',mode:0o600})
  } else if(mode) archive(mode,bytes,createPublicKey(readFileSync(archiveKey)),readFileSync(sidecar))
  console.log(JSON.stringify({...proof,revocation:'not checked offline'}))
}
