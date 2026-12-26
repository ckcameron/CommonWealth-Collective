import {
  AuthenticationDetails, CognitoUser, CognitoUserAttribute, CognitoUserPool,
  type CognitoUserSession, type ICognitoStorage,
} from 'amazon-cognito-identity-js'
import type { Session } from './api'

export type Login = {
  session: Session
  expiresAt: number
  signOut: () => void
}

export type Challenge = {
  setupKey?: string
  verify: (code: string) => Promise<Login>
}

// CognitoUser and CognitoUserPool each default to localStorage independently.
// The live SDK user already holds its session. Never cache a second copy.
const noCache: ICognitoStorage = {
  getItem: () => null,
  setItem() {},
  removeItem() {},
  clear() {},
}

export function createPool(UserPoolId?: string, ClientId?: string) {
  if (!UserPoolId || !ClientId) return null
  try {
    return new CognitoUserPool({ UserPoolId, ClientId, Storage: noCache })
  } catch {
    return null
  }
}

function userFor(Pool: CognitoUserPool, Username: string) {
  return new CognitoUser({ Pool, Username, Storage: noCache })
}

export function register(pool: CognitoUserPool, email: string, password: string, name: string) {
  const attributes = [
    new CognitoUserAttribute({ Name: 'email', Value: email }),
    new CognitoUserAttribute({ Name: 'name', Value: name }),
  ]
  return new Promise<boolean>((resolve, reject) => {
    pool.signUp(email, password, attributes, [], (error, result) => {
      if (error || !result) reject(error)
      else resolve(result.userConfirmed)
    })
  })
}

export function confirmEmail(pool: CognitoUserPool, email: string, code: string) {
  return new Promise<void>((resolve, reject) => {
    userFor(pool, email).confirmRegistration(code, false, error => error ? reject(error) : resolve())
  })
}

export function resendCode(pool: CognitoUserPool, email: string) {
  return new Promise<void>((resolve, reject) => {
    userFor(pool, email).resendConfirmationCode(error => error ? reject(error) : resolve())
  })
}

export function signIn(pool: CognitoUserPool, email: string, password: string) {
  const user = userFor(pool, email)
  const details = new AuthenticationDetails({ Username: email, Password: password })

  function challenge(setupKey?: string): Challenge {
    return {
      setupKey,
      async verify(code) {
        const result = await new Promise<CognitoUserSession>((resolve, reject) => {
          const callbacks = { onSuccess: resolve, onFailure: reject }
          if (setupKey) user.verifySoftwareToken(code, 'CommonWealth Collective', callbacks)
          else user.sendMFACode(code, callbacks, 'SOFTWARE_TOKEN_MFA')
        })
        const access = result.getAccessToken()
        const { sub, token_use } = access.payload
        const expiresAt = access.getExpiration() * 1000
        if (!result.isValid() || !Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
            token_use !== 'access' || typeof sub !== 'string' || !sub) {
          user.signOut()
          throw new Error('Invalid session')
        }
        // The Cognito profile name is self-reported, not verified identity.
        // Use it only as a local profile form suggestion; never send the ID token.
        const identity = result.getIdToken().payload
        const rawName = identity.sub === sub && typeof identity.name === 'string' ? identity.name.trim() : ''
        const reportedName = rawName && rawName.length <= 120 && !/[\p{Cc}\p{Cf}]/u.test(rawName) && rawName.toLowerCase() !== 'new member' ? rawName : undefined
        return {
          session: { email, sub, accessToken: access.getJwtToken(), ...(reportedName ? { reportedName } : {}) },
          expiresAt,
          // Passing a callback asks Cognito to revoke the refresh token as well.
          signOut: () => user.signOut(() => {}),
        }
      },
    }
  }

  return new Promise<Challenge>((resolve, reject) => {
    function unsupported() {
      user.signOut()
      reject(new Error('Authenticator challenge required'))
    }
    user.authenticateUser(details, {
      onFailure: reject,
      onSuccess: unsupported,
      mfaRequired: unsupported,
      selectMFAType: unsupported,
      newPasswordRequired: unsupported,
      customChallenge: unsupported,
      totpRequired: () => resolve(challenge()),
      mfaSetup: () => user.associateSoftwareToken({
        onFailure: reject,
        associateSecretCode: key => key ? resolve(challenge(key)) : unsupported(),
      }),
    })
  })
}
