// Public Cognito managed-login client. No password or refresh token is stored
// in browser storage. The access token lives only in memory for this page.
import { base64Url, pkceChallenge, validPending, parseTokenResponse, type Session } from "./oauth"
export type { Session } from "./oauth"
const pendingKey = 'cw.oauth.pending.v1'
const rawDomain = import.meta.env.VITE_COGNITO_DOMAIN as string | undefined
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined
const domain = (() => {
  if (!rawDomain) return null
  try {
    const url = new URL(rawDomain)
    return url.protocol === 'https:' && url.href === url.origin + '/' ? url.origin : null
  } catch { return null }
})()
export const authConfigured = Boolean(domain && clientId)
const callbackUrl = () => window.location.origin + '/'

export async function beginLogin(): Promise<void> {
  if (!domain || !clientId) throw new Error('Account services are not configured.')
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = await pkceChallenge(verifier)
  sessionStorage.setItem(pendingKey, JSON.stringify({ state, verifier, createdAt: Date.now() }))
  const url = new URL('/oauth2/authorize', domain)
  url.search = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: callbackUrl(),
    scope: 'openid', state, code_challenge_method: 'S256', code_challenge: challenge }).toString()
  window.location.assign(url)
}

let callback: Promise<Session | null> | undefined
// React StrictMode may mount twice; exchange any authorization code once.
export function completeLogin(): Promise<Session | null> {
  return callback ??= exchangeCallback()
}
async function exchangeCallback(): Promise<Session | null> {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return null
  const code = url.searchParams.get('code'), state = url.searchParams.get('state')
  const raw = sessionStorage.getItem(pendingKey)
  sessionStorage.removeItem(pendingKey)
  // Clean sensitive callback parameters before any subsequent navigation.
  history.replaceState(null, '', url.pathname)
  if (!domain || !clientId || !code || !raw) throw new Error('Sign-in was not completed. Please try again.')
  let pending: unknown
  try { pending = JSON.parse(raw) } catch { throw new Error('Invalid login transaction.') }
  if (!validPending(pending, state, Date.now())) throw new Error('Sign-in transaction expired or did not match.')
  const response = await fetch(new URL('/oauth2/token', domain), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code,
      redirect_uri: callbackUrl(), code_verifier: pending.verifier }),
    cache: 'no-store', credentials: 'omit', redirect: 'error',
  })
  if (!response.ok) throw new Error('Sign-in could not be completed. Please try again.')
  return parseTokenResponse(await response.json(), Date.now())
}
export function signOut(): void {
  sessionStorage.removeItem(pendingKey)
  if (!domain || !clientId) return
  const url = new URL('/logout', domain)
  url.search = new URLSearchParams({ client_id: clientId, logout_uri: callbackUrl() }).toString()
  window.location.replace(url)
}
