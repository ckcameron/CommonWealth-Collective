// Parse the untrusted JSON once before passing it to a parameterized query.
// An organization ID is only a claim: the route separately checks the
// authenticated user's active association and uses the stored organization name.
export const exchangeKinds = [
  'discussion',
  'skill_offer',
  'volunteer_need',
  'organization_need',
] as const
export function exchangeInput(input: unknown) {
  if (!input || typeof input !== 'object') return null
  const b = input as Record<string, unknown>
  const field = (k: string, max: number, required = false) => {
    const v = b[k]
    if (v === undefined || v === null || v === '')
      return required ? undefined : null
    if (
      typeof v !== 'string' ||
      !v.trim() ||
      v.length > max ||
      v.includes('\0')
    )
      return undefined
    return v.trim()
  }
  const title = field('title', 180, true),
    body = field('body', 12000, true),
    kind = b.exchange_kind ?? 'discussion'
  if (
    !title ||
    !body ||
    !exchangeKinds.includes(kind as (typeof exchangeKinds)[number])
  )
    return null
  const role = field('skill_role', 160, kind !== 'discussion'),
    location = field('location_label', 160),
    label = field(
      'organization_label',
      200,
      kind === 'organization_need' && !b.organization_id,
    ),
    organization = field('organization_id', 36)
  if ([role, location, label, organization].some((x) => x === undefined))
    return null
  if (
    organization &&
    (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      organization,
    ) ||
      kind !== 'organization_need')
  )
    return null
  const date = field('activity_date', 10)
  if (
    date === undefined ||
    (date &&
      (!/^20\d\d-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date))
  )
    return null
  if (
    kind === 'discussion' &&
    (role || location || label || organization || date)
  )
    return null
  return {
    title,
    body,
    kind,
    role,
    location,
    label,
    organization,
    date,
    slug:
      kind === 'skill_offer'
        ? 'skills-offered'
        : kind === 'discussion'
          ? null
          : 'help-needed',
  }
}
