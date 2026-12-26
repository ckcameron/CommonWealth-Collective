import { useEffect, useState } from 'react'
import { api } from './lib/api'
import './MeetingArchive.css'

type RecordSummary={id:string;meeting_date:string;title:string;agenda:string;has_recording:boolean;is_test:boolean}
type RecordDetail=RecordSummary&{minutes:string;transcript:string;recording_url:string|null;managed_recording_available?:boolean}
function safeRecording(raw:string|null) {
  if(!raw)return null
  try{const u=new URL(raw); return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&
    /\.(?:mp4|webm|m4a|mp3|ogg|wav)$/i.test(u.pathname)?u.href:null}catch{return null}
}
function MeetingDetail({id}:{id:string}){
  const [meeting,setMeeting]=useState<RecordDetail|null>(null)
  const [error,setError]=useState(false)
  const [download,setDownload]=useState('')
  const [mediaError,setMediaError]=useState('')
  const [mediaBusy,setMediaBusy]=useState(false)
  async function getRecording(){
    setMediaBusy(true);setMediaError('');setDownload('')
    try{const result=await api<{url:string;expiresIn:number}>(null,'/api/public/meeting-archive/'+encodeURIComponent(id)+'/recording')
      const u=new URL(result.url)
      if(u.protocol!=='https:'||u.username||u.password||u.port||!/^[-a-z0-9]+\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/.test(u.hostname))throw Error('Invalid recording destination.')
      setDownload(u.href);setTimeout(()=>setDownload(current=>current===u.href?'':current),Math.min(60,result.expiresIn)*1000)
    }catch(error){setMediaError(error instanceof Error?error.message:'Recording unavailable.')}finally{setMediaBusy(false)}
  }
  useEffect(()=>{let active=true;api<{meeting:RecordDetail}>(null,'/api/public/meeting-archive/'+encodeURIComponent(id))
   .then(data=>{if(active)setMeeting(data.meeting)}).catch(()=>{if(active)setError(true)})
   return()=>{active=false}},[id])
  if(error)return <p role="alert">This record is no longer available or could not be loaded.</p>
  if(!meeting)return <p role="status">Loading the archive entry…</p>
  const url=safeRecording(meeting.recording_url)
  return <div className="archive-detail">
    <h4>REVIEWED MINUTES</h4><p>{meeting.minutes}</p>
    <h4>REVIEWED TRANSCRIPT</h4><p>{meeting.transcript}</p>
    <h4>RECORDING</h4>{meeting.managed_recording_available?<><button className="archive-toggle" type="button" disabled={mediaBusy} onClick={()=>void getRecording()}>GET RECORDING DOWNLOAD LINK</button>{download&&<p><a href={download} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Download recording (short-lived link)</a></p>}{mediaError&&<p role="alert">{mediaError}</p>}</>:url?<a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open recording on approved media host</a>:<p>No publicly available recording has been linked.</p>}
  </div>
}
export function MeetingArchive(){
 const [page,setPage]=useState(1)
 const [feed,setFeed]=useState<{meetings:RecordSummary[];hasMore:boolean}|null>(null)
 const [error,setError]=useState(false)
 const [open,setOpen]=useState<string|null>(null)
 useEffect(()=>{let active=true;setFeed(null);setError(false);setOpen(null)
  api<{meetings:RecordSummary[];hasMore:boolean}>(null,'/api/public/meeting-archive?page='+page)
   .then(data=>{if(active)setFeed(data)}).catch(()=>{if(active)setError(true)})
  return()=>{active=false}},[page])
 return <section className="public-meeting-archive section-pad">
  <h2>OPEN RECORDS. SHARED MEMORY.</h2>
  <p>Anyone can read meeting agendas, reviewed minutes and transcripts, and follow available recording links. We publish only separately reviewed, consent-cleared public records. Private meetings, joining links and private governance notes remain private.</p>
  {error?<p role="alert">The archive is temporarily unavailable.</p>:!feed?<p role="status">Loading meeting archive…</p>:
   feed.meetings.length===0?<p>No public meeting records have been published yet.</p>:feed.meetings.map(row=><article key={row.id} className="archive-entry">
    <header><time dateTime={row.meeting_date.slice(0,10)}>{row.meeting_date.slice(0,10)}</time>{row.is_test&&<strong>FICTIONAL TEST RECORD</strong>}</header>
    <h3>{row.title}</h3><h4>PUBLIC AGENDA</h4>{row.agenda.length>140?<details><summary>Read full agenda</summary><p>{row.agenda}</p></details>:<p>{row.agenda}</p>}
    <button type="button" className="archive-toggle" aria-expanded={open===row.id} onClick={()=>setOpen(open===row.id?null:row.id)}>{open===row.id?'CLOSE RECORD':'READ MINUTES / TRANSCRIPT / RECORDING'}</button>
    {open===row.id&&<MeetingDetail key={row.id} id={row.id}/>}
   </article>)}
  {feed&&<nav aria-label="Archive pagination"><button disabled={page===1} onClick={()=>setPage(page-1)}>PREVIOUS</button><span>Page {page}</span><button disabled={!feed.hasMore} onClick={()=>setPage(page+1)}>NEXT</button></nav>}
 </section>
}
