import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../src/lib/api.ts'

test('only same-origin API paths receive the access token', async t => {
  const session = { accessToken: 'test' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  await assert.rejects(api(session, '//example.org/api/profile'))
  assert.equal(fetch.mock.callCount(), 0)
  await api(session, '/api/profile', 'PUT', { biography: 'Test' })
  const [path, init] = fetch.mock.calls[0].arguments
  assert.equal(path, '/api/profile')
  assert.equal(init.headers.get('Authorization'), 'Bearer test')
  assert.equal(init.redirect, 'error')
  assert.equal(init.mode, 'same-origin')
  assert.equal(init.body, '{"biography":"Test"}')
  await api(null, '/api/public/events')
  assert.equal(fetch.mock.calls[1].arguments[1].headers.has('Authorization'), false)
})

test('HTML fallback and database errors do not become data or user-facing details', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('<html/>'))
  await assert.rejects(api(null, '/api/public/events'), /Service unavailable/)
  fetch.mock.mockImplementation(async () => Response.json({ error: 'private details' }, { status: 500 }))
  await assert.rejects(api(null, '/api/public/events'), /Service unavailable/)
})
