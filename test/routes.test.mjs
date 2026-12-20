import test from 'node:test'
import assert from 'node:assert/strict'
import { pageForPath, pagePaths, pageTitles } from '../src/lib/routes.ts'

test('every public and member page has an exact bookmarkable path', () => {
  for (const [page, path] of Object.entries(pagePaths)) {
    assert.equal(pageForPath(path), page)
    assert.ok(pageTitles[page])
    assert.equal(pageForPath(path === '/' ? path : path + '/'), page)
  }
  assert.equal(pagePaths.confirmation, '/volunteer-confirmation')
  assert.equal(pagePaths.terms, '/terms-and-privacy')
})
test('unknown, administrative, and external paths are not navigable', () => {
  for (const path of ['/admin', '/api/admin', '/.env', '//evil.example', '/__proto__',
    'https://evil.example', '/people/anything', '/%61dmin', '/not-a-page']) {
    assert.equal(pageForPath(path), null, path)
  }
})
test('legacy natural paths resolve to the corresponding page', () => {
  assert.equal(pageForPath('/events'), 'calendar')
  assert.equal(pageForPath('/terms'), 'terms')
  assert.equal(pageForPath('/confirmation'), 'confirmation')
})
