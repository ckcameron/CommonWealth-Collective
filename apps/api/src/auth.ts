import { CognitoJwtVerifier } from 'aws-jwt-verify'

const userPoolId = required('COGNITO_USER_POOL_ID')
const clientId = required('COGNITO_APP_CLIENT_ID')

export const accessTokenVerifier = CognitoJwtVerifier.create({
  userPoolId,
  tokenUse: 'access',
  clientId,
})

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

export async function verifyAccessToken(authorization?: string) {
  if (!authorization?.startsWith('Bearer ')) throw new Error('Bearer token required')
  const token = authorization.slice(7).trim()
  if (!token) throw new Error('Bearer token required')
  const claims = await accessTokenVerifier.verify(token)
  if (!claims.sub) throw new Error('Cognito subject missing')
  return claims
}
