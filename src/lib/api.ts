import type { Session } from './auth'

export async function api<T>(path: string, session: Session | null = null, options: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/') || path.includes('\\') || path.includes('..')) throw new Error('Invalid API route.')
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  if (session) {
    if (session.expiresAt <= Date.now()) throw new Error('Your session has expired. Sign in again.')
    headers.set('Authorization', 'Bearer ' + session.accessToken)
  }
  const res = await fetch(path, { ...options, headers, credentials: 'omit', cache: 'no-store', redirect: 'error' })
  if (!res.ok) {
    if (res.status === 401) throw new Error('Sign in again to continue.')
    if (res.status === 403) throw new Error('You do not have access to this feature.')
    const body = await res.json().catch(() => null) as {error?: unknown} | null
    throw new Error(typeof body?.error === 'string' && res.status < 500 ? body.error : 'Service temporarily unavailable.')
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}
export const participantDeclaration = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'
