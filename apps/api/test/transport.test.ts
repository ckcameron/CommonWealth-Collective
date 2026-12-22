import {test} from 'node:test'
import assert from 'node:assert/strict'
import {databaseTLS} from '../src/transport.js'
test('strict database connections allow only hybrid key establishment',()=>{
  const strict=databaseTLS('',true)
  assert.equal(strict.ecdhCurve,'X25519MLKEM768')
  assert.equal(strict.minVersion,'TLSv1.3')
  assert.equal(strict.rejectUnauthorized,true)
  assert.ok(databaseTLS('',false).ecdhCurve.startsWith('X25519MLKEM768:'))
})
