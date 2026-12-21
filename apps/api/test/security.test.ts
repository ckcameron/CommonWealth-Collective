import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeConferenceUrl, normalizeRoles, canReadAdminPortal, canManageAdmin, sanitizeLogUrl,
  validateTicketInput, validateMonth, validateParticipantDeclaration,
  certificationIssuanceEnabled, approvedCertificationSigner,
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

const approvedHash = 'a'.repeat(64)
const certificationEnv = {
  DEPLOYMENT_ENVIRONMENT: 'production',
  API_SURFACE: 'private',
  CERTIFICATION_ISSUANCE_ENABLED: 'true',
  CERTIFICATION_APPROVED_SIGNATURE_SHA256: approvedHash,
}
const authorizedSigner = {
  name: 'CK Cameron', title: 'Founder and Executive Director',
  signature_asset_status: 'verified', signature_object_key: 'signatures/founder.png',
  signature_sha256: approvedHash,
}
test('official certifications require explicit production/private enablement and an approved digest', () => {
  assert.equal(certificationIssuanceEnabled(certificationEnv), true)
  for (const env of [
    {}, { ...certificationEnv, DEPLOYMENT_ENVIRONMENT: 'test' },
    { ...certificationEnv, API_SURFACE: 'public' },
    { ...certificationEnv, CERTIFICATION_ISSUANCE_ENABLED: 'false' },
    { ...certificationEnv, CERTIFICATION_APPROVED_SIGNATURE_SHA256: '' },
    { ...certificationEnv, CERTIFICATION_APPROVED_SIGNATURE_SHA256: undefined },
    { ...certificationEnv, CERTIFICATION_APPROVED_SIGNATURE_SHA256: 'z'.repeat(64) },
  ]) assert.equal(certificationIssuanceEnabled(env), false)
})
test('signature metadata must match the independently pinned verified digest', () => {
  assert.equal(approvedCertificationSigner(authorizedSigner, certificationEnv), true)
  for (const signer of [
    null, 'signature', {},
    { ...authorizedSigner, name: '' }, { ...authorizedSigner, name: 'n'.repeat(201) },
    { ...authorizedSigner, title: undefined }, { ...authorizedSigner, title: ' ' },
    { ...authorizedSigner, title: 't'.repeat(201) },
    { ...authorizedSigner, signature_asset_status: 'not_configured' },
    { ...authorizedSigner, signature_sha256: 'b'.repeat(64) },
    { ...authorizedSigner, signature_object_key: null },
    { ...authorizedSigner, signature_object_key: 'https://external.example/image.png' },
    { ...authorizedSigner, signature_object_key: 'signatures/../image.png' },
    { ...authorizedSigner, signature_object_key: 'signatures/./image.png' },
    { ...authorizedSigner, signature_object_key: 'signatures//image.png' },
  ]) assert.equal(approvedCertificationSigner(signer, certificationEnv), false)
  assert.equal(approvedCertificationSigner(authorizedSigner, {...certificationEnv, DEPLOYMENT_ENVIRONMENT:'test'}), false)
})


test('conference links must use approved HTTPS origins without credentials or nonstandard ports',()=>{
  for (const url of ['https://meet.google.com/abc-defg-hij','https://us02web.zoom.us/j/1','https://teams.microsoft.com/l/meetup-join/1','https://whereby.com/example']) {
    assert.equal(normalizeConferenceUrl(url),url)
  }
  for (const value of [null,42,'not a url','http://zoom.us/j/1','javascript:alert(1)','https://zoom.us.evil.invalid/j/1','https://evilzoom.us/j/1','https://user@zoom.us/j/1','https://user:pass@zoom.us/j/1','https://zoom.us:444/j/1','https://zoom.us@evil.invalid/j/1','https://zoom.us/'+ 'x'.repeat(4096)]) {
    assert.equal(normalizeConferenceUrl(value),null)
  }
})
