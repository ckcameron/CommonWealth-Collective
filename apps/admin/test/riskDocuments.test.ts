import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
const root=new URL('../../../',import.meta.url)
const read=(file:string)=>readFileSync(new URL(file,root),'utf8')
test('all nine blank canonical risk forms and policy are raw imports, not duplicated copies',()=>{
 const src=read('apps/admin/src/riskDocuments.ts')
 const names=readdirSync(new URL('docs/risk-forms/',root)).filter(n=>/^\d{2}-.*\.md$/.test(n)).sort()
 assert.equal(names.length,9)
 assert.equal((src.match(/\.md\?raw'/g)??[]).length,10)
 assert.match(src,/insurance-risk-management-policy\.md\?raw/)
 for(const name of names){
  assert.ok(src.includes('docs/risk-forms/'+name+'?raw'),name)
  assert.ok(src.includes("['"+name+"'"),name)
  assert.match(read('docs/risk-forms/'+name),/DRAFT \/ NOT ADOPTED \/ NOT FOR EXECUTION/)
  assert.ok(read('scripts/package-admin-release.sh').includes(name.slice(0,-3)),name)
 }
})
test('dashboard materials are read-only literal content, download canonical text, print only chosen document',()=>{
 const src=read('apps/admin/src/riskDocuments.ts')
 assert.doesNotMatch(src,/innerHTML|insertAdjacentHTML|fetch\(|localStorage|sessionStorage|<textarea|<form|<input/)
 assert.match(src,/preview\.textContent=selected\(\)\[2\]/)
 assert.match(src,/new Blob\(\[source\]/)
 assert.match(src,/URL\.revokeObjectURL/)
 assert.match(src,/window\.print\(\)/)
 assert.match(read('apps/admin/src/style.css'),/\.container>:not\(#risk-document-panel\)/)
 const main=read('apps/admin/src/main.ts')
 assert.match(main,/\$\{riskDocumentsMarkup\(\)\}/)
 assert.match(main,/bindRiskDocuments\(root\)/)
 assert.doesNotMatch(main,/writable\s*\?\s*riskDocumentsMarkup/)
})
