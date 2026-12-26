import { escapeHtml } from './security'
type Api = (path:string, init?:RequestInit)=>Promise<any>
type Summary={id:string;title:string;meeting_date:string;state:string;is_test:boolean}
type RecordData=Summary&{agenda:string;minutes:string;transcript:string;recording_url:string|null;managed_recording?:{content_type:string;size_bytes:number;verified_at:string|null}|null}
const route='/api/admin/meeting-archive'
const text=(label:string,name:string,max:number,required=true)=>'<label class="wide">'+label+'<textarea name="'+name+'" maxlength="'+max+'" '+(required?'required':'')+'></textarea></label>'

export function meetingArchiveMarkup(writable:boolean) {
 return '<section class="panel" id="meeting-archive-panel"><h2>PUBLIC MEETING ARCHIVE</h2><p class="muted">Create separate public, consent-cleared records; never copy private member, board or manager notes. In the test site use only fictional data. Upload local recordings through the private managed media workflow when enabled, or link checked pre-uploaded media from the configured directory.</p>'+
 '<button type="button" class="quiet" id="archive-refresh">LOAD RECORDS</button><p role="status" id="archive-status"></p><p class="muted" id="archive-base"></p>'+
 '<label>Archive record<select id="archive-select"><option value="">New record</option></select></label><div id="archive-record"></div>'+
 (writable?'<form class="operations-form" id="archive-edit"><label>Meeting title<input name="title" required maxlength="180"></label><label>Meeting date<input name="meeting_date" type="date" required></label>'+
 text('Public agenda','agenda',12000)+text('Reviewed public meeting minutes','minutes',80000,false)+text('Reviewed public transcript','transcript',120000,false)+
 '<label class="wide">Checked recording HTTPS URL (optional, approved storage only)<input name="recording_url" type="url" maxlength="2048"></label>'+
 '<label class="wide"><input type="checkbox" name="synthetic"> This draft is entirely fictional test content (required in test).</label><button class="primary" type="submit">SAVE PRIVATE DRAFT</button></form>'+
 '<form class="operations-form" id="archive-publish" hidden><label class="wide"><input type="checkbox" required name="reviewed"> I have reviewed the saved agenda, minutes and transcript for public release.</label>'+
 '<label class="wide"><input type="checkbox" required name="consentCleared"> All content is consent-cleared for public publication and contains no private joining links or sensitive information.</label>'+
 '<label class="wide"><input type="checkbox" name="recordingChecked"> If linked, I have checked the actual recording, rights and public availability on the approved media host.</label>'+
 '<label class="wide"><input type="checkbox" name="synthetic"> This record is entirely fictional test content (required in test).</label><button type="submit" class="primary">PUBLISH PUBLIC RECORD</button></form>'+
 '<button type="button" class="quiet" id="archive-retract" hidden>RETRACT PUBLIC RECORD</button>'+
 '<form class="operations-form" id="archive-upload" hidden><label class="wide">Local reviewed audio/video file (maximum 500 MiB)<input type="file" name="file" accept="video/mp4,video/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,audio/webm" required></label><label class="wide"><input type="checkbox" name="synthetic"> Fictional test recording (required in test).</label><button type="submit" class="primary">UPLOAD RECORDING</button><button type="button" class="quiet" id="archive-complete">VERIFY COMPLETED UPLOAD</button><button type="button" class="quiet" id="archive-discard">DISCARD RECORDING ASSOCIATION</button></form>':'<p>Director access is read-only.</p>')+
 '<div id="archive-download" hidden><button type="button" class="quiet" id="archive-download-button">GET VERIFIED RECORDING DOWNLOAD LINK</button><p id="archive-download-result"></p></div></section>'
}

