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

export function validateTicketInput(input: {
  category?: string
  title?: string
  description?: string
  priority?: string
}): string | null {
  const categories = new Set(['bug', 'task', 'content', 'security', 'accessibility'])
  const priorities = new Set(['low', 'normal', 'high', 'urgent'])
  if (!categories.has(input.category ?? '')) return 'invalid category'
  if (!priorities.has(input.priority ?? 'normal')) return 'invalid priority'
  const title = input.title?.trim() ?? ''
  const description = input.description?.trim() ?? ''
  if (title.length < 5 || title.length > 160) return 'invalid title'
  if (description.length < 10 || description.length > 5000) return 'invalid description'
  return null
}

export function validateMonth(value: string): boolean {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  return year >= 2000 && year <= 2200
}

export function validateParticipantDeclaration(value: string): boolean {
  const required = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'
  return value === required
}

export function sanitizeLogUrl(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? ''
}

// Route templates (not raw request URLs) are matched exactly for public access.
// Any newly added route is authenticated by default.
const anonymousReads = new Set(['/api/public/announcements','/api/public/events','/api/public/organizations'])
export function isAnonymousRead(method: string, route: string): boolean {
  return (method === 'GET' || method === 'HEAD') && anonymousReads.has(route)
}
export function isPrivateAdminRoute(route: string): boolean {
  return route === '/api/admin' || route.startsWith('/api/admin/')
}
