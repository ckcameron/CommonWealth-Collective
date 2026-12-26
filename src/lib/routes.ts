// All destinations are fixed, same-origin paths; user input is never used
// as a navigation target or interpreted as a redirect.
export const pagePaths = {
  home: '/',
  about: '/about',
  people: '/people',
  volunteer: '/volunteers',
  membership: '/membership',
  bylaws: '/bylaws',
  riskPolicies: '/policies-and-forms',
  calendar: '/calendar',
  account: '/account',
  signup: '/signup',
  profile: '/profile',
  forum: '/forum',
  terms: '/terms-and-privacy',
  confirmation: '/volunteer-confirmation',
  fundraising: '/fundraising',
  meetingArchive: '/meeting-archive',
  finance: '/financial-accountability',
} as const
export type Page = keyof typeof pagePaths

const byPath = new Map<string, Page>(
  Object.entries(pagePaths).map(([page, path]) => [path, page as Page]),
)
byPath.set('/volunteer', 'volunteer')
byPath.set('/events', 'calendar')
byPath.set('/terms', 'terms')
byPath.set('/confirmation', 'confirmation')
byPath.set('/donate', 'fundraising')

export function pageForPath(pathname: string): Page | null {
  if (!pathname.startsWith('/') || pathname.startsWith('//')) return null
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  return byPath.get(path) ?? null
}

export const pageTitles: Record<Page, string> = {
  home: 'Home', about: 'About', people: 'People', volunteer: 'Volunteer',
  membership: 'Membership', bylaws: 'Proposed founding bylaws', riskPolicies: 'Safety policies and forms', calendar: 'Calendar and events', account: 'Account', signup: 'Volunteer sign-up',
  profile: 'My profile', forum: 'Community forum', terms: 'Terms and privacy',
  confirmation: 'Volunteer confirmation', fundraising: 'Fundraising', meetingArchive: 'Meeting archive', finance: 'Financial accountability',
}
