import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pageForPath, pagePaths } from '../src/lib/routes.ts'
import { proposedMembershipHours, proposedMembershipMinutes, currentAgreementVersion } from '../src/lib/governance.ts'

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('public draft bylaws remain unadopted, bookmarkable, linked, and included in the container',()=>{
  assert.equal(pageForPath('/bylaws'),'bylaws')
  assert.equal(pagePaths.bylaws,'/bylaws')
  assert.match(read('docs/proposed-founding-bylaws.md'),/NOT ADOPTED/)
  assert.match(read('src/Bylaws.tsx'),/proposed-founding-bylaws\.md\?raw/)
  const app=read('src/App.tsx')
  assert.match(app,/case 'bylaws':(?:(?!case ).)*<Bylaws\s*\/>/s)
  assert.ok((app.match(/href=\{pagePaths\.bylaws\}/g)??[]).length>=3)
  assert.match(read('Dockerfile.web'),/COPY docs\/proposed-founding-bylaws\.md/)
  assert.match(read('.dockerignore'),/!docs\/proposed-founding-bylaws\.md/)
})

test('proposed 20-hour target is informational, not an effective policy or membership grant',()=>{
  assert.equal(proposedMembershipHours,20)
  assert.equal(proposedMembershipMinutes,1200)
  assert.match(read('docs/proposed-founding-bylaws.md'),/20 membership-qualifying hours \(1,200 minutes\)/)
  assert.match(read('src/VolunteerWorkspace.tsx'),/draft target only; no membership eligibility is granted/)
  const api=read('apps/api/src/application.ts')
  assert.match(api,/approved_at IS NOT NULL AND effective_from<=current_date/)
  assert.match(api,/membership contribution criteria have not been adopted/)
})

test('material safety terms have matching display, agreement record version and documentation',()=>{
  for(const path of ['src/TermsPrivacy.tsx','docs/website-terms-and-privacy.md','apps/api/src/community.ts']) {
    assert.match(read(path),/2026-12-26-v5/,path)
  }
  const terms=read('src/TermsPrivacy.tsx')
  for(const word of ['Patriarchy','racism','sexism','ableism','homophobia','transphobia','admin@commonwealthcollective.website','negligence','non-waivable duties']) assert.ok(terms.includes(word),word)
})

test('age and residency requirements align across the user agreement, draft bylaws and signup',()=>{
  const bylaws=read('docs/proposed-founding-bylaws.md')
  const terms=read('src/TermsPrivacy.tsx')
  const agreement=read('docs/website-terms-and-privacy.md')
  for(const document of [bylaws,terms,agreement]){
    assert.match(document,/at least 18 years of age/)
    assert.match(document,/(at least 21|minimum age of 21)/)
    assert.match(document,/greater Los Angeles area or elsewhere in Southern California/)
    assert.match(document,/public resources/)
    assert.match(document,/independent/)
  }
  assert.match(read('src/Account.tsx'),/I affirm that I am at least 18 years of age and reside in the greater Los Angeles area or elsewhere in Southern California/)
  assert.match(bylaws,/including the initial members/)
  assert.match(bylaws,/must follow the fair procedures/)
  assert.match(read('src/App.tsx'),/All members, including founding members, must be at least 21/)
  assert.equal(currentAgreementVersion,'2026-12-26-v5')
  assert.match(read('src/App.tsx'),/r.version!==currentAgreementVersion/)
  assert.match(read('src/App.tsx'),/eligibilityAttested:true,riskAcknowledged:true/)
  assert.match(read('apps/api/src/community.ts'),/b\?\.eligibilityAttested!==true/)
})
