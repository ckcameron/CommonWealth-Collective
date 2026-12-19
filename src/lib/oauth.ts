export type Session = { accessToken: string; expiresAt: number }
export type Pending = { state: string; verifier: string; createdAt: number }
export function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function pkceChallenge(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(hash))
}
export function validPending(p: unknown, state: string | null, now: number): p is Pending {
  if (!p || typeof p !== 'object') return false
  const v = p as Partial<Pending>
  return typeof v.state === 'string' && v.state.length === 43 && v.state === state
    && typeof v.verifier === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v.verifier)
    && typeof v.createdAt === 'number' && v.createdAt <= now && now - v.createdAt < 600_000
}
export function parseTokenResponse(value: unknown, now: number): Session {
  if (!value || typeof value !== 'object') throw new Error('Invalid login response.')
  const token = value as { access_token?: unknown; expires_in?: unknown; token_type?: unknown }
  if (typeof token.access_token !== 'string' || !token.access_token || token.token_type !== 'Bearer'
    || typeof token.expires_in !== 'number' || !Number.isFinite(token.expires_in)
    || token.expires_in <= 0 || token.expires_in > 86400) throw new Error('Invalid login response.')
  return { accessToken: token.access_token, expiresAt: now + token.expires_in * 1000 }
}
