/**
 * Credflare hosted verification: only a case reference and normalized
 * decision cross our persistence boundary. Neither the application nor its
 * logs need identity documents, biometrics or the provider's raw payload.
 * https://developers.credflare.net/getting-started/
 * https://developers.credflare.net/case-lifecycle/
 */
const base = 'https://api.credflare.net/api/v1/client/verifications'
export type CaseStatus = 'pending' | 'in_progress' | 'completed' | 'rejected' | 'expired' | 'unknown'
type Config = { clientId: string; clientSecret: string; profileId: number; mode: 'sandbox' | 'live' }
type Applicant = { verifiedEmail: string; explicitConsent: boolean; emailVerified: boolean }
type RequestOptions = { fetcher?: typeof fetch; deployment: 'test' | 'production' }
const statuses = new Set(['pending', 'in_progress', 'completed', 'rejected', 'expired'])

function caseId(value: unknown): string {
  const id = typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : value
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Invalid Credflare case reference')
  return id
}

function safeLink(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('Invalid Credflare applicant link')
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || (url.hostname !== 'credflare.net' && !url.hostname.endsWith('.credflare.net')) ||
        url.username || url.password || url.port) throw new Error()
    return url.href
  } catch { throw new Error('Invalid Credflare applicant link') }
}

function normalizeStatus(value: unknown): CaseStatus {
  return typeof value === 'string' && statuses.has(value) ? value as CaseStatus : 'unknown'
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Credflare response')
  return value as Record<string, unknown>
}

export function createCredflareClient(config: Config, options: RequestOptions) {
  if (!config.clientId || !config.clientSecret || !Number.isSafeInteger(config.profileId) || config.profileId < 1)
    throw new Error('Credflare server credentials and profile are required')
  if ((options.deployment === 'test' && config.mode !== 'sandbox') ||
      (options.deployment === 'production' && config.mode !== 'live'))
    throw new Error('Credflare environment mismatch')

  const fetcher = options.fetcher ?? fetch
  async function request(method: 'GET' | 'POST', suffix = '', body?: unknown) {
    const response = await fetcher(base + suffix, {
      method, redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: {
        'X-Client-ID': config.clientId, 'X-Client-Secret': config.clientSecret,
        'Accept': 'application/json', 'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok || (method === 'POST' && response.status !== 201))
      throw new Error('Credflare request was unsuccessful')
    const envelope = object(await response.json())
    if (envelope.success !== true) throw new Error('Credflare request was unsuccessful')
    return object(envelope.data)
  }

  return {
    async create(applicant: Applicant) {
      // The caller must resolve email from a validated Cognito identity, not
      // from a request body. Consent must be recorded before initiating a case.
      if (applicant.explicitConsent !== true || applicant.emailVerified !== true ||
          typeof applicant.verifiedEmail !== 'string' || applicant.verifiedEmail.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicant.verifiedEmail))
        throw new Error('A verified email and explicit consent are required')
      const data = await request('POST', '', {
        target: { type: 'email', value: applicant.verifiedEmail },
        profile_id: config.profileId, request_type: 'both',
      })
      const status = normalizeStatus(data.status)
      if (status !== 'pending' && status !== 'in_progress')
        throw new Error('Unexpected initial Credflare case status')
      return { id: caseId(data.id), status, verificationUrl: safeLink(data.verification_url) }
    },
    async check(storedCaseId: string) {
      // The caller looks up the stored case for the authenticated participant.
      const id = caseId(storedCaseId)
      const data = await request('GET', '/' + encodeURIComponent(id))
      if (caseId(data.id) !== id) throw new Error('Credflare case reference mismatch')
      // Only the documented reviewer-completed status counts. No browser
      // callbacks or successful document submissions are treated as approval.
      return { id, status: normalizeStatus(data.status) }
    },
  }
}
