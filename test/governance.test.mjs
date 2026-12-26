import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pageForPath, pagePaths } from '../src/lib/routes.ts'
import { proposedMembershipHours, proposedMembershipMinutes } from '../src/lib/governance.ts'

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('public draft bylaws remain unadopted, bookmarkable, linked, and included in the container',()=>{
  assert.equal(pageForPath('/bylaws'),'bylaws')
  assert.equal(pagePaths.bylaws,'/bylaws')
  assert.match(read('docs/proposed-founding-bylaws.md'),/NOT ADOPTED/)
  assert.match(read('src/Bylaws.tsx'),/proposed-founding-bylaws\.md\?raw/)
  const app=read('src/App.tsx')
  assert.match(app,/page === 'bylaws'/)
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
    assert.match(read(path),/2026-12-25-v2/,path)
  }
  const terms=read('src/TermsPrivacy.tsx')
  for(const word of ['Patriarchy','racism','sexism','ableism','homophobia','transphobia','admin@commonwealthcollective.website','negligence','non-waivable duties']) assert.ok(terms.includes(word),word)
})
