export type MemberRole = 'member' | 'reviewer' | 'manager' | 'director' | 'admin'

const knownRoles = new Set<MemberRole>(['member', 'reviewer', 'manager', 'director', 'admin'])

export function normalizeRoles(values: readonly string[]): MemberRole[] {
  return [...new Set(values.filter((value): value is MemberRole => knownRoles.has(value as MemberRole)))]
}

export function canReadAdminPortal(roles: readonly string[]): boolean {
  return roles.some(role => role === 'manager' || role === 'director' || role === 'admin')
}

export function canManageAdmin(roles: readonly string[]): boolean {
  return roles.some(role => role === 'manager' || role === 'admin')
}

/** Validate untrusted JSON before treating it as structured ticket input.
 * A TypeScript cast at the route boundary does not validate a request body. */
export function validateTicketInput(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'invalid ticket'
  const input = value as Record<string, unknown>
  const categories = new Set(['bug', 'task', 'content', 'security', 'accessibility'])
  const priorities = new Set(['low', 'normal', 'high', 'urgent'])
  if (typeof input.category !== 'string' || !categories.has(input.category)) return 'invalid category'
  if (input.priority !== undefined && (typeof input.priority !== 'string' || !priorities.has(input.priority))) return 'invalid priority'
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  const description = typeof input.description === 'string' ? input.description.trim() : ''
  if (title.length < 5 || title.length > 160) return 'invalid title'
  if (description.length < 10 || description.length > 5000) return 'invalid description'
  return null
}

export function validateMonth(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  return year >= 2000 && year <= 2200
}

export const participantDeclaration = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'

export function validateParticipantDeclaration(value: string): boolean {
  return value === participantDeclaration
}

export function sanitizeLogUrl(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? ''
}

/** A genuine issuance path is intentionally disabled by default, including
 * all isolated/staging deployments. The configured digest must be pinned
 * independently of the mutable organization setting. */
export function certificationIssuanceEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.DEPLOYMENT_ENVIRONMENT === 'production'
    && env.API_SURFACE === 'private'
    && env.CERTIFICATION_ISSUANCE_ENABLED === 'true'
    && /^[a-f0-9]{64}$/.test(env.CERTIFICATION_APPROVED_SIGNATURE_SHA256 ?? '')
}

export type CertificationSigner = {
  name: string
  title: string
  signature_object_key: string
  signature_sha256: string
  signature_asset_status: 'verified'
}

export function approvedCertificationSigner(value: unknown, env: NodeJS.ProcessEnv): value is CertificationSigner {
  if (!certificationIssuanceEnabled(env) || !value || typeof value !== 'object') return false
  const signer = value as Partial<CertificationSigner>
  if (typeof signer.name !== 'string' || !signer.name.trim() || signer.name.length > 200
      || typeof signer.title !== 'string' || !signer.title.trim() || signer.title.length > 200
      || signer.signature_asset_status !== 'verified'
      || signer.signature_sha256 !== env.CERTIFICATION_APPROVED_SIGNATURE_SHA256
      || typeof signer.signature_object_key !== 'string'
      || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,1023}$/.test(signer.signature_object_key)
      || signer.signature_object_key.split('/').some(part => !part || part === '.' || part === '..')) return false
  return true
}

/** An externally hosted join URL is private member data, not a redirect
 * target supplied by an anonymous user. Reject credentials and non-web ports. */
export function normalizeConferenceUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['zoom.us', 'meet.google.com', 'teams.microsoft.com', 'whereby.com'].some(
          host => url.hostname === host || url.hostname.endsWith('.' + host),
        )) return null
    return url.href
  } catch { return null }
}
