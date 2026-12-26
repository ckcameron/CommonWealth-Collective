type Api=(url:string,init?:RequestInit)=>Promise<any>
type Entry={id:string;state:string;transaction_date:string;kind:'funding'|'expense';amount_cents:string;category:string;source_label:string;description:string;updated_at:string}
const route='/api/admin/finance'
const categories={
 funding:['donations','grants','dues','founder contributions','other funding'],
 expense:['formation and regulatory','hosting and domains','infrastructure','registered agent','bookkeeping','phone and email','data archiving','promotional materials','community programs','other expenses'],
}
export function parseDollars(raw:string):string|null{
 if(!/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(raw))return null
 const [whole,frac='']=raw.split('.'),cents=BigInt(whole!)*100n+BigInt(frac.padEnd(2,'0'))
 return cents>0n&&cents<=999999999999n?String(cents):null
}
const amount=(cents:string)=>{const n=BigInt(cents);return (n/100n).toString()+'.'+String(n%100n).padStart(2,'0')}
export function financialMarkup(writable:boolean){
 return '<section class="panel" id="finance-panel"><div class="panel-head"><div><p class="eyebrow">TRANSPARENCY / CASH ACCOUNTING</p><h2>FINANCIAL ACCOUNTABILITY</h2></div><button type="button" id="finance-refresh" class="quiet">LOAD RECORDS</button></div>'+
 '<p>Enter only settled cash transactions with exact dollar amounts. Use anonymous source labels for private donors; never enter banking, payment or contact details. Preview records must be fictional.</p><p role="status" id="finance-status"></p>'+
 '<label>Filter by month (optional)<input type="month" id="finance-month"></label><div><button id="finance-prev" type="button" disabled>Previous</button><span id="finance-page">Page 1</span><button id="finance-next" type="button" disabled>Next</button></div>'+
 '<label>Entry<select id="finance-select"><option value="">New entry / select an entry</option></select></label><div id="finance-detail"></div>'+
 (writable?'<form class="operations-form" id="finance-edit"><label>Cash receipt or payment date<input type="date" name="transaction_date" required></label><label>Kind<select name="kind"><option value="funding">Funding received</option><option value="expense">Expense paid</option></select></label>'+
 '<label>USD amount (exact dollars and cents)<input name="amount" inputmode="decimal" required maxlength="13" placeholder="0.00"></label><label>Category<select name="category" required></select></label>'+
 '<label>Public source or payee label<input name="source_label" required maxlength="160" placeholder="Anonymous donor / Hosting provider"></label><label class="wide">Public description<textarea name="description" required maxlength="2000"></textarea></label>'+
 '<label class="wide"><input type="checkbox" name="synthetic"> Entirely fictional test entry (required in test)</label><button type="submit" class="primary">SAVE PRIVATE DRAFT</button></form>'+
 '<form class="operations-form" id="finance-publish" hidden><label class="wide"><input type="checkbox" name="reviewed" required> I reviewed this saved entry and verified its amount, date and category against accounting records (or fictional test data).</label>'+
 '<label class="wide"><input type="checkbox" name="consentCleared" required> No private contact, bank or payment identifiers; any identifiable individuals have explicitly consented to public publication.</label>'+
 '<label class="wide"><input type="checkbox" name="synthetic"> Entirely fictional test entry (required in test)</label><button type="submit" class="primary">PUBLISH ENTRY</button></form><button id="finance-retract" type="button" hidden>RETRACT PUBLISHED ENTRY</button>':'<p>Director access is read-only.</p>')+'</section>'
}
export function bindFinancial(root:HTMLElement,api:Api,writable:boolean){
 const p=root.querySelector<HTMLElement>('#finance-panel')!,select=p.querySelector<HTMLSelectElement>('#finance-select')!,month=p.querySelector<HTMLInputElement>('#finance-month')!,detail=p.querySelector<HTMLElement>('#finance-detail')!,status=p.querySelector<HTMLElement>('#finance-status')!,prev=p.querySelector<HTMLButtonElement>('#finance-prev')!,next=p.querySelector<HTMLButtonElement>('#finance-next')!,edit=p.querySelector<HTMLFormElement>('#finance-edit'),publish=p.querySelector<HTMLFormElement>('#finance-publish'),retract=p.querySelector<HTMLButtonElement>('#finance-retract')
 let row:Entry|undefined,entries:Entry[]=[],page=1,hasMore=false,busy=false
 const field=(name:string)=>edit!.elements.namedItem(name) as HTMLInputElement
 const setCategories=()=>{if(edit){const kind=field('kind').value as keyof typeof categories;field('category').replaceChildren(...categories[kind].map(x=>new Option(x,x)))}}
 function show(entry?:Entry){
  row=entry;detail.textContent=entry?entry.transaction_date+' · '+entry.kind+' · $'+amount(entry.amount_cents)+' · '+entry.category+' · '+entry.source_label+' · '+entry.description+' · '+entry.state:''
  if(edit){edit.reset();edit.hidden=entry?.state==='published';if(entry)field('kind').value=entry.kind;setCategories()
   if(entry){field('amount').value=amount(entry.amount_cents);for(const key of ['transaction_date','category','source_label','description'] as const)field(key).value=entry[key]}}
  if(publish){publish.reset();publish.hidden=entry?.state!=='draft'}
  if(retract)retract.hidden=entry?.state!=='published'
 }
 async function load(id=''){
  const result=await api(route+'?page='+page+(month.value?'&month='+encodeURIComponent(month.value):''))
  entries=result.entries??[];hasMore=result.hasMore===true
  select.replaceChildren(new Option(writable?'New entry':'Select an entry',''),...entries.map(x=>new Option(x.transaction_date+' · '+x.kind+' · $'+amount(x.amount_cents)+' · '+x.source_label+' · '+x.state,x.id)))
  select.value=id;show(entries.find(x=>x.id===id))
  p.querySelector('#finance-page')!.textContent='Page '+page
 }
 async function run(work:()=>Promise<void>){
  if(busy)return;busy=true
  const buttons=[...p.querySelectorAll<HTMLButtonElement>('button')];buttons.forEach(b=>b.disabled=true);select.disabled=true;month.disabled=true
  status.textContent='Working…'
  try{await work();status.textContent='Done.'}catch(e){status.textContent=e instanceof Error?e.message:'Request failed.'}
  finally{busy=false;buttons.forEach(b=>b.disabled=false);select.disabled=false;month.disabled=false;prev.disabled=page===1;next.disabled=!hasMore}
 }
 p.querySelector('#finance-refresh')?.addEventListener('click',()=>void run(async()=>{page=1;await load()}))
 prev.addEventListener('click',()=>void run(async()=>{page--;await load()}))
 next.addEventListener('click',()=>void run(async()=>{page++;await load()}))
 month.addEventListener('change',()=>void run(async()=>{page=1;await load()}))
 select.addEventListener('change',()=>show(entries.find(x=>x.id===select.value)))
 if(!writable)return
 setCategories()
 field('kind').addEventListener('change',setCategories)
 edit?.addEventListener('input',()=>{if(publish)publish.hidden=true})
 edit?.addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
  const body:any={},values=new FormData(edit);body.amount_cents=parseDollars(String(values.get('amount')??''))
  if(!body.amount_cents)throw Error('Enter a positive exact USD amount with at most two decimal places.')
  body.synthetic=values.has('synthetic')
  for(const key of ['transaction_date','kind','category','source_label','description'])body[key]=String(values.get(key)??'')
  const saved=await api(route+(row?'/'+encodeURIComponent(row.id):''),{method:row?'PATCH':'POST',body:JSON.stringify(body)})
  month.value=saved.entry.transaction_date.slice(0,7);page=1;await load(saved.entry.id)
 })})
 publish?.addEventListener('submit',e=>{e.preventDefault();if(!row)return;void run(async()=>{
  const id=row!.id,values=new FormData(publish),body={reviewed:values.has('reviewed'),consentCleared:values.has('consentCleared'),synthetic:values.has('synthetic'),updated_at:row!.updated_at}
  await api(route+'/'+encodeURIComponent(id)+'/publish',{method:'POST',body:JSON.stringify(body)});await load(id)
 })})
 retract?.addEventListener('click',()=>{if(!row||!confirm('Retract this public financial record? Previously downloaded copies cannot be recalled.'))return;void run(async()=>{
  const id=row!.id;await api(route+'/'+encodeURIComponent(id)+'/retract',{method:'POST',body:'{}'});await load(id)
 })})
}
