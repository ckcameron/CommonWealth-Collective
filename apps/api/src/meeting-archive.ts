export function archiveMode(env:NodeJS.ProcessEnv):boolean|null {
  return env.DEPLOYMENT_ENVIRONMENT==='test'?true:
    env.DEPLOYMENT_ENVIRONMENT==='production'?false:null
}

// Only direct, immutable, pre-uploaded media objects under an operator-approved
// HTTPS directory are accepted. No credentials, query tokens, fragments,
// percent escapes, redirects or external fetches by the server.
export function recordingUrl(value:unknown, base:unknown):string|null {
  if(typeof value!=='string'||typeof base!=='string'||value.length>2048)return null
  try {
    const root=new URL(base),candidate=new URL(value)
    if(root.protocol!=='https:'||candidate.protocol!=='https:'||root.port||candidate.port||
      root.username||root.password||candidate.username||candidate.password||
      root.search||root.hash||candidate.search||candidate.hash||
      root.href!==base||candidate.href!==value||root.origin!==candidate.origin||
      !root.pathname.endsWith('/')||!candidate.pathname.startsWith(root.pathname))return null
    if(!/^\/(?:[A-Za-z0-9_-]+\/)+$/.test(root.pathname))return null
    const suffix=candidate.pathname.slice(root.pathname.length)
    if(!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:mp4|webm|m4a|mp3|ogg|wav)$/i.test(suffix))return null
    return candidate.href
  }catch{return null}
}
const field=(value:unknown,max:number,required=false)=>{
  if(typeof value!=='string')return null
  const s=value.trim()
  return s.length<=max&&(!required||s.length>0)&&!s.includes('\0')?s:null
}
export function archiveDraft(input:unknown, isTest:boolean, base:unknown) {
  if(!input||typeof input!=='object')return null
  const b=input as Record<string,unknown>
  if(isTest&&b.synthetic!==true)return null
  if(typeof b.meeting_date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.meeting_date))return null
  const date=new Date(b.meeting_date+'T00:00:00Z')
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==b.meeting_date||
     b.meeting_date< '2000-01-01'||date.getTime()>Date.now())return null
  const title=field(b.title,180,true),agenda=field(b.agenda,12000,true),minutes=field(b.minutes,80000),transcript=field(b.transcript,120000)
  if(title===null||agenda===null||minutes===null||transcript===null)return null
  const raw=b.recording_url
  const url=raw===undefined||raw===null||raw===''?null:recordingUrl(raw,base)
  if(raw!==undefined&&raw!==null&&raw!==''&&!url)return null
  return {meeting_date:b.meeting_date,title,agenda,minutes,transcript,recording_url:url}
}
