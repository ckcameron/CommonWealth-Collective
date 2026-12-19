import test from 'node:test'
import assert from 'node:assert/strict'
import { isAnonymousRead, isPrivateAdminRoute,
  normalizeRoles, canReadAdminPortal, canManageAdmin, sanitizeLogUrl,
  validateTicketInput, validateMonth, validateParticipantDeclaration,
} from '../src/security.js'

test('normalizes only known roles and removes duplicates', () => {
  assert.deepEqual(normalizeRoles(['member','manager','manager','root']), ['member','manager'])
})
test('directors can read the portal but cannot manage it', () => {
  assert.equal(canReadAdminPortal(['director']), true)
  assert.equal(canManageAdmin(['director']), false)
})
test('manager and admin can manage; ordinary members cannot', () => {
  assert.equal(canManageAdmin(['manager']), true)
  assert.equal(canManageAdmin(['admin']), true)
  assert.equal(canReadAdminPortal(['member']), false)
  assert.equal(canManageAdmin(['member']), false)
})
test('ticket validation rejects invalid category, priority, and lengths', () => {
  assert.match(validateTicketInput({category:'other',title:'valid title',description:'long enough description'}) ?? '', /category/)
  assert.match(validateTicketInput({category:'bug',priority:'critical',title:'valid title',description:'long enough description'}) ?? '', /priority/)
  assert.match(validateTicketInput({category:'bug',title:'no',description:'long enough description'}) ?? '', /title/)
  assert.match(validateTicketInput({category:'bug',title:'valid title',description:'short'}) ?? '', /description/)
  assert.equal(validateTicketInput({category:'bug',priority:'high',title:'valid title',description:'long enough description'}), null)
})
test('month parser accepts real YYYY-MM values and rejects malformed values', () => {
  assert.equal(validateMonth('2026-12'), true)
  for (const value of ['2026-00','2026-13','26-12','2026-1','1800-01','2201-01']) assert.equal(validateMonth(value), false)
})
test('participant declaration requires exact affirmative statement', () => {
  const declaration = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'
  assert.equal(validateParticipantDeclaration(declaration), true)
  assert.equal(validateParticipantDeclaration(declaration + ' '), false)
})

test('ticket validation handles omitted optional fields without accepting them', () => {
  assert.match(validateTicketInput({}) ?? '', /category/)
  assert.match(validateTicketInput({category:'bug'}) ?? '', /title/)
  assert.match(validateTicketInput({category:'bug',title:'valid title'}) ?? '', /description/)
})

test('request log URL omits query and fragment data',()=>{
  assert.equal(sanitizeLogUrl('/api/profile?email=private@example.com&token=secret#fragment'),'/api/profile')
  assert.equal(sanitizeLogUrl('/health/live'),'/health/live')
})


test('only named public GET/HEAD routes bypass authentication', () => {
  for (const route of ['/api/public/announcements', '/api/public/events', '/api/public/organizations']) {
    assert.equal(isAnonymousRead('GET', route), true)
    assert.equal(isAnonymousRead('HEAD', route), true)
    assert.equal(isAnonymousRead('POST', route), false)
  }
  for (const route of ['/api/public/', '/api/public/events/extra', '/api/events', '/api/admin/dashboard', '/api/profile']) {
    assert.equal(isAnonymousRead('GET', route), false)
  }
})
test('admin route templates are private-only', () => {
  assert.equal(isPrivateAdminRoute('/api/admin'), true)
  assert.equal(isPrivateAdminRoute('/api/admin/dashboard'), true)
  assert.equal(isPrivateAdminRoute('/api/admin/tickets/:ticketId'), true)
  assert.equal(isPrivateAdminRoute('/api/administrator'), false)
  assert.equal(isPrivateAdminRoute('/api/profile'), false)
})
