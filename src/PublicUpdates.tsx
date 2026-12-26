import { useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { api, type Session } from './lib/api'

type Notice={id:string;title:string;body:string;publish_at:string|null}
type EventItem={id:string;title:string;description:string;starts_at:string;ends_at:string;location_label:string|null;status:string}

export function AnnouncementFeed(){
 const [items,setItems]=useState<Notice[]>([])
 const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading')
 useEffect(() => {
   let active = true
   api<{announcements: Notice[]}>(null, '/api/public/announcements')
     .then(data => { if (active) { setItems(data.announcements); setStatus('ready') } })
     .catch(() => { if (active) setStatus('error') })
   return () => { active = false }
 }, [])
 return <section className="announcements section-pad"><div className="section-label">LATEST / ANNOUNCEMENTS</div>{status!=='ready'?<p role="status">{status==='loading'?'Loading announcements…':'Announcements are temporarily unavailable.'}</p>:items.length===0?<p>No announcements have been published yet.</p>:<div className="announcement-list">{items.map(item=><article key={item.id}><span>COMMONWEALTH NOTICE</span><h3>{item.title}</h3><p>{item.body}</p>{item.publish_at&&<small>{new Date(item.publish_at).toLocaleDateString()}</small>}</article>)}</div>}</section>
}


function EventList({items,empty}:{items:EventItem[];empty:string}){
  const [page,setPage]=useState(1),size=3
  const lastPage=Math.max(1,Math.ceil(items.length/size)),current=Math.min(page,lastPage)
  if(!items.length)return <p className="empty-archive">{empty}</p>
  return <>
    {items.slice((current-1)*size,current*size).map(e=><article className="event-row" key={e.id}>
      <span>{new Date(e.starts_at).toLocaleString()}</span><div><h3>{e.title}</h3>
      <small>{e.location_label??'Location not announced'}</small>
      <details><summary>Event details</summary><p>{e.description}</p>{e.status==='completed'&&<p className="event-media-note">Consent-cleared event photographs and media will appear here when published.</p>}</details>
      </div>
    </article>)}
    {lastPage>1&&<nav className="event-pagination" aria-label="Event pages"><button disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><span>Page {current} of {lastPage}</span><button disabled={current===lastPage} onClick={()=>setPage(current+1)}>Next</button></nav>}
  </>
}

export function EventArchive({showPast=false}:{showPast?:boolean}={}){
 const [upcoming,setUpcoming]=useState<EventItem[]>([])
 const [past,setPast]=useState<EventItem[]>([])
 const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
 useEffect(() => {
   let active = true
   api<{upcoming: EventItem[]; past: EventItem[]}>(null, '/api/public/events')
     .then(data => {
       if (!active) return
       setUpcoming(data.upcoming)
       setPast(data.past)
       setState('ready')
     })
     .catch(() => { if (active) setState('error') })
   return () => { active = false }
 }, [])
 useEffect(()=>{if(showPast&&state==='ready')document.getElementById('past-events')?.scrollIntoView({block:'start'})},[showPast,state])
 if (state !== 'ready') return <section id="past-events" className="event-archive" role="status">
   {state === 'loading' ? 'Loading events…' : 'The calendar is temporarily unavailable. Please try again later.'}
 </section>
 return <><section className="event-archive"><div className="section-label">UPCOMING EVENTS</div>{upcoming.length?<EventList items={upcoming} empty="No upcoming public events have been announced yet."/>:<div className="calendar-empty"><div className="calendar-icon"><CalendarDays size={48}/></div><h2>GOOD THINGS<br/> ARE IN THE WORKS.</h2><p>Confirmed public events will appear here.</p></div>}</section><details id="past-events" className="event-archive past-events" open={showPast||undefined}><summary>PAST EVENTS, MEDIA & STORIES</summary><p>Read published event stories and descriptions. Consent-cleared media will appear when published; no unpublished media is shown.</p><EventList items={past} empty="Past events will appear here after they are completed and published."/></details></>
}

export function UpcomingEvents(){
 const [items,setItems]=useState<EventItem[]>([])
 const [error,setError]=useState(false)
 useEffect(()=>{let active=true;api<{upcoming:EventItem[]}>(null, '/api/public/events').then(data=>{if(active)setItems(data.upcoming.slice(0,4))}).catch(()=>{if(active)setError(true)});return()=>{active=false}},[])
 return <section className="announcements section-pad"><div className="section-label">UPCOMING / GATHERINGS</div>{error?<p>Upcoming events are temporarily unavailable.</p>:items.length?<div className="announcement-list">{items.map(item=><article key={item.id}><span>{new Date(item.starts_at).toLocaleString()}</span><h3>{item.title}</h3><p>{item.description}</p><small>{item.location_label??'Location not announced'}</small></article>)}</div>:<p>No upcoming public events have been announced yet.</p>}</section>
}
type Organization={id:string;name:string;description:string|null;website_url:string|null}
function safeWebsite(value:string|null):string|null{
 if(!value)return null
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null}catch{return null}
}
export function OrganizationDirectory(){
 const [items,setItems]=useState<Organization[]>([])
 const [error,setError]=useState(false)
 useEffect(()=>{let active=true;api<{organizations:Organization[]}>(null, '/api/public/organizations').then(data=>{if(active)setItems(data.organizations)}).catch(()=>{if(active)setError(true)});return()=>{active=false}},[])
 return <section className="announcements section-pad"><div className="section-label">COMMUNITY ORGANIZATIONS</div>{error?<p>The directory is temporarily unavailable.</p>:items.length?<div className="announcement-list">{items.map(item=><article key={item.id}><h3>{item.name}</h3><p>{item.description}</p>{safeWebsite(item.website_url)&&<a href={safeWebsite(item.website_url)!} target="_blank" rel="noopener noreferrer">Visit organization</a>}</article>)}</div>:<p>No organizations have been listed yet.</p>}</section>
}

