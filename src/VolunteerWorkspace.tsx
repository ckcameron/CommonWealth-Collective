import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from './lib/auth'
import { ArrowUpRight, CalendarDays, Clock3, MessageSquare, UserRound } from 'lucide-react'
import { api, participantDeclaration } from './lib/api'

type Profile = {
  biography: string | null
  interests: string[]
  skills_offered: string[]
  profile_image_key: string | null
  profile_visibility: 'private' | 'members' | 'public'
}
type Activity = { id: string; title: string; category: string; started_at: string; duration_minutes: number; record_status: string }

type Organization = { id: string; name: string; description?: string; website_url?: string }
type Contact = { contact_email: string | null; contact_phone: string | null; contact_website: string | null }
type ProfileResponse = { profile: Profile | null; contact: Contact | null; qualifyingMinutes: number; membershipThresholdMinutes: number | null }
export function VolunteerProfile({ session }: { session: Session | null }) {
  if (!session) return <WorkspaceShell title="YOUR PROFILE"><p>Sign in to view your volunteer profile.</p></WorkspaceShell>
  return <VolunteerProfileContent key={session.accessToken} session={session}/>
}

function VolunteerProfileContent({ session }: { session: Session }) {
  const [profile,setProfile]=useState<Profile>({biography:'',interests:[],skills_offered:[],profile_image_key:null,profile_visibility:'private'})
  const [contact,setContact]=useState({contact_email:'',contact_phone:'',contact_website:''})
  const [activities,setActivities]=useState<Activity[]>([])
  const [qualifyingMinutes,setQualifyingMinutes]=useState(0)
  const [threshold,setThreshold]=useState<number|null>(null)
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [activity,setActivity]=useState({title:'',description:'',category:'community_action',started_at:'',ended_at:'',location_label:''})
  const [orgs,setOrgs]=useState<{id:string;name:string}[]>([])
  const [linkedOrgs,setLinkedOrgs]=useState<{id:string;name:string}[]>([])
  const [attested,setAttested]=useState(false)
  const [organizationId,setOrganizationId]=useState('')

  const [application,setApplication]=useState('')
  const [latestApplication,setLatestApplication]=useState<string|null>(null)
  const [loaded,setLoaded]=useState(false)
  const [displayName,setDisplayName]=useState('Volunteer')
  async function load(){
    try {
      const [p,a,o,m,me]=await Promise.all([
        api<ProfileResponse>('/api/profile',session),
        api<{activities:Activity[]}>('/api/activities',session),
        api<{organizations:Organization[]; linkedOrganizations:Organization[]}>('/api/organizations',session),
        api<{latestApplication:{status:string}|null}>('/api/membership/policy',session),
        api<{profile:{display_name:string}}>('/api/me',session),
      ])
      if(p.profile)setProfile(p.profile)
      setContact({contact_email:p.contact?.contact_email??'',contact_phone:p.contact?.contact_phone??'',contact_website:p.contact?.contact_website??''})
      setActivities(a.activities);setQualifyingMinutes(p.qualifyingMinutes);setThreshold(p.membershipThresholdMinutes)
      setOrgs(o.organizations);setLinkedOrgs(o.linkedOrganizations);setLatestApplication(m.latestApplication?.status??null)
      setDisplayName(me.profile.display_name);setLoaded(true)
    } catch(e){setMessage(e instanceof Error?e.message:'Could not load profile.')}
  }
  useEffect(()=>{void load()},[session])
  async function saveProfile(e:FormEvent){
    e.preventDefault();setBusy(true);setMessage('')
    try { await api('/api/profile',session,{method:'PUT',body:JSON.stringify({...profile,...contact})});setMessage('Profile saved.') }
    catch(e){setMessage(e instanceof Error?e.message:'Could not save profile.')}finally{setBusy(false)}
  }
  async function logActivity(e:FormEvent){
    e.preventDefault();setBusy(true);setMessage('')
    try{
      await api('/api/activities',session,{method:'POST',body:JSON.stringify({...activity,
        started_at:new Date(activity.started_at).toISOString(),ended_at:new Date(activity.ended_at).toISOString(),
        location_label:activity.location_label||null,organization_id:organizationId||null,
        visibility:'private',declaration:attested?participantDeclaration:undefined})})
      setMessage(attested?'Activity affirmed and submitted for independent review.':'Activity saved as a draft; it does not count as verified hours.')
      setActivity({title:'',description:'',category:'community_action',started_at:'',ended_at:'',location_label:''});setAttested(false);await load()
    }catch(e){setMessage(e instanceof Error?e.message:'Could not record activity.')}finally{setBusy(false)}
  }
  async function attestDraft(id:string){
    if(!attested){setMessage('Read and affirm the declaration before submitting a draft.');return}
    setBusy(true);try{await api('/api/activities/'+encodeURIComponent(id)+'/attest',session,{method:'POST',body:JSON.stringify({declaration:participantDeclaration})});setAttested(false);setMessage('Activity submitted for independent review.');await load()}
    catch(e){setMessage(e instanceof Error?e.message:'Could not submit activity.')}finally{setBusy(false)}
  }
  async function addOrganization(e:FormEvent){
    e.preventDefault();if(!organizationId)return
    setBusy(true);try{await api('/api/organizations',session,{method:'POST',body:JSON.stringify({organizationId})});setMessage('Organization added privately.');setOrganizationId('');await load()}
    catch(e){setMessage(e instanceof Error?e.message:'Could not add organization.')}finally{setBusy(false)}
  }
  async function apply(e:FormEvent){
    e.preventDefault();setBusy(true);try{await api('/api/membership/applications',session,{method:'POST',body:JSON.stringify({statement:application})});setMessage('Membership application submitted.');setApplication('');await load()}
    catch(e){setMessage(e instanceof Error?e.message:'Could not apply.')}finally{setBusy(false)}
  }
  if(!loaded)return <WorkspaceShell title="YOUR PROFILE"><p role="status">{message||'Loading your profile…'}</p><button onClick={()=>void load()}>RETRY</button></WorkspaceShell>
  const progress=threshold&&threshold>0?Math.max(0,Math.min(100,qualifyingMinutes/threshold*100)):0
  return <WorkspaceShell title="YOUR PROFILE">
    <div className="workspace-grid">
      <section className="workspace-card profile-card">
        <div className="avatar-placeholder"><UserRound size={48}/><span>PROFILE IMAGE</span></div>
        <h2>{displayName}</h2>
        <p className="muted">Your profile photo will appear here when private image storage and upload controls are enabled.</p>
        <form onSubmit={saveProfile} className="workspace-form">
          <label>BIOGRAPHY<textarea maxLength={3000} value={profile.biography??''} onChange={e=>setProfile({...profile,biography:e.target.value})}/></label>
          <label>INTERESTS (comma separated)<input value={profile.interests.join(', ')} onChange={e=>setProfile({...profile,interests:e.target.value.split(',').map(x=>x.trim()).filter(Boolean)})}/></label>
          <label>SKILLS OFFERED (comma separated)<input value={profile.skills_offered.join(', ')} onChange={e=>setProfile({...profile,skills_offered:e.target.value.split(',').map(x=>x.trim()).filter(Boolean)})}/></label>
          <label>PROFILE VISIBILITY<select value={profile.profile_visibility} onChange={e=>setProfile({...profile,profile_visibility:e.target.value as Profile['profile_visibility']})}><option value="private">Private</option><option value="members">Members</option><option value="public">Public</option></select></label>
          <h3>OPTIONAL CONTACT INFORMATION</h3>
          <label>CONTACT EMAIL<input type="email" value={contact.contact_email} onChange={e=>setContact({...contact,contact_email:e.target.value})}/></label>
          <label>PHONE<input value={contact.contact_phone} onChange={e=>setContact({...contact,contact_phone:e.target.value})}/></label>
          <label>WEBSITE<input type="url" value={contact.contact_website} onChange={e=>setContact({...contact,contact_website:e.target.value})}/></label>
          <button className="account-submit" disabled={busy}>SAVE PROFILE <ArrowUpRight size={15}/></button>
        </form>
        <div className="linked-orgs"><h3>ORGANIZATIONS</h3>{linkedOrgs.length?linkedOrgs.map(o=><span key={o.id}>{o.name}</span>):<p>No organizations listed yet.</p>}</div>
        <form className="workspace-inline" onSubmit={addOrganization}><label>ORGANIZATION YOU VOLUNTEER WITH<select value={organizationId} onChange={e=>setOrganizationId(e.target.value)}><option value="">Select an organization</option>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label><button className="account-submit" disabled={!organizationId}>ADD</button></form>
      </section>
      <div className="workspace-stack">
        <section className="workspace-card"><div className="workspace-heading"><Clock3/><h2>MEMBERSHIP QUALIFYING HOURS</h2></div>
          {threshold===null?<p>A qualifying-hours threshold has not yet been formally adopted and published. Your reviewed ledger balance is {Math.floor(qualifyingMinutes/60)}h {qualifyingMinutes%60}m.</p>:<><div className="progress-track"><span style={{width:progress+'%'}}/></div><p><strong>{(qualifyingMinutes/60).toFixed(1)} hours</strong> of {(threshold/60).toFixed(1)} hours · {progress.toFixed(0)}%</p></>}
          <small>Only manager-entered qualifying ledger adjustments count here. Participant-reported activity is shown separately and is not automatically qualifying time.</small>{latestApplication&&<p>Application status: {latestApplication.replaceAll("_"," ")}</p>}{threshold!==null&&qualifyingMinutes>=threshold&&!["submitted","under_review","approved"].includes(latestApplication??"")&&<form onSubmit={apply} className="workspace-form"><label>MEMBERSHIP APPLICATION<textarea required minLength={10} maxLength={5000} value={application} onChange={e=>setApplication(e.target.value)}/></label><button disabled={busy} className="account-submit">APPLY FOR MEMBERSHIP</button></form>}
        </section>
        <section className="workspace-card"><div className="workspace-heading"><CalendarDays/><h2>SCHEDULE / LOG CONTRIBUTION</h2></div>
          <form onSubmit={logActivity} className="workspace-form">
            <label>ACTIVITY<input required value={activity.title} onChange={e=>setActivity({...activity,title:e.target.value})}/></label>
            <label>DESCRIPTION<textarea required value={activity.description} onChange={e=>setActivity({...activity,description:e.target.value})}/></label>
            <label>CATEGORY<select value={activity.category} onChange={e=>setActivity({...activity,category:e.target.value})}>{['mutual_aid','education','storytelling_culture','external_volunteering','community_action','collective_building','other'].map(v=><option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>
            <label>START<input required type="datetime-local" value={activity.started_at} onChange={e=>setActivity({...activity,started_at:e.target.value})}/></label>
            <label>END<input required type="datetime-local" value={activity.ended_at} onChange={e=>setActivity({...activity,ended_at:e.target.value})}/></label>
            <label>LOCATION<input value={activity.location_label} onChange={e=>setActivity({...activity,location_label:e.target.value})}/></label>
            <label><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)}/> {participantDeclaration}</label><button className="account-submit" disabled={busy}>{attested?"AFFIRM AND SUBMIT":"SAVE DRAFT"} <ArrowUpRight size={15}/></button>
          </form>
        </section>
        <section className="workspace-card"><h2>RECENT CONTRIBUTIONS</h2>{activities.length===0?<p>No activities recorded yet.</p>:activities.map(a=><div className="activity-summary" key={a.id}><b>{a.title}</b><span>{new Date(a.started_at).toLocaleDateString()} · {Math.floor(a.duration_minutes/60)}h {a.duration_minutes%60}m · {a.record_status}</span>{a.record_status==="draft"&&<button type="button" disabled={busy||!attested} onClick={()=>void attestDraft(a.id)}>AFFIRM AND SUBMIT THIS DRAFT</button>}</div>)}</section>
      </div>
    </div>
    {message&&<p className="account-message" role="status">{message}</p>}
  </WorkspaceShell>
}

