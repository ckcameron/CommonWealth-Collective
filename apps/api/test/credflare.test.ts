import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCredflareClient } from '../src/credflare.js'

const config = {clientId:'test-id',clientSecret:'test-secret',profileId:12,mode:'sandbox' as const}
const applicant = {verifiedEmail:'person@example.invalid',emailVerified:true,explicitConsent:true}
const response = (data: unknown, status=201) => new Response(JSON.stringify({success:true,data}),{status})
test('hosted request sends only verified email and profile; omits evidence from return',async()=>{
  const client=createCredflareClient(config,{deployment:'test',fetcher:async(url,init)=>{
    assert.equal(url,'https://api.credflare.net/api/v1/client/verifications')
    assert.equal(init?.redirect,'error')
    assert.deepEqual(JSON.parse(String(init?.body)),{target:{type:'email',value:applicant.verifiedEmail},profile_id:12,request_type:'both'})
    return response({id:123,status:'pending',verification_url:'https://dashboard.credflare.net/verification/private-token',document:'never expose'})
  }})
  assert.deepEqual(await client.create(applicant),{id:'123',status:'pending',verificationUrl:'https://dashboard.credflare.net/verification/private-token'})
})
test('consent, verified identity and sandbox isolation fail closed',async()=>{
  assert.throws(()=>createCredflareClient({...config,mode:'live'},{deployment:'test'}),/environment mismatch/)
  let calls=0
  const client=createCredflareClient(config,{deployment:'test',fetcher:async()=>{calls++;throw Error()}})
  await assert.rejects(client.create({...applicant,explicitConsent:false}),/consent/)
  await assert.rejects(client.create({...applicant,emailVerified:false}),/verified email/)
  assert.equal(calls,0)
})
test('rejects malformed/unsafe applicant links and unexpected approval',async()=>{
  for(const data of [
    {id:123,status:'pending',verification_url:'https://credflare.net.evil.test/'},
    {id:123,status:'pending',verification_url:'http://credflare.net/'},
    {id:123,status:'completed',verification_url:'https://credflare.net/'},
  ]) {
    const client=createCredflareClient(config,{deployment:'test',fetcher:async()=>response(data)})
    await assert.rejects(client.create(applicant))
  }
})
test('checks only the stored reference and normalizes outcome without evidence',async()=>{
  for(const status of ['completed','pending','rejected','expired','in_progress','approved','submitted']){
    const client=createCredflareClient(config,{deployment:'test',fetcher:async(url)=>{
      assert.equal(url,'https://api.credflare.net/api/v1/client/verifications/123')
      return response({id:123,status,rawIdentityDocument:'private'},200)
    }})
    assert.deepEqual(await client.check('123'),{id:'123',status:['approved','submitted'].includes(status)?'unknown':status})
  }
  const client=createCredflareClient(config,{deployment:'test',fetcher:async()=>response({id:999,status:'completed'},200)})
  await assert.rejects(client.check('123'),/reference mismatch/)
  await assert.rejects(client.check('../123'),/Invalid Credflare/)
})
test('rejects unsuccessful responses, malformed envelopes, and unsupported case states',async()=>{
  for(const bad of [
    new Response('failure',{status:500}),
    new Response(JSON.stringify({success:true,data:{}}),{status:200}),
    new Response(JSON.stringify({success:false,data:{}}),{status:201}),
    new Response(JSON.stringify({success:true,data:null}),{status:201}),
    new Response(JSON.stringify({success:true,data:[]}),{status:201}),
    new Response(JSON.stringify({success:true,data:{id:123,status:'pending',verification_url:123}}),{status:201}),
  ]) {
    const client=createCredflareClient(config,{deployment:'test',fetcher:async()=>bad})
    await assert.rejects(client.create(applicant))
  }
  for(const bad of [
    {...config,clientId:''},{...config,clientSecret:''},{...config,profileId:0},
  ]) assert.throws(()=>createCredflareClient(bad,{deployment:'test'}),/credentials/)
  assert.throws(()=>createCredflareClient(config,{deployment:'production'}),/environment mismatch/)
  for(const email of ['invalid','x'.repeat(255)]) {
    const client=createCredflareClient(config,{deployment:'test',fetcher:async()=>{throw Error('must not send')}})
    await assert.rejects(client.create({...applicant,verifiedEmail:email}),/verified email/)
  }
})
