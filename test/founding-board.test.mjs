import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { foundingBoardCandidates } from '../src/lib/founding-board.ts'
test('public candidate roster does not represent an unaccepted invitation as a confirmed appointment',()=>{
 assert.equal(foundingBoardCandidates.length,1)
 const candidate=foundingBoardCandidates[0]
 assert.equal(candidate.name,'Hannah Bussmann')
 assert.match(candidate.role,/Co-founder.*Invited founding board member/)
 assert.match(candidate.status,/pending confirmation/)
 assert.deepEqual(Object.keys(candidate),['name','role','status'])
 for(const path of ['src/People.tsx','src/App.tsx']){
  assert.match(readFileSync(new URL('../'+path,import.meta.url),'utf8'),/foundingBoardCandidates\.map/)
 }
})
