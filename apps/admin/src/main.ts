import { riskDocumentsMarkup,bindRiskDocuments } from './riskDocuments'
import { operationsMarkup, bindOperations } from './operations'
import { financialMarkup,bindFinancial } from './finance'
import { meetingArchiveMarkup, bindMeetingArchive } from './meetingArchive'
import { AuthenticationDetails, CognitoUser, CognitoUserPool } from 'amazon-cognito-identity-js'
import { escapeHtml, formatHours, isAdminWriter } from './security'
import './style.css'

declare global { interface ImportMetaEnv { readonly VITE_COGNITO_USER_POOL_ID: string; readonly VITE_COGNITO_CLIENT_ID: string } }
const poolId = import.meta.env.VITE_COGNITO_USER_POOL_ID
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID
const root = document.querySelector<HTMLDivElement>('#app')!
let cognitoUser: CognitoUser | undefined
let accessToken = ''
const tokenMemory = new Map<string,string>()
const memoryStorage = {
  setItem: (key:string,value:string) => { tokenMemory.set(key,value); return value },
  getItem: (key:string) => tokenMemory.get(key) ?? null,
  removeItem: (key:string) => { tokenMemory.delete(key) },
  clear: () => { tokenMemory.clear() },
  getAllKeys: () => [...tokenMemory.keys()],
  sync: (callback:()=>void) => callback(),
}
let roles: string[] = []

