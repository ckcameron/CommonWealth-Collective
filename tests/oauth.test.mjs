import test from 'node:test'
import assert from 'node:assert/strict'
import { base64Url, pkceChallenge, validPending, parseTokenResponse } from '../src/lib/oauth.ts'

test('RFC 7636 example PKCE S256 challenge', async () => {
  assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  assert.equal(base64Url(new Uint8Array([251,255,255,0])), '-___AA')
})
test('state must match and transaction must be fresh', () => {
  const now=1_000_000, state='a'.repeat(43), verifier='b'.repeat(43), pending={state,verifier,createdAt:now-10}
  assert.equal(validPending(pending,state,now),true)
  for(const p of [null,{}, {...pending,state:'c'.repeat(43)}, {...pending,verifier:'bad'}, {...pending,createdAt:now+1},{...pending,createdAt:now-600_000}]) assert.equal(validPending(p,state,now),false)
  assert.equal(validPending(pending,null,now),false)
  assert.equal(validPending(pending,'different',now),false)
})
test('invalid token responses fail closed; refresh tokens are not retained', () => {
  assert.deepEqual(parseTokenResponse({access_token:'access',token_type:'Bearer',expires_in:300,refresh_token:'do-not-retain'},1000),{accessToken:'access',expiresAt:301000})
  for(const value of [null,{}, {access_token:'',token_type:'Bearer',expires_in:20},{access_token:'a',token_type:'MAC',expires_in:20},{access_token:'a',token_type:'Bearer',expires_in:0},{access_token:'a',token_type:'Bearer',expires_in:Infinity},{access_token:'a',token_type:'Bearer',expires_in:86401}]) assert.throws(()=>parseTokenResponse(value,0))
})
