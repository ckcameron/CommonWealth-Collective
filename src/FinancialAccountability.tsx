import {useEffect,useState} from 'react'
import {api} from './lib/api'
import './MeetingArchive.css'
import './FinancialAccountability.css'

type Month={month:string;funding_cents:string;expense_cents:string;funding_count:string;expense_count:string}
type Entry={id:string;transaction_date:string;kind:'funding'|'expense';amount_cents:string;category:string;source_label:string;description:string}
type Ledger={months:Month[];month:string|null;entries:Entry[];hasMore:boolean;is_test:boolean;currency:string}
export function dollars(cents:string){
 const n=BigInt(cents)
 return '$'+(n/100n).toLocaleString('en-US')+'.'+String(n%100n).padStart(2,'0')
}
export function FinancialAccountability(){
 const [monthWindow,setMonthWindow]=useState(1)
 const [month,setMonth]=useState(''),[page,setPage]=useState(1),[ledger,setLedger]=useState<Ledger|null>(null),[error,setError]=useState(false)
 useEffect(()=>{let live=true;setError(false);setLedger(null)
  api<Ledger>(null,'/api/public/finance?page='+page+(month?'&month='+encodeURIComponent(month):'')).then(r=>{if(live)setLedger(r)}).catch(()=>{if(live)setError(true)})
  return()=>{live=false}},[month,page])
 return <section className="public-meeting-archive section-pad">
  <h2>EVERY DOLLAR. IN THE OPEN.</h2>
  <p>Our commitment is to account publicly for organizational funding received and expenses paid, month by month, in exact US dollars. Donor identities are withheld unless publication has been explicitly authorized. No bank or payment details are published.</p>
  <p>These are the reviewed, published cash movements, not a fundraising projection, bank balance, or audited financial statement. Unpublished or unreconciled transactions are not represented.</p>
  {error?<p role="alert">Financial records are temporarily unavailable.</p>:!ledger?<p role="status">Loading financial records…</p>:<>
   {ledger.is_test&&<p role="status"><strong>TEST ENVIRONMENT — Fictional entries only; not actual organizational finances.</strong></p>}
   {!ledger.months.length?<p>No financial records have been published yet. This does not mean that no funding or expenses exist.</p>:<>
    <h3>MONTHLY FUNDING AND EXPENSES</h3>
    <div className="financial-table"><table><thead><tr><th>Month</th><th scope="col">Published funding</th><th scope="col">Published expenses</th></tr></thead>
     <tbody>{ledger.months.slice((monthWindow-1)*4,monthWindow*4).map(row=><tr key={row.month}><th scope="row"><button className="archive-toggle" type="button" onClick={()=>{setMonth(row.month);setPage(1)}}>{row.month}</button></th>
     <td>{row.funding_count==='0'?'No published entries':dollars(row.funding_cents)}</td><td>{row.expense_count==='0'?'No published entries':dollars(row.expense_cents)}</td></tr>)}</tbody>
    </table></div>
    {ledger.months.length>4&&<nav aria-label="Monthly totals pagination"><button disabled={monthWindow===1} onClick={()=>setMonthWindow(v=>v-1)}>Earlier page</button><span>Months page {monthWindow} of {Math.ceil(ledger.months.length/4)}</span><button disabled={monthWindow*4>=ledger.months.length} onClick={()=>setMonthWindow(v=>v+1)}>More months</button></nav>}
    <h3>ITEMIZED RECORDS — {ledger.month}</h3>
    {ledger.entries.length===0?<p>No entries published for this period.</p>:ledger.entries.map(entry=><article className="archive-entry" key={entry.id}>
     <header><time dateTime={entry.transaction_date}>{entry.transaction_date}</time><strong>{entry.kind==='funding'?'FUNDING RECEIVED':'EXPENSE PAID'}</strong></header>
     <h3>{dollars(entry.amount_cents)}</h3><h4>{entry.category} · {entry.source_label}</h4>{entry.description.length>140?<details><summary>Read entry description</summary><p>{entry.description}</p></details>:<p>{entry.description}</p>}
    </article>)}
    <nav aria-label="Financial record pagination"><button disabled={page===1} onClick={()=>setPage(page-1)}>PREVIOUS</button><span>Page {page}</span><button disabled={!ledger.hasMore} onClick={()=>setPage(page+1)}>NEXT</button></nav>
   </>}
  </>}
 </section>
}