function shell(content: string) { root.innerHTML = `<div class="topbar"><div class="brand">CW<span>✳</span> / ADMIN</div><div class="topnote">PRIVATE OPERATIONS CONSOLE</div></div><main class="container">${content}</main><footer>COMMONWEALTH COLLECTIVE · BE EXCELLENT TO EACH OTHER · PRIVATE SYSTEM · <a href="https://commonwealthcollective.website/terms-and-privacy#terms" target="_blank" rel="noopener noreferrer">Terms of Use</a> · <a href="https://commonwealthcollective.website/terms-and-privacy#privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a> · <a href="https://commonwealthcollective.website/terms-and-privacy#agreement" target="_blank" rel="noopener noreferrer">Site Login / User Agreement</a></footer>` }
function loginView(error = '') {
  shell(`<section class="login"><p class="eyebrow">AUTHORIZED PERSONNEL ONLY</p><h1>ADMIN<br><em>ACCESS.</em></h1><p class="muted">Sign in with your organization account. Authenticator MFA is required.</p>${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}<form id="login"><label>Email<input name="username" type="email" autocomplete="username" required maxlength="254"></label><label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><button class="primary">AUTHENTICATE ↗</button></form><p class="tiny">Access is logged. Directors have read-only permissions.</p></section>`)
  root.querySelector<HTMLFormElement>('#login')!.addEventListener('submit', e => { e.preventDefault(); const form = new FormData(e.currentTarget as HTMLFormElement); authenticate(String(form.get('username')),String(form.get('password'))) })
}
function authenticate(username: string, password: string) {
  if (!poolId || !clientId) return loginView('Cognito configuration is missing. Contact the site administrator.')
  const pool = new CognitoUserPool({UserPoolId:poolId,ClientId:clientId,Storage:memoryStorage as any})
  cognitoUser = new CognitoUser({Username:username,Pool:pool})
  const details = new AuthenticationDetails({Username:username,Password:password})
  cognitoUser.authenticateUser(details,{
    onSuccess: result => { accessToken=result.getAccessToken().getJwtToken(); void loadDashboard() },
    onFailure: err => loginView(err.message ?? 'Authentication failed.'),
    totpRequired: () => totpView(),
    mfaSetup: () => loginView('Authenticator enrollment is required. Complete enrollment through the approved account setup process, then sign in again.'),
    newPasswordRequired: () => loginView('A password reset is required. Complete account recovery, then sign in again.')
  })
}
function totpView(error='') {
  shell(`<section class="login"><p class="eyebrow">MULTI-FACTOR AUTHENTICATION</p><h1>VERIFY<br><em>SESSION.</em></h1><p class="muted">Enter the current six-digit code from your registered authenticator app.</p>${error?`<p class="error">${escapeHtml(error)}</p>`:''}<form id="totp"><label>Authenticator code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required></label><button class="primary">VERIFY ↗</button></form></section>`)
  root.querySelector<HTMLFormElement>('#totp')!.addEventListener('submit',e=>{e.preventDefault();const code=String(new FormData(e.currentTarget as HTMLFormElement).get('code'));cognitoUser?.sendMFACode(code,{onSuccess:result=>{accessToken=result.getAccessToken().getJwtToken();void loadDashboard()},onFailure:err=>totpView(err.message??'Invalid code.')},'SOFTWARE_TOKEN_MFA')})
}
async function api(path:string, init:RequestInit={}) {
  const response=await fetch(path,{...init,headers:{'Authorization':`Bearer ${accessToken}`,'Content-Type':'application/json',...(init.headers??{})},credentials:'omit',mode:'same-origin',redirect:'error',cache:'no-store'})
  if(response.status===401){accessToken='';loginView('Your session expired. Sign in again.');throw new Error('Session expired')}
  if(!response.ok){
    const detail=response.status===409?(await response.json().catch(()=>null))?.error:null
    throw new Error(typeof detail==='string'?detail:'Request failed ('+response.status+')')
  }
  return response.json()
}
async function loadDashboard() {
  try {
    const [me,dashboard,ticketData]=await Promise.all([api('/api/me'),api('/api/admin/dashboard'),api('/api/admin/tickets')])
    roles=me.roles??[]
    if(!roles.some((r:string)=>['manager','director','admin'].includes(r))){accessToken='';loginView('This account is not authorized for the administration portal.');return}
    renderDashboard(me.profile,dashboard,ticketData.tickets??[])
  } catch(error) { if(accessToken) shell(`<p class="error">${escapeHtml((error as Error).message)}</p><button id="retry" class="primary">RETRY</button>`);root.querySelector('#retry')?.addEventListener('click',()=>void loadDashboard()) }
}
function renderDashboard(profile:any,data:any,tickets:any[]) {
  const writable=isAdminWriter(roles)
  const summary=data.summary??{}
  const table=(rows:any[])=>rows.map((r:any)=>`<tr><td>${escapeHtml(r.display_name)}</td><td>${formatHours(r.minutes)}</td></tr>`).join('')||'<tr><td colspan="2">No records yet</td></tr>'
  shell(`<section class="dash-head"><div><p class="eyebrow">OPERATIONS / VOLUNTEER IMPACT</p><h1>THE<br><em>COLLECTIVE.</em></h1><p class="muted">Signed in as ${escapeHtml(profile?.display_name??'authorized user')} · ${escapeHtml(roles.join(', '))}</p></div><button id="signout" class="quiet">SIGN OUT</button></section>
  <section class="metrics"><article><span>VOLUNTEERS</span><strong>${Number(summary.volunteers??0)}</strong></article><article><span>VERIFIED HOURS</span><strong>${formatHours(summary.verified_minutes)}</strong></article><article><span>SUBMITTED ACTIVITIES</span><strong>${Number(summary.submitted_activities??0)}</strong></article><article><span>COLLECTIVE BUILDING</span><strong>${formatHours(summary.collective_building_minutes)}</strong><small>Subset of submitted hours</small></article></section>
  <section class="columns"><article class="panel"><p class="eyebrow">MONTHLY LEADERS</p><table><thead><tr><th>VOLUNTEER</th><th>TIME</th></tr></thead><tbody>${table(data.monthlyLeaders??[])}</tbody></table></article><article class="panel"><p class="eyebrow">ALL-TIME LEADERS</p><table><thead><tr><th>VOLUNTEER</th><th>TIME</th></tr></thead><tbody>${table(data.allTimeLeaders??[])}</tbody></table></article></section>
  <section class="panel"><p class="eyebrow">MEMBERSHIP / ELIGIBLE TO APPLY</p><p class="muted">Eligibility is based on the currently approved policy threshold (${data.membershipThresholdMinutes===null?'not configured':formatHours(data.membershipThresholdMinutes)}). Eligibility does not confer membership.</p><table><thead><tr><th>MEMBER</th><th>QUALIFYING TIME</th></tr></thead><tbody>${(data.membershipEligibleToApply??[]).map((r:any)=>`<tr><td>${escapeHtml(r.display_name)}</td><td>${formatHours(r.qualifying_minutes)}</td></tr>`).join('')||'<tr><td colspan="2">No eligible applicants</td></tr>'}</tbody></table></section>
  <section class="panel"><div class="panel-head"><div><p class="eyebrow">SITE WORK QUEUE</p><h2>BUGS &amp; TODOS</h2></div><button id="refresh" class="quiet">REFRESH</button></div>${writable?`<form id="new-ticket" class="ticket-form"><label>TYPE<select name="category"><option value="bug">BUG</option><option value="task">TODO / TASK</option><option value="security">SECURITY</option><option value="accessibility">ACCESSIBILITY</option><option value="content">CONTENT</option></select></label><label>PRIORITY<select name="priority"><option>normal</option><option>low</option><option>high</option><option>urgent</option></select></label><label>TITLE<input name="title" maxlength="160" minlength="5" required></label><label>DESCRIPTION<textarea name="description" maxlength="5000" minlength="10" required></textarea></label><button class="primary">CREATE TICKET ↗</button></form>`:''}<div class="ticket-list">${tickets.map((t:any)=>`<article class="ticket"><div><b>${escapeHtml(t.ticket_key)} · ${escapeHtml(t.title)}</b><p>${escapeHtml(t.category)} / ${escapeHtml(t.priority)} / ${escapeHtml(t.status)}</p><small>${escapeHtml(t.description)}</small></div>${writable?`<label class="status">STATUS<select data-ticket="${escapeHtml(t.id)}"><option ${t.status==='open'?'selected':''}>open</option><option ${t.status==='triaged'?'selected':''}>triaged</option><option ${t.status==='in_progress'?'selected':''}>in_progress</option><option ${t.status==='blocked'?'selected':''}>blocked</option><option ${t.status==='resolved'?'selected':''}>resolved</option><option ${t.status==='closed'?'selected':''}>closed</option></select></label>`:''}</article>`).join('')||'<p class="muted">No tickets have been filed.</p>'}</div><p class="tiny">${writable?'Managers and administrators can triage tickets.':'Director access is read-only.'}</p></section>
  ${writable ? '<section class="panel"><h2>Monthly service certificate</h2><form id="certificate"><label>Volunteer record ID<input name="id" required pattern="[a-fA-F0-9\\-]{36}"></label><label>Reporting month<input name="month" type="month" required></label><label>Self-reported volunteer profile name<input name="name" maxlength="120" required></label><button type="submit">Review and issue</button><button type="button" id="reprint">Download existing</button><p role="status"></p></form></section>' : ''}
  ${operationsMarkup(writable)}
  ${meetingArchiveMarkup(writable)}
  ${financialMarkup(writable)}
  ${riskDocumentsMarkup()}
  <section class="contact"><b>SITE ADMINISTRATOR</b><a href="mailto:admin@commonwealthcollective.website">admin@commonwealthcollective.website</a></section>`)
  bindOperations(root,api,writable)
  bindMeetingArchive(root,api,writable)
  bindFinancial(root,api,writable)
  bindRiskDocuments(root)
  const form=root.querySelector<HTMLFormElement>('#certificate')
  if(form){
    const status=form.querySelector('p')!
    async function download(f:HTMLFormElement,create:boolean){
      const data=new FormData(f)
      const id=String(data.get('id')).trim(),month=String(data.get('month')),name=String(data.get('name')).trim()
      if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||!/^\d{4}-\d{2}$/.test(month)){
        status.textContent='Enter a valid volunteer ID and month.';return
      }
      const path='/api/admin/certifications/'+month+'/'+id
      try{
        if(create){
          if(!name||!confirm('Confirm the volunteer’s self-reported profile name '+name+' for '+id+' and issue an immutable certificate for '+month+'?'))return
        }
        const result=await api(path,create?{method:'POST',body:JSON.stringify({confirmedName:name})}:{})
        const link=document.createElement('a')
        link.href=URL.createObjectURL(new Blob([result.document],{type:'text/html;charset=utf-8'}))
        link.download='CommonWealth-'+month+'-'+result.certification.id+'.html'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000)
        status.textContent='Certificate downloaded. Open the file to print or save as PDF.'
      }catch(e){status.textContent=(e as Error).message}
    }
    form.onsubmit=e=>{e.preventDefault();void download(form,true)}
    form.querySelector<HTMLButtonElement>('#reprint')!.onclick=()=>void download(form,false)
  }
  root.querySelector('#signout')!.addEventListener('click',()=>{accessToken='';tokenMemory.clear();cognitoUser?.signOut();loginView()})
  root.querySelector('#refresh')!.addEventListener('click',()=>void loadDashboard())
  root.querySelector<HTMLFormElement>('#new-ticket')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget as HTMLFormElement;const values=new FormData(form);try{await api('/api/tickets',{method:'POST',body:JSON.stringify({category:values.get('category'),priority:values.get('priority'),title:values.get('title'),description:values.get('description')})});void loadDashboard()}catch(error){alert((error as Error).message)}})
  root.querySelectorAll<HTMLSelectElement>('select[data-ticket]').forEach(select=>select.addEventListener('change',async()=>{try{await api(`/api/admin/tickets/${encodeURIComponent(select.dataset.ticket!) }`,{method:'PATCH',body:JSON.stringify({status:select.value})})}catch(error){alert((error as Error).message);void loadDashboard()}}))
}
loginView()
