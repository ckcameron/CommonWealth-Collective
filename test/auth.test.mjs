import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmEmail, createPool, register, resendCode, signIn } from '../src/lib/auth.ts'

const email = 'person@example.org'
const pool = createPool('us-west-2_sample', 'sampleclient')

// Run the installed SDK against a scripted Cognito transport, including its SRP handshake.
function mockCognito(t, ...responses) {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, { headers, body }) => {
    assert.equal(url, 'https://cognito-idp.us-west-2.amazonaws.com/')
    requests.push({ operation: headers['X-Amz-Target'].split('.').pop(), ...JSON.parse(body) })
    const payload = responses.shift()
    assert.ok(payload, 'Unexpected request')
    return Response.json(payload, { status: payload.__type ? 400 : 200 })
  })
  return requests
}

const srp = {
  ChallengeName: 'PASSWORD_VERIFIER',
  ChallengeParameters: { USER_ID_FOR_SRP: 'user', SRP_B: 'ab12', SALT: 'ff12', SECRET_BLOCK: 'AAA=' },
}
const totp = { ChallengeName: 'SOFTWARE_TOKEN_MFA', Session: 'mfa' }

function success(ttl = 3600, name) {
  const iat = Math.floor(Date.now() / 1000)
  const token = token_use => {
    const payload = { sub: 'user', token_use, iat, exp: iat + ttl, origin_jti: 'test', ...(token_use === 'id' && name ? {name} : {}) }
    return 'header.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.signature'
  }
  return { AuthenticationResult: { AccessToken: token('access'), IdToken: token('id'), RefreshToken: 'refresh' } }
}

test('missing or malformed pool configuration disables sign-in', () => {
  assert.equal(createPool(), null)
  assert.equal(createPool('invalid', 'client'), null)
})

test('registration and email confirmation do not create a session or transfer aliases', async t => {
  const requests = mockCognito(t, { UserConfirmed: false }, {}, {})
  assert.equal(await register(pool, email, 'example', 'Test Person'), false)
  await resendCode(pool, email)
  await confirmEmail(pool, email, '123456')
  assert.deepEqual(requests.map(r => r.operation), ['SignUp', 'ResendConfirmationCode', 'ConfirmSignUp'])
  assert.equal(requests[2].ForceAliasCreation, false)
  assert.equal(requests[2].ConfirmationCode, '123456')
  assert.equal(pool.getCurrentUser(), null)
})

test('returning users must complete TOTP after SRP, with only the access token passed to the API', async t => {
  const result = success()
  const requests = mockCognito(t, srp, totp, { __type: 'CodeMismatchException' }, result, {})
  const challenge = await signIn(pool, email, 'example')
  assert.equal(requests[0].AuthFlow, 'USER_SRP_AUTH')
  assert.ok(requests[0].AuthParameters.SRP_A)
  assert.equal(requests[1].ChallengeName, 'PASSWORD_VERIFIER')
  assert.equal(challenge.setupKey, undefined)
  await assert.rejects(challenge.verify('000000'), { name: 'CodeMismatchException' })
  const login = await challenge.verify('123456')
  assert.equal(requests[3].Session, 'mfa')
  assert.equal(requests[3].ChallengeResponses.SOFTWARE_TOKEN_MFA_CODE, '123456')
  assert.deepEqual(login.session, { email, sub: 'user', accessToken: result.AuthenticationResult.AccessToken })
  assert.ok(login.expiresAt > Date.now())
  assert.equal(pool.getCurrentUser(), null)
  login.signOut()
  assert.equal(requests[4].operation, 'RevokeToken')
})

test('first sign-in associates and verifies the authenticator before completing setup', async t => {
  const requests = mockCognito(t, srp, { ChallengeName: 'MFA_SETUP', Session: 'setup' },
    { SecretCode: 'test-key', Session: 'associated' }, { Status: 'SUCCESS', Session: 'verified' }, success())
  const challenge = await signIn(pool, email, 'example')
  assert.equal(challenge.setupKey, 'test-key')
  assert.equal(requests[2].operation, 'AssociateSoftwareToken')
  assert.equal(requests[2].Session, 'setup')
  const login = await challenge.verify('123456')
  assert.equal(requests[3].operation, 'VerifySoftwareToken')
  assert.equal(requests[3].Session, 'associated')
  assert.equal(requests[4].ChallengeName, 'MFA_SETUP')
  assert.equal(requests[4].Session, 'verified')
  assert.equal(login.session.sub, 'user')
})

test('password-only success cannot unlock the workspace', async t => {
  mockCognito(t, srp, success())
  await assert.rejects(signIn(pool, email, 'example'), /Authenticator challenge required/)
})

test('expired tokens cannot unlock the workspace', async t => {
  mockCognito(t, srp, totp, success(-1))
  const challenge = await signIn(pool, email, 'example')
  await assert.rejects(challenge.verify('123456'), /Invalid session/)
})


test('self-reported Cognito name is a local profile suggestion only', async t => {
  const result=success(3600,' Fictional Person ')
  mockCognito(t,srp,totp,result)
  const login=await (await signIn(pool,email,'example')).verify('123456')
  assert.equal(login.session.reportedName,'Fictional Person')
  assert.equal(login.session.accessToken,result.AuthenticationResult.AccessToken)
  assert.equal(Object.values(login.session).includes(result.AuthenticationResult.IdToken),false)
})
