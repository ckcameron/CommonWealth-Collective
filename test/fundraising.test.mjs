import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fundraisingGoal, pledgeLink, tiers, tierTotal, feeSources } from '../src/lib/fundraising.ts'
import { pageForPath, pagePaths } from '../src/lib/routes.ts'

test('budget stages add to exactly $5,000 and README shows same staged goals',()=>{
  const subtotals=tiers.map(tierTotal)
  assert.deepEqual(subtotals,[1000,1800,1200,1000])
  assert.equal(subtotals.reduce((a,b)=>a+b,0),fundraisingGoal)
  assert.equal(fundraisingGoal,5000)
  assert.ok(tiers.flatMap(t=>t.items).every(item=>Number.isInteger(item.amount)&&item.amount>0))
  assert.equal(tiers[0].items.filter(item=>'fee' in item).reduce((a,item)=>a+item.amount,0),700)
  const readme=readFileSync(new URL('../README.md',import.meta.url),'utf8')
  for(const amount of ['$1,000','$1,800','$2,800','$1,200','$4,000','$5,000']) assert.ok(readme.includes(amount))
  for(const source of feeSources)assert.ok(readme.includes(source.url))
  assert.ok(readme.includes(pledgeLink))
  const insurance=tiers.flatMap(t=>[...t.items]).find(item=>item.label==='Organizational insurance (initial first-year allowance)')
  assert.equal(insurance?.amount,600)
  assert.ok(readme.includes(insurance.label+' $'+insurance.amount))
})
test('fundraising and donate alias are same-origin and only official pledge contact is offered',()=>{
  assert.equal(pagePaths.fundraising,'/fundraising')
  assert.equal(pageForPath('/fundraising'),'fundraising')
  assert.equal(pageForPath('/donate'),'fundraising')
  assert.match(pledgeLink,/^mailto:admin@commonwealthcollective\.website\?subject=/)
})
