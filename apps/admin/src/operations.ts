import { escapeHtml, formatHours } from './security'

type Api = (path:string, init?:RequestInit)=>Promise<any>
type Values = Pick<FormData,'get'>
type Action = 'event'|'announcement'|'notes'|'conference'|'ledger'|'verify'|'moderate'
const value=(v:Values,k:string)=>String(v.get(k)??'').trim()
const optional=(v:Values,k:string)=>value(v,k)||null
function date(v:Values,k:string,required=false) {
  const raw=value(v,k)
  if(!raw&&!required)return null
  const result=new Date(raw)
  if(!Number.isFinite(result.getTime()))throw new Error('Enter a valid date and time.')
  return result.toISOString()
}
function interval(v:Values) {
  const starts_at=date(v,'starts_at',true)!,ends_at=date(v,'ends_at',true)!
  if(Date.parse(ends_at)<=Date.parse(starts_at))throw new Error('End must be after start.')
  return {starts_at,ends_at}
}
function id(v:Values,key:string) {
  const raw=value(v,key)
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw))throw new Error('Select a valid record.')
  return raw
}
function integer(v:Values,key:string) {
  const raw=value(v,key),n=Number(raw)
  if(!raw||!Number.isSafeInteger(n))throw new Error('Enter whole minutes.')
  return n
}
export function operationRequest(action:Action,v:Values,timezone:string) {
  const post=(path:string,body:object)=>({path,method:'POST',body})
  switch(action) {
    case 'event':return post('/api/admin/events',{title:value(v,'title'),description:value(v,'description'),...interval(v),timezone_name:timezone,location_label:optional(v,'location_label'),visibility:value(v,'visibility'),status:value(v,'status')})
    case 'announcement':{
      const publish_at=date(v,'publish_at'),expires_at=date(v,'expires_at')
      if(publish_at&&expires_at&&Date.parse(expires_at)<=Date.parse(publish_at))throw new Error('Expiry must follow publication.')
      return post('/api/admin/announcements',{title:value(v,'title'),body:value(v,'body'),published:value(v,'published')==='yes',publish_at,expires_at})
    }
    case 'notes':return post('/api/admin/meeting-notes',{title:value(v,'title'),notes_markdown:value(v,'notes_markdown'),visibility:value(v,'visibility'),published:value(v,'published')==='yes'})
    case 'conference':return post('/api/admin/web-conferences',{title:value(v,'title'),...interval(v),join_url:value(v,'join_url'),visibility:value(v,'visibility')})
    case 'ledger':{
      const minutes=integer(v,'minutes')
      if(!minutes||Math.abs(minutes)>100000)throw new Error('Enter a nonzero adjustment within 100,000 minutes.')
      return post('/api/admin/membership-ledger',{user_id:id(v,'user_id'),minutes,reason:value(v,'reason')})
    }
    case 'verify':{
      const outcome=value(v,'outcome')
      const verified_minutes=outcome==='partially_confirmed'?integer(v,'verified_minutes'):null
      if(verified_minutes!==null&&verified_minutes<=0)throw new Error('Partially confirmed time must be positive.')
      return post('/api/admin/activities/'+id(v,'activity_id')+'/verify',{outcome,verified_minutes,note:optional(v,'note')})
    }
    case 'moderate':{
      const kind=value(v,'kind')
      if(kind!=='posts'&&kind!=='replies')throw new Error('Select posts or replies.')
      return {path:'/api/admin/forum/'+kind+'/'+id(v,'record_id'),method:'PATCH',body:{status:value(v,'status')}}
    }
  }
}

const textField=(name:string,label:string,max:number,required=true,min=1)=>`<label>${label}<input name="${name}" maxlength="${max}" minlength="${min}" ${required?'required':''}></label>`
const area=(name:string,label:string,max:number,required=true)=>`<label class="wide">${label}<textarea name="${name}" maxlength="${max}" ${required?'required':''}></textarea></label>`
const select=(name:string,label:string,options:string[])=>`<label>${label}<select name="${name}">${options.map(x=>`<option value="${x}">${x.replaceAll('_',' ')}</option>`).join('')}</select></label>`
const time=(name:string,label:string,required=false)=>`<label>${label}<input type="datetime-local" name="${name}" ${required?'required':''}></label>`
const when=()=>time('starts_at','Start (local time)',true)+time('ends_at','End (local time)',true)
const visibility=()=>select('visibility','Audience',['members','directors','manager'])
const publish=()=>select('published','Publish',['no','yes'])
const form=(action:Action,fields:string,button:string)=>`<form class="operations-form" data-operation="${action}">${fields}<button class="primary" type="submit">${button}</button><p class="operation-status" role="status"></p></form>`
const panel=(title:string,content:string)=>`<details class="operations-section"><summary>${title}</summary>${content}</details>`

