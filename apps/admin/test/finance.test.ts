import {test} from 'node:test'
import assert from 'node:assert/strict'
import {financialMarkup,parseDollars} from '../src/finance.js'
test('parses exact decimal USD to integer cents without floating arithmetic',()=>{
 for(const [raw,expected] of [['0.01','1'],['1.1','110'],['1.01','101'],['9999999999.99','999999999999'],['12','1200']])assert.equal(parseDollars(raw!),expected)
 for(const invalid of ['0','0.00','1.001','-1','1e2','1,000','01','10000000000'])assert.equal(parseDollars(invalid),null)
})
test('directors have no financial editing or publication forms',()=>{
 const director=financialMarkup(false),manager=financialMarkup(true)
 assert.doesNotMatch(director,/id="finance-(?:edit|publish|retract)"/)
 assert.match(manager,/id="finance-edit"/)
 assert.match(manager,/id="finance-publish"/)
 assert.match(manager,/name="consentCleared"/)
})
