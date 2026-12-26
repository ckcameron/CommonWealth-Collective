import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {currentAgreementVersion} from '../src/lib/governance.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('privacy promise is specific, excludes independent marketing, discloses necessary operations and is versioned',()=>{
  for(const path of ['src/TermsPrivacy.tsx','docs/website-terms-and-privacy.md']){
    const policy=read(path)
    assert.match(policy,/solely for organizational purposes/i)
    assert.match(policy,/unless the user specifically requests that disclosure/i)
    assert.match(policy,/do not[^.]+track users/i)
    assert.match(policy,/analytics tags or pixels/i)
    assert.match(policy,/imminent threat of serious harm/i)
    assert.match(policy,/valid legal process/i)
    assert.match(policy,/request metadata/i)
    assert.match(policy,/on our behalf/i)
    assert.match(policy,/2026-12-26-v5/)
  }
  assert.equal(currentAgreementVersion,'2026-12-26-v5')
  assert.match(read('apps/api/src/community.ts'),/agreementVersion = '2026-12-26-v5'/)
})
test('public display assets are local; public server denies unrelated third party embeds',()=>{
  const html=read('index.html'),css=read('src/styles.css'),server=read('infra/nginx/container.conf')
  assert.doesNotMatch(html,/fonts\.googleapis|fonts\.gstatic|preconnect/i)
  assert.doesNotMatch(css,/images\.unsplash|fonts\.googleapis|fonts\.gstatic/i)
  for (const f of ['fonts/barlow-condensed.woff','fonts/dm-mono.woff','fonts/dm-sans.woff','photos/hero.jpg','photos/stories.jpg','photos/volunteer.jpg']) assert.ok(existsSync(new URL('../src/assets/'+f,import.meta.url)),f)
  assert.doesNotMatch(server,/images\.unsplash|fonts\.googleapis|fonts\.gstatic|avatars\.githubusercontent/i)
  assert.match(server,/log_format safe '\$request_method \$status \$body_bytes_sent'/)
})