export function operationsMarkup(writable:boolean) {
  const readers=panel('Volunteer directory and membership applications','<p class="muted">Contains private volunteer contact information. Access only for organizational purposes.</p><button class="quiet" type="button" data-load="members">Load directory and applications</button><div data-result="members"></div>')
  if(!writable)return `<section class="panel"><h2>PRIVATE RECORDS</h2>${readers}<p>Director access is read-only.</p></section>`
  return `<section class="panel"><h2>OPERATIONS &amp; PUBLISHING</h2>
    ${readers}
    ${panel('Review submitted volunteer hours','<button type="button" class="quiet" data-load="reviews">Load review queue</button><div data-result="reviews"></div>')}
    ${panel('Membership-qualifying hour adjustment','<p class="muted">Enter a documented adjustment in whole minutes. This is a separate membership ledger, not certification of volunteer hours. Use a negative entry to correct earlier adjustments.</p>'+form('ledger',textField('user_id','Volunteer record ID (from directory)',36)+ '<label>Adjustment in minutes<input name="minutes" type="number" min="-100000" max="100000" step="1" required></label>'+area('reason','Reason and supporting record reference',2000),'RECORD ADJUSTMENT'))}
    ${panel('Create a calendar event',form('event',textField('title','Title',180)+area('description','Description',5000)+when()+textField('location_label','Location',250,false)+select('visibility','Audience',['public','members'])+select('status','Event status',['draft','published','completed','cancelled']),'CREATE EVENT'))}
    ${panel('Post an announcement',form('announcement',textField('title','Title',180)+area('body','Public notice',10000)+publish()+time('publish_at','Publish at (optional)')+time('expires_at','Expire at (optional)'),'SAVE ANNOUNCEMENT'))}
    ${panel('Schedule a virtual member meeting','<p class="muted">Create a meeting in Zoom, Google Meet, Teams or Whereby first, then register its approved HTTPS joining link here. Private links are never part of the public calendar.</p>'+form('conference',textField('title','Title',180)+when()+'<label class="wide">Conference joining URL<input name="join_url" type="url" maxlength="4096" required></label>'+visibility(),'SCHEDULE MEETING'))}
    ${panel('Post meeting notes',form('notes',textField('title','Title',180)+area('notes_markdown','Notes (plain text)',50000)+visibility()+publish(),'SAVE MEETING NOTES'))}
    ${panel('Moderate discussion','<p class="muted">Review published posts and replies. For previously hidden records, use the record ID. Removed records are retained for audit purposes.</p><button type="button" class="quiet" data-load="forum">Load discussions</button><div data-result="forum"></div>'+form('moderate',select('kind','Record type',['posts','replies'])+textField('record_id','Record ID',36)+select('status','New status',['hidden','removed','published']),'UPDATE MODERATION STATUS'))}
  </section>`
}

export function directoryMarkup(members:any[],applications:any[]){
  const entries=members.map(m=>`<details><summary>${escapeHtml(m.display_name)} · ${formatHours(m.qualifying_minutes)} qualifying</summary><dl><dt>Record ID</dt><dd><code>${escapeHtml(m.id)}</code></dd><dt>Account email</dt><dd>${escapeHtml(m.email??'Not provided')}</dd><dt>Contact email / phone / website</dt><dd>${escapeHtml([m.contact_email,m.contact_phone,m.contact_website].filter(Boolean).join(' · ')||'Not provided')}</dd><dt>Biography / interests / skills</dt><dd>${escapeHtml([m.biography,m.interests,m.skills_offered].filter(Boolean).join(' · ')||'Not provided')}</dd></dl></details>`).join('')
  const apps=applications.map(a=>`<article><strong>${escapeHtml(a.display_name)} — ${escapeHtml(a.status)}</strong><p>${escapeHtml(a.statement)}</p><small>${escapeHtml(a.id)}</small></article>`).join('')
  return `<h3>VOLUNTEERS</h3>${entries||'<p>No volunteer records.</p>'}<h3>MEMBERSHIP APPLICATIONS</h3>${apps||'<p>No applications.</p>'}`
}
export function reviewMarkup(rows:any[]){
  return rows.map(a=>`<article class="review-record"><h3>${escapeHtml(a.title)} — ${escapeHtml(a.display_name)}</h3><p>${escapeHtml(a.description)}</p><p>${escapeHtml(a.started_at)} – ${escapeHtml(a.ended_at)} · Claimed: ${formatHours(a.duration_minutes)}</p><p>Previous outcome: ${escapeHtml(a.latest_outcome??'Not reviewed')}</p>${form('verify',`<input type="hidden" name="activity_id" value="${escapeHtml(a.id)}">`+select('outcome','Review outcome',['unable_to_verify','disputed','confirmed','partially_confirmed'])+'<label>Verified minutes (partial confirmation only)<input name="verified_minutes" type="number" min="1" step="1" max="1440"></label>'+area('note','Evidence and review note',2000),'SAVE REVIEW')}</article>`).join('')||'<p>No submitted activities are awaiting review.</p>'
}