export function CommunityForum({session}:{session:Session|null}){
 if(!session)return <WorkspaceShell title="THE COMMON ROOM"><p>Sign in to participate in community discussions.</p></WorkspaceShell>
 return <CommunityForumContent key={session.accessToken} session={session}/>
}
type Post = {id:string;title:string;body:string;created_at:string;category_id:string}
type Reply = {id:string;body:string;created_at:string}
function CommunityForumContent({session}:{session:Session}){
 const [categories,setCategories]=useState<{id:string;name:string;description:string}[]>([])
 const [posts,setPosts]=useState<Post[]>([])
 const [category,setCategory]=useState('')
 const [title,setTitle]=useState('')
 const [body,setBody]=useState('')
 const [message,setMessage]=useState('')
 const [busy,setBusy]=useState(false)
 const [open,setOpen]=useState<string|null>(null)
 const [replies,setReplies]=useState<Reply[]>([])
 const [reply,setReply]=useState('')
 async function load(){
  try{const data=await api<{categories:typeof categories;posts:Post[]}>('/api/forum',session);setCategories(data.categories);setPosts(data.posts);setCategory(old=>old||data.categories[0]?.id||'')}
  catch(e){setMessage(e instanceof Error?e.message:'Could not load discussions.')}
 }
 useEffect(()=>{void load()},[session])
 async function publish(e:FormEvent){
  e.preventDefault();setBusy(true)
  try{await api('/api/forum',session,{method:'POST',body:JSON.stringify({category_id:category,title,body})});setMessage('Discussion posted.');setTitle('');setBody('');await load()}
  catch(e){setMessage(e instanceof Error?e.message:'Could not publish discussion.')}finally{setBusy(false)}
 }
 async function openThread(id:string){
  setOpen(null);setReplies([]);setReply('')
  try{const data=await api<{replies:Reply[]}>('/api/forum/'+encodeURIComponent(id)+'/replies',session);setReplies(data.replies);setOpen(id)}
  catch(e){setMessage(e instanceof Error?e.message:'Could not load replies.')}
 }
 async function publishReply(e:FormEvent,id:string){
  e.preventDefault();setBusy(true)
  try{await api('/api/forum/'+encodeURIComponent(id)+'/replies',session,{method:'POST',body:JSON.stringify({body:reply})});await openThread(id)}
  catch(e){setMessage(e instanceof Error?e.message:'Could not publish reply.')}finally{setBusy(false)}
 }
 return <WorkspaceShell title="THE COMMON ROOM">
  <p className="workspace-intro">Volunteers can discuss events, help needed, and skills offered. Formal members also have access to governance and organizational-development discussions.</p>
  {categories.length>0&&<form className="workspace-card workspace-form" onSubmit={publish}><h2>START A DISCUSSION</h2><label>TOPIC<select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>TITLE<input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>MESSAGE<textarea required maxLength={12000} value={body} onChange={e=>setBody(e.target.value)}/></label><button disabled={busy} className="account-submit">POST <ArrowUpRight size={15}/></button></form>}
  {message&&<p className="account-message" role="status">{message}</p>}
  <div className="forum-list">{posts.map(p=><article className="workspace-card" key={p.id}><div className="workspace-heading"><MessageSquare/><span>{categories.find(c=>c.id===p.category_id)?.name??'DISCUSSION'}</span></div><h2>{p.title}</h2><p>{p.body}</p><small>{new Date(p.created_at).toLocaleString()}</small><button type="button" onClick={()=>void openThread(p.id)}>VIEW REPLIES</button>{open===p.id&&<><div>{replies.map(r=><div key={r.id}><p>{r.body}</p><small>{new Date(r.created_at).toLocaleString()}</small></div>)}</div><form className="workspace-form" onSubmit={e=>void publishReply(e,p.id)}><label>REPLY<textarea required maxLength={8000} value={reply} onChange={e=>setReply(e.target.value)}/></label><button disabled={busy}>POST REPLY</button></form></>}</article>)}</div>
 </WorkspaceShell>
}
function WorkspaceShell({children,title}:{children:ReactNode;title:string}){
 return <main className="workspace-page"><div className="workspace-title"><span>COMMONWEALTH COLLECTIVE / MEMBER SPACE</span><h1>{title}<i>.</i></h1></div>{children}</main>
}