type MemberMeeting = {id:string; title:string; starts_at:string; ends_at:string; provider:string; join_url:string}
type MeetingNote = {id:string; title:string; notes_markdown:string; published_at:string}
type MeetingFeed = {conferences:MemberMeeting[]; notes:MeetingNote[]}

// Render only HTTPS links to approved conference providers; never render stored markup.
function safeMeetingUrl(value:string):string|null {
  try {
    const url=new URL(value)
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
      ['zoom.us','meet.google.com','teams.microsoft.com','whereby.com'].some(host=>url.hostname===host||url.hostname.endsWith('.'+host))?url.href:null
  } catch { return null }
}

export function MemberMeetings({session,onSignIn,showNotes=false}:{session:Session|null;onSignIn:()=>void;showNotes?:boolean}){
  const [data,setData]=useState<MeetingFeed|null>(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    setData(null)
    setError('')
    if(session) api<MeetingFeed>(session,'/api/member/meetings')
      .then(feed=>{if(active)setData(feed)})
      .catch((err:unknown)=>{if(active)setError(err instanceof Error?err.message:'Meetings are temporarily unavailable.')})
    return()=>{active=false}
  },[session])
  const meetings=showNotes?data?.conferences:data?.conferences.slice(0,3)
  return <section className="member-meetings section-pad" aria-labelledby="member-meetings-heading">
    <div className="section-label">MEMBER ASSEMBLY / ONLINE</div>
    <h2 id="member-meetings-heading">WEEKLY MEMBER MEETINGS.</h2>
    <p>Virtual meeting links and published governance notes are available to signed-in members. All times are shown in your local time zone.</p>
    {!session?<button className="member-meeting-action" onClick={onSignIn}>Sign in to view member meetings</button>:error?<p role="status">{error}</p>:!data?<p role="status">Loading member meetings…</p>:<>
      {meetings?.length?<div className="announcement-list">{meetings.map(meeting=>{
        const url=safeMeetingUrl(meeting.join_url)
        return <article key={meeting.id}><h3>{meeting.title}</h3><p><time dateTime={meeting.starts_at}>{new Date(meeting.starts_at).toLocaleString()}</time> – <time dateTime={meeting.ends_at}>{new Date(meeting.ends_at).toLocaleString()}</time></p>{url&&<a className="member-meeting-action" href={url} target="_blank" rel="noopener noreferrer">Join {meeting.title}</a>}{!url&&<p>Join link currently unavailable.</p>}</article>
      })}</div>:<p>No upcoming member meetings have been scheduled yet.</p>}
      {showNotes&&<div className="member-notes"><h3>PUBLISHED MEETING NOTES</h3>{data.notes.length?data.notes.map(note=><details key={note.id}><summary>{note.title} · {new Date(note.published_at).toLocaleDateString()}</summary><p>{note.notes_markdown}</p></details>):<p>No meeting notes have been published yet.</p>}</div>}
    </>}
  </section>
}