export function bindMeetingArchive(root:HTMLElement,api:Api,writable:boolean) {
 const panel=root.querySelector<HTMLElement>('#meeting-archive-panel')!
 const select=panel.querySelector<HTMLSelectElement>('#archive-select')!
 const status=panel.querySelector<HTMLElement>('#archive-status')!
 const base=panel.querySelector<HTMLElement>('#archive-base')!
 const detail=panel.querySelector<HTMLElement>('#archive-record')!
 const edit=panel.querySelector<HTMLFormElement>('#archive-edit')
 const publish=panel.querySelector<HTMLFormElement>('#archive-publish')
 const retract=panel.querySelector<HTMLButtonElement>('#archive-retract')
 const upload=panel.querySelector<HTMLFormElement>('#archive-upload')
 const downloadBox=panel.querySelector<HTMLElement>('#archive-download')!
 const downloadResult=panel.querySelector<HTMLElement>('#archive-download-result')!
 let record:RecordData|null=null,busy=false,uploadsEnabled=false
 const writeStatus=(message:string)=>{status.textContent=message}
 function show(row:RecordData|null){
  record=row;detail.textContent='';downloadResult.textContent=''
  downloadBox.hidden=!uploadsEnabled||!row?.managed_recording?.verified_at
  if(upload){upload.reset();upload.hidden=!uploadsEnabled||row?.state!=='draft'||!!row.recording_url}
  if(row?.managed_recording){
   const p=document.createElement('p')
   p.textContent='Managed recording: '+row.managed_recording.content_type+' · '+Math.ceil(row.managed_recording.size_bytes/1024/1024)+' MiB · '+(row.managed_recording.verified_at?'verified immutable version':'pending verification')
   detail.append(p)
  }
  if(row){
   const heading=document.createElement('h3');heading.textContent=row.title+' — '+row.state;detail.append(heading)
   const date=document.createElement('p');date.textContent=row.meeting_date.slice(0,10)+(row.is_test?' · FICTIONAL TEST RECORD':'');detail.append(date)
   for(const [label,body] of [['Agenda',row.agenda],['Minutes',row.minutes],['Transcript',row.transcript],['Recording URL',row.recording_url??'No recording linked']]){
    const d=document.createElement('details');const s=document.createElement('summary');s.textContent=label!;const p=document.createElement('pre');p.style.whiteSpace='pre-wrap';p.textContent=body!;d.append(s,p);detail.append(d)
   }
  }
  if(edit){
   edit.reset()
   edit.hidden=row?.state==='published'
   if(row){
    for(const key of ['title','meeting_date','agenda','minutes','transcript','recording_url'] as const){
     const field=edit.elements.namedItem(key) as HTMLInputElement
     field.value=(key==='meeting_date'?row[key].slice(0,10):row[key])??''
    }
   }
  }
  if(publish){publish.reset();publish.hidden=row?.state!=='draft'}
  if(retract)retract.hidden=row?.state!=='published'
 }
 async function loadList(id=''){
  const data=await api(route)
  uploadsEnabled=data.uploadsEnabled===true
  base.textContent=(uploadsEnabled?'Managed private uploads enabled. ':'Managed private uploads are not configured. ')+(data.recordingBase?'Approved recording directory: '+data.recordingBase:'External recording links are disabled until an approved media directory is configured. Text-only archive records can still be published.')
  select.innerHTML='<option value="">'+(writable?'New record':'Select a record')+'</option>'+((data.meetings??[]) as Summary[]).map(row=>'<option value="'+escapeHtml(row.id)+'">'+escapeHtml(row.meeting_date.slice(0,10)+' · '+row.title+' · '+row.state)+'</option>').join('')
  select.value=id
  show(id?(await api(route+'/'+encodeURIComponent(id))).meeting:null)
 }
 async function run(work:()=>Promise<void>){
  if(busy)return;busy=true
  const buttons=Array.from(panel.querySelectorAll<HTMLButtonElement>('button'))
  for(const button of buttons)button.disabled=true
  select.disabled=true
  writeStatus('Working…')
  try{await work()}catch(error){writeStatus(error instanceof Error?error.message:'Request failed.')}
  finally{busy=false;select.disabled=false;for(const button of buttons)button.disabled=false}
 }
 panel.querySelector('#archive-refresh')?.addEventListener('click',()=>void run(async()=>{await loadList();writeStatus('Records loaded.')}))
 select.addEventListener('change',()=>void run(async()=>{show(select.value?(await api(route+'/'+encodeURIComponent(select.value))).meeting:null);writeStatus('Record loaded.')}))
 panel.querySelector('#archive-download-button')?.addEventListener('click',()=>void run(async()=>{
  if(!record)return
  const result=await api(route+'/'+encodeURIComponent(record.id)+'/recording')
  const u=new URL(result.url)
  if(u.protocol!=='https:'||u.username||u.password||u.port||!/^[-a-z0-9]+\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/.test(u.hostname))throw Error('Invalid managed media destination.')
  const a=document.createElement('a');a.href=u.href;a.textContent='Download verified recording (link expires in 60 seconds)';a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer'
  downloadResult.replaceChildren(a);setTimeout(()=>{if(downloadResult.contains(a))downloadResult.textContent='Link expired. Request another.'},60000);writeStatus('Verified recording link ready.')
 }))
 if(!writable)return
 upload?.addEventListener('submit',event=>{event.preventDefault();void run(async()=>{
  if(!record)return
  const id=record.id,fields=new FormData(upload),file=fields.get('file')
  if(!(file instanceof File)||!file.size||file.size>500*1024*1024)throw Error('Choose an approved audio/video file up to 500 MiB.')
  const signed=await api(route+'/'+encodeURIComponent(id)+'/recording/upload',{method:'POST',body:JSON.stringify({content_type:file.type,size_bytes:file.size,synthetic:fields.has('synthetic')})})
  const u=new URL(signed.url)
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!/^[-a-z0-9]+\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/.test(u.hostname))throw Error('Invalid managed media destination.')
  const form=new FormData()
  for(const [name,value] of Object.entries(signed.fields as Record<string,string>))form.append(name,value)
  form.append('file',file)
  writeStatus('Uploading directly to private encrypted recording storage…')
  const response=await fetch(u.href,{method:'POST',body:form,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
  if(!response.ok)throw Error('Recording upload failed. No public record was issued.')
  await api(route+'/'+encodeURIComponent(id)+'/recording/complete',{method:'POST',body:'{}'})
  await loadList(id);writeStatus('Verified uploaded object metadata and immutable version. Download and review the recording before publishing.')
 })})
 panel.querySelector('#archive-complete')?.addEventListener('click',()=>void run(async()=>{
  if(!record)return
  const id=record.id;await api(route+'/'+encodeURIComponent(id)+'/recording/complete',{method:'POST',body:'{}'});await loadList(id);writeStatus('Verified immutable recording version.')
 }))
 panel.querySelector('#archive-discard')?.addEventListener('click',()=>{if(!record||!confirm('Discard this draft recording association? Stored object retention is managed separately.'))return;void run(async()=>{
  const id=record!.id;await api(route+'/'+encodeURIComponent(id)+'/recording/discard',{method:'POST',body:'{}'});await loadList(id);writeStatus('Recording removed from draft.')
 })})
 edit?.addEventListener('input',()=>{if(publish)publish.hidden=true;if(upload)upload.hidden=true})
 edit?.addEventListener('submit',event=>{event.preventDefault();void run(async()=>{
  const values=new FormData(edit)
  const body:any={synthetic:values.has('synthetic')}
  for(const key of ['title','meeting_date','agenda','minutes','transcript','recording_url'])body[key]=String(values.get(key)??'')
  const saved=await api(route+(record?'/'+encodeURIComponent(record.id):''),{method:record?'PATCH':'POST',body:JSON.stringify(body)})
  await loadList(saved.meeting.id);writeStatus('Saved privately. Review the saved record before publishing.')
 })})
 publish?.addEventListener('submit',event=>{event.preventDefault();if(!record)return;void run(async()=>{
  const id=record!.id,values=new FormData(publish),body:any={}
  for(const key of ['reviewed','consentCleared','recordingChecked','synthetic'])body[key]=values.has(key)
  await api(route+'/'+encodeURIComponent(id)+'/publish',{method:'POST',body:JSON.stringify(body)})
  await loadList(id);writeStatus('Published publicly.')
 })})
 retract?.addEventListener('click',()=>{if(!record||!confirm('Retract this public archive entry? Previously downloaded copies and recordings hosted elsewhere cannot be recalled.'))return;void run(async()=>{
  const id=record!.id;await api(route+'/'+encodeURIComponent(id)+'/retract',{method:'POST',body:'{}'});await loadList(id);writeStatus('Retracted from public archive.')
 })})
}
