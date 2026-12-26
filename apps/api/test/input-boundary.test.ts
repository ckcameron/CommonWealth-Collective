import test from 'node:test'
import assert from 'node:assert/strict'
import { validateMonth, validateTicketInput } from '../src/security.js'

test('rejects malformed runtime JSON without throwing in ticket or month validation', () => {
  for (const value of [undefined, null, 42, [], 'not an object']) {
    assert.equal(validateTicketInput(value), 'invalid ticket')
    assert.equal(validateMonth(value), false)
  }
  assert.equal(validateTicketInput({category: ['bug']}), 'invalid category')
  assert.equal(validateTicketInput({category: 'bug', priority: null}), 'invalid priority')
  assert.equal(validateTicketInput({category: 'bug', priority: ['high']}), 'invalid priority')
  assert.equal(validateTicketInput({category: 'bug', title: {value: 'valid title'}}), 'invalid title')
  assert.equal(validateTicketInput({category: 'bug', title: 'valid title', description: ['long enough']}), 'invalid description')
  assert.equal(validateTicketInput({category: 'bug', title: '  valid title  ', description: '  long enough  '}), null)
  assert.equal(validateMonth(['2026-12']), false)
})
