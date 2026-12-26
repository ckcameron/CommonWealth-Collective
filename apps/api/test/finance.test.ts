import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'
import {readFileSync,readdirSync} from 'node:fs'
import {buildApp} from '../src/application.js'
import {financialDraft} from '../src/finance.js'
import type {Pool} from 'pg'
const data={transaction_date:'2025-01-01',kind:'funding',amount_cents:'101',category:'donations',source_label:'Fictional anonymous donor',description:'Fictional gift (test only)',synthetic:true}
test('validates exact positive cents, category, calendar date and synthetic test restriction',()=>{
 assert.equal(financialDraft(data,true)?.amount_cents,'101')
 for(const amount_cents of ['0','-1','1.00','001','1e2','1000000000000',1.5,1])assert.equal(financialDraft({...data,amount_cents},true),null)
 assert.equal(financialDraft({...data,transaction_date:'2025-02-30'},true),null)
 assert.equal(financialDraft({...data,category:'bookkeeping'},true),null)
 assert.equal(financialDraft({...data,synthetic:false},true),null)
})
test('public exact cents and consistent monthly summary; manager review, director read-only, environment segregation and audit',async t=>{
 const db=new PGlite({extensions:{pgcrypto}})
 t.after(()=>db.close())
 const root=new URL('../../../database/aurora/',import.meta.url)
 await db.exec('CREATE ROLE rds_iam NOLOGIN')
 for(const file of readdirSync(root).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(file,root),'utf8'))
 await db.exec(`INSERT INTO app_users(cognito_sub,display_name) VALUES('manager','Fictional Manager'),('director','Fictional Director'),('volunteer','Fictional Volunteer');
 INSERT INTO member_roles(user_id,role) SELECT id,cognito_sub FROM app_users WHERE cognito_sub IN ('manager','director'); SET ROLE cw_api;`)
 const connection={query:db.query.bind(db),release(){}}
 const pool={...connection,async connect(){return connection}} as unknown as Pool
 const verify=async(token?:string)=>{if(!token||!['manager','director','volunteer'].includes(token))throw Error('unauthorized');return {sub:token}}
 const env={LOG_LEVEL:'silent',DEPLOYMENT_ENVIRONMENT:'test'}
 const admin=await buildApp(pool,verify,{...env,API_SURFACE:'private'})
 const site=await buildApp(pool,verify,{...env,API_SURFACE:'public'})
 const production=await buildApp(pool,verify,{...env,API_SURFACE:'public',DEPLOYMENT_ENVIRONMENT:'production'})
 t.after(async()=>{await admin.close();await site.close();await production.close()})
 async function call(app:typeof site,method:'GET'|'POST'|'PATCH',url:string,who:string,expected:number,payload?:object){
  const r=await app.inject({method,url,headers:who?{authorization:who}:{},payload})
  assert.equal(r.statusCode,expected,url+' '+r.body)
  assert.equal(r.headers['cache-control'],'no-store')
  return r.json()
 }
 const a='/api/admin/finance',p='/api/public/finance'
 assert.deepEqual((await call(site,'GET',p,'',200)).months,[])
 await call(site,'GET',a,'manager',404)
 await call(admin,'GET',a,'volunteer',403)
 await call(admin,'POST',a,'director',403,data)
 await call(admin,'POST',a,'manager',400,{...data,synthetic:false})
 const row=(await call(admin,'POST',a,'manager',201,data)).entry
 assert.equal(row.amount_cents,'101')
 assert.deepEqual((await call(site,'GET',p,'',200)).entries,[])
 assert.equal((await call(admin,'GET',a,'director',200)).entries.length,1)
 await call(admin,'PATCH',a+'/'+row.id,'director',403,data)
 await call(admin,'POST',a+'/'+row.id+'/publish','director',403,{})
 await call(admin,'POST',a+'/'+row.id+'/publish','manager',400,{reviewed:true})
 await call(admin,'POST',a+'/'+row.id+'/publish','manager',409,{reviewed:true,consentCleared:true,synthetic:true,updated_at:'stale'})
 const publish=async(e:any)=>call(admin,'POST',a+'/'+e.id+'/publish','manager',200,{reviewed:true,consentCleared:true,synthetic:true,updated_at:e.updated_at})
 await publish(row)
 const second=(await call(admin,'POST',a,'manager',201,{...data,amount_cents:'10'})).entry
 await publish(second)
 const expense=(await call(admin,'POST',a,'manager',201,{...data,kind:'expense',category:'bookkeeping',amount_cents:'1',source_label:'Fictional vendor'})).entry
 await publish(expense)
 const feb=(await call(admin,'POST',a,'manager',201,{...data,transaction_date:'2025-02-01',amount_cents:'999999999999'})).entry
 await publish(feb)
 const ledger=await call(site,'GET',p+'?month=2025-01','',200)
 assert.deepEqual(ledger.months,[{month:'2025-02',funding_cents:'999999999999',expense_cents:'0',funding_count:'1',expense_count:'0'},{month:'2025-01',funding_cents:'111',expense_cents:'1',funding_count:'2',expense_count:'1'}])
 assert.equal(ledger.entries.length,3)
 assert.equal(ledger.entries[0].is_test,true)
 assert.equal(ledger.entries[0].created_by,undefined)
 assert.equal(ledger.entries[0].published_by,undefined)
 assert.equal((await call(site,'GET',p,'',200)).month,'2025-02')
 assert.deepEqual((await call(production,'GET',p,'',200)).entries,[])
 await call(site,'GET',p+'?month=2025-13','',400)
 await call(admin,'PATCH',a+'/'+row.id,'manager',409,data)
 await call(admin,'POST',a+'/'+row.id+'/retract','director',403,{})
 await call(admin,'POST',a+'/'+row.id+'/retract','manager',200,{})
 const revised=await call(site,'GET',p+'?month=2025-01','',200)
 assert.equal(revised.months[1].funding_cents,'10')
 assert.ok(!revised.entries.some((x:any)=>x.id===row.id))
 const edit=(await call(admin,'PATCH',a+'/'+row.id,'manager',200,{...data,amount_cents:'123'})).entry
 assert.equal(edit.state,'draft')
 await publish(edit)
 await db.exec('RESET ROLE')
 const audits=await db.query("SELECT before_state,after_state FROM admin_audit_log WHERE target_table='financial_entries'")
 assert.equal(audits.rows.length,11)
 assert.doesNotMatch(JSON.stringify(audits.rows),/Fictional gift|Fictional anonymous donor/)
})
