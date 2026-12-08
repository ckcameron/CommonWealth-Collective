import { useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { supabase } from './lib/supabase'

type Notice={id:string;title:string;body:string;publish_at:string|null}
type EventItem={id:string;title:string;description:string;starts_at:string;ends_at:string;location_label:string|null;status:string}

export function AnnouncementFeed(){
 const [items,setItems]=useState<Notice[]>([])
 useEffect(()=>{if(!supabase)return;supabase.from('announcements').select('id,title,body,publish_at').eq('published',true).order('publish_at',{ascending:false}).limit(5).then(({data})=>{if(data)setItems(data)})},[])
 if(!items.length)return null
 return <section className="announcements section-pad"><div className="section-label">LATEST / ANNOUNCEMENTS</div><div className="announcement-list">{items.map(item=><article key={item.id}><span>COMMONWEALTH NOTICE</span><h3>{item.title}</h3><p>{item.body}</p>{item.publish_at&&<small>{new Date(item.publish_at).toLocaleDateString()}</small>}</article>)}</div></section>
}

export function EventArchive(){
 const [upcoming,setUpcoming]=useState<EventItem[]>([])
 const [past,setPast]=useState<EventItem[]>([])
 useEffect(()=>{
  if(!supabase)return
  supabase.from('events').select('id,title,description,starts_at,ends_at,location_label,status').eq('status','published').order('starts_at').then(({data})=>{if(data)setUpcoming(data)})
  supabase.from('events').select('id,title,description,starts_at,ends_at,location_label,status').eq('status','completed').eq('visibility','public').order('starts_at',{ascending:false}).then(({data})=>{if(data)setPast(data)})
 },[])
 const list=(items:EventItem[],empty:string)=><>{items.length?items.map(e=><article className="event-row" key={e.id}><span>{new Date(e.starts_at).toLocaleString()}</span><div><h3>{e.title}</h3><p>{e.description}</p><small>{e.location_label??'Location not announced'}</small>{e.status==='completed'&&<div className="event-media-note">Consent-cleared event photographs and media will appear here when published.</div>}</div></article>):<p className="empty-archive">{empty}</p>}</>
 return <><section className="event-archive"><div className="section-label">UPCOMING EVENTS</div>{upcoming.length?list(upcoming,'No upcoming public events have been announced yet.'):<div className="calendar-empty"><div className="calendar-icon"><CalendarDays size={48}/></div><h2>GOOD THINGS<br/>ARE IN THE WORKS.</h2><p>Confirmed public events will appear here.</p></div>}</section><section className="event-archive past-events"><div className="section-label">PAST EVENTS / THE ARCHIVE</div>{list(past,'Past events will appear here after they are completed and published.')}</section></>
}
