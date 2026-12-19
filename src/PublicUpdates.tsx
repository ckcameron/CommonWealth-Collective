import { useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { api } from './lib/api'

type Notice={id:string;title:string;body:string;publish_at:string|null}
type EventItem={id:string;title:string;description:string;starts_at:string;ends_at:string;location_label:string|null;status:string}

export function AnnouncementFeed(){
 const [items,setItems]=useState<Notice[]>([])
 useEffect(() => {
   let active = true
   api<{announcements: Notice[]}>(null, '/api/public/announcements')
     .then(data => { if (active) setItems(data.announcements) })
     .catch(() => { /* Optional section. Keep the home page available offline. */ })
   return () => { active = false }
 }, [])
 if(!items.length)return null
 return <section className="announcements section-pad"><div className="section-label">LATEST / ANNOUNCEMENTS</div><div className="announcement-list">{items.map(item=><article key={item.id}><span>COMMONWEALTH NOTICE</span><h3>{item.title}</h3><p>{item.body}</p>{item.publish_at&&<small>{new Date(item.publish_at).toLocaleDateString()}</small>}</article>)}</div></section>
}

export function EventArchive(){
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
 if (state !== 'ready') return <section className="event-archive" role="status">
   {state === 'loading' ? 'Loading events…' : 'The calendar is temporarily unavailable. Please try again later.'}
 </section>
 const list=(items:EventItem[],empty:string)=><>{items.length?items.map(e=><article className="event-row" key={e.id}><span>{new Date(e.starts_at).toLocaleString()}</span><div><h3>{e.title}</h3><p>{e.description}</p><small>{e.location_label??'Location not announced'}</small>{e.status==='completed'&&<div className="event-media-note">Consent-cleared event photographs and media will appear here when published.</div>}</div></article>):<p className="empty-archive">{empty}</p>}</>
 return <><section className="event-archive"><div className="section-label">UPCOMING EVENTS</div>{upcoming.length?list(upcoming,'No upcoming public events have been announced yet.'):<div className="calendar-empty"><div className="calendar-icon"><CalendarDays size={48}/></div><h2>GOOD THINGS<br/>ARE IN THE WORKS.</h2><p>Confirmed public events will appear here.</p></div>}</section><section className="event-archive past-events"><div className="section-label">PAST EVENTS / THE ARCHIVE</div>{list(past,'Past events will appear here after they are completed and published.')}</section></>
}