function moderationForm(kind:'posts'|'replies',recordId:string) {
  return form('moderate',`<input type="hidden" name="kind" value="${kind}"><input type="hidden" name="record_id" value="${escapeHtml(recordId)}">`+select('status','New status',['hidden','removed','published']),'UPDATE STATUS')
}
export function discussionMarkup(posts:any[]) {
  return posts.map(p=>`<article class="review-record"><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.body)}</p><p><small>Record ID: ${escapeHtml(p.id)}</small></p>${moderationForm('posts',p.id)}<button type="button" data-replies="${escapeHtml(p.id)}" class="quiet">Load replies</button><div data-reply-result></div></article>`).join('')||'<p>No published discussions.</p>'
}
export function repliesMarkup(replies:any[]) {
  return replies.map(r=>`<article><p>${escapeHtml(r.body)}</p><small>Record ID: ${escapeHtml(r.id)}</small>${moderationForm('replies',r.id)}</article>`).join('')||'<p>No published replies.</p>'
}

export function bindOperations(root:HTMLElement,api:Api,writable:boolean){
  root.querySelectorAll<HTMLButtonElement>('button[data-load]').forEach(button=>button.addEventListener('click',async()=>{
    const kind=button.dataset.load
    if(kind!=='members'&&!writable)return
    const target=root.querySelector<HTMLElement>(`[data-result="${kind}"]`)!
    button.disabled=true
    target.textContent='Loading…'
    try{
      if(kind==='members'){
        const [members,applications]=await Promise.all([api('/api/admin/members'),api('/api/admin/membership/applications')])
        target.innerHTML=directoryMarkup(members.members??[],applications.applications??[])
      }else if(kind==='forum'){
        const response=await api('/api/forum')
        target.innerHTML=discussionMarkup(response.posts??[])
      }else{
        const response=await api('/api/admin/activity-review')
        target.innerHTML=reviewMarkup(response.activities??[])
      }
    }catch(error){target.textContent=(error as Error).message}
    finally{button.disabled=false}
  }))
  if(!writable)return
  // Delegation also covers review forms created after the queue is fetched.
  const panel=root.querySelector<HTMLElement>('.operations-section')?.parentElement
  panel?.addEventListener('click',async event=>{
    if(!(event.target instanceof HTMLButtonElement)||!event.target.dataset.replies)return
    const button=event.target
    const postId=button.dataset.replies!
    const target=button.parentElement?.querySelector<HTMLElement>('[data-reply-result]')
    if(!target||button.disabled||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(postId))return
    button.disabled=true
    target.textContent='Loading replies…'
    try{const result=await api('/api/forum/'+postId+'/replies');target.innerHTML=repliesMarkup(result.replies??[])}
    catch(error){target.textContent=(error as Error).message}
    finally{button.disabled=false}
  })
  panel?.addEventListener('submit',async event=>{
    const target=event.target
    if(!(target instanceof HTMLFormElement)||!target.dataset.operation)return
    event.preventDefault()
    const button=target.querySelector<HTMLButtonElement>('button[type="submit"]')!
    if(button.disabled)return
    const status=target.querySelector<HTMLElement>('.operation-status')!
    button.disabled=true
    status.textContent='Saving…'
    try{
      const {path,method,body}=operationRequest(target.dataset.operation as Action,new FormData(target),Intl.DateTimeFormat().resolvedOptions().timeZone)
      await api(path,{method,body:JSON.stringify(body)})
      target.reset()
      status.textContent='Saved. Refresh the relevant records to see the updated state.'
    }catch(error){status.textContent=(error as Error).message;button.disabled=false}
    // Prevent accidental duplicate entries. Reload the dashboard for another operation.
  })
}
