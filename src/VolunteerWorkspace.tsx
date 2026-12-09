import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowUpRight, CalendarDays, Clock3, MessageSquare, UserRound } from 'lucide-react'
import { supabase } from './lib/supabase'

type Profile = {
  biography: string | null
  interests: string[]
  skills_offered: string[]
  profile_image_key: string | null
  profile_visibility: 'private' | 'members' | 'public'
}
type Activity = { id: string; title: string; category: string; started_at: string; duration_minutes: number; record_status: string }

function MfaGate({session,children}:{session:Session|null;children:ReactNode}){
 const [ready,setReady]=useState(false)
 const [unlocked,setUnlocked]=useState(false)
 const [factorId,setFactorId]=useState('')
 const [qr,setQr]=useState('')
 const [code,setCode]=useState('')
 const [mode,setMode]=useState<'enroll'|'challenge'>('enroll')
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 useEffect(()=>{
  let active=true
  async function prepare(){
   if(!supabase||!session){setReady(true);return}
   const assurance=await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
   if(!active)return
   if(assurance.data?.currentLevel==='aal2'){setUnlocked(true);setReady(true);return}
   const factors=await supabase.auth.mfa.listFactors()
   if(!active)return
   const verified=factors.data?.all?.find(f=>f.factor_type==='totp'&&f.status==='verified')
   if(verified){setFactorId(verified.id);setMode('challenge');setReady(true);return}
   const stale=factors.data?.all?.filter(f=>f.factor_type==='totp'&&f.status!=='verified')??[]
   for(const factor of stale)await supabase.auth.mfa.unenroll({factorId:factor.id})
   const enrolled=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:'CommonWealth Collective authenticator'})
   if(!active)return
   if(enrolled.error){setMessage(enrolled.error.message)}else{setFactorId(enrolled.data.id);setQr(enrolled.data.totp.qr_code);setMode('enroll')}
   setReady(true)
  }
  void prepare()
  return()=>{active=false}
 },[session?.user.id])
 async function verify(){
  if(!supabase||!factorId||code.trim().length<6)return
  setBusy(true);setMessage('')
  const challenge=await supabase.auth.mfa.challenge({factorId})
  if(challenge.error){setMessage(challenge.error.message);setBusy(false);return}
  const result=await supabase.auth.mfa.verify({factorId,challengeId:challenge.data.id,code:code.trim()})
  setBusy(false)
  if(result.error){setMessage(result.error.message);return}
  setUnlocked(true);setQr('');setMessage('Authenticator verified. Your session is now at AAL2.')
  await supabase.auth.refreshSession()
 }
 if(!session)return <>{children}</>
 if(!ready)return <WorkspaceShell title="SECURE SIGN-IN"><p>Checking your authentication assurance…</p></WorkspaceShell>
 if(unlocked)return <>{children}</>
 return <WorkspaceShell title="TWO-FACTOR ACCESS">
  <section className="workspace-card mfa-panel">
   <h2>{mode==='enroll'?'SET UP AN AUTHENTICATOR':'VERIFY YOUR AUTHENTICATOR'}</h2>
   <p>{mode==='enroll'?'Scan this QR code with an authenticator app, then enter the six-digit code.':'Enter the current six-digit code from your authenticator app to continue.'}</p>
   {qr&&<img className="mfa-qr" src={qr} alt="Authenticator enrollment QR code"/>}
   <form className="workspace-form" onSubmit={e=>{e.preventDefault();void verify()}}>
    <label>AUTHENTICATOR CODE<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8} required value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/></label>
    <button className="account-submit" disabled={busy||code.trim().length<6}>{busy?'VERIFYING…':'VERIFY & CONTINUE'}</button>
   </form>
   {message&&<p className="account-message" role="alert">{message}</p>}
  </section>
 </WorkspaceShell>
}

export function VolunteerProfile({session}:{session:Session|null}){return <MfaGate session={session}><VolunteerProfileContent session={session}/></MfaGate>}

function VolunteerProfileContent({ session }: { session: Session | null }) {
  const [profile,setProfile]=useState<Profile>({biography:'',interests:[],skills_offered:[],profile_image_key:null,profile_visibility:'members'})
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

  async function load(){
    if(!supabase||!session)return
    const [p,c,a,l,policy,o,links]=await Promise.all([
      supabase.from('volunteer_profiles').select('*').eq('user_id',session.user.id).maybeSingle(),
      supabase.from('volunteer_contact_private').select('*').eq('user_id',session.user.id).maybeSingle(),
      supabase.from('activities').select('id,title,category,started_at,duration_minutes,record_status').eq('participant_id',session.user.id).order('started_at',{ascending:false}).limit(30),
      supabase.from('membership_qualifying_ledger').select('minutes').eq('user_id',session.user.id),
      supabase.from('membership_policy_versions').select('minimum_collective_minutes').not('approved_at','is',null).lte('effective_from',new Date().toISOString().slice(0,10)).order('effective_from',{ascending:false}).limit(1).maybeSingle(),
      supabase.from('organizations').select('id,name').eq('is_active',true).order('name'),
      supabase.from('volunteer_organizations').select('organization_id').eq('user_id',session.user.id),
    ])
    if(p.data)setProfile({...profile,...p.data})
    if(c.data)setContact({...contact,...c.data})
    if(a.data)setActivities(a.data as Activity[])
    if(l.data)setQualifyingMinutes(l.data.reduce((sum,row)=>sum+row.minutes,0))
    if(policy.data?.minimum_collective_minutes!==null&&policy.data?.minimum_collective_minutes!==undefined)setThreshold(policy.data.minimum_collective_minutes)
    if(o.data)setOrgs(o.data)
    if(links.data?.length){setOrganizationId(links.data[0].organization_id);setLinkedOrgs((o.data??[]).filter(org=>links.data.some(link=>link.organization_id===org.id)))}
  }
  useEffect(()=>{void load()},[session?.user.id])

  async function saveProfile(e:FormEvent){
    e.preventDefault();if(!supabase||!session)return
    setBusy(true);setMessage('')
    const {error:pError}=await supabase.from('volunteer_profiles').upsert({
      user_id:session.user.id,...profile,
      interests:profile.interests,
      skills_offered:profile.skills_offered,
      updated_at:new Date().toISOString(),
    })
    const {error:cError}=await supabase.from('volunteer_contact_private').upsert({
      user_id:session.user.id,...contact,updated_at:new Date().toISOString(),
    })
    setBusy(false);setMessage(pError?.message??cError?.message??'Profile saved.')
  }
  async function logActivity(e:FormEvent){
    e.preventDefault();if(!supabase||!session)return
    setBusy(true);setMessage('')
    const {error}=await supabase.from('activities').insert({
      participant_id:session.user.id,title:activity.title,description:activity.description,
      category:activity.category,started_at:new Date(activity.started_at).toISOString(),
      ended_at:new Date(activity.ended_at).toISOString(),location_label:activity.location_label||null,
      record_status:'submitted',participant_attested_at:attested?new Date().toISOString():null,visibility:'private',
    })
    setBusy(false);if(error)setMessage(error.message);else{setMessage('Activity submitted for your attestation/review workflow.');setActivity({title:'',description:'',category:'community_action',started_at:'',ended_at:'',location_label:''});setAttested(false);void load()}
  }
  async function addOrganization(e:FormEvent){
    e.preventDefault();if(!supabase||!session||!organizationId)return
    const {error}=await supabase.from('volunteer_organizations').upsert({user_id:session.user.id,organization_id:organizationId,relationship:'volunteer',public_listing:true})
    setMessage(error?.message??'Organization added to your profile.');if(!error)void load()
  }
  if(!session)return <WorkspaceShell title="YOUR PROFILE"><p>Sign in to view your volunteer profile.</p></WorkspaceShell>
  const progress=threshold&&threshold>0?Math.min(100,qualifyingMinutes/threshold*100):0
  return <WorkspaceShell title="YOUR PROFILE">
    <div className="workspace-grid">
      <section className="workspace-card profile-card">
        <div className="avatar-placeholder"><UserRound size={48}/><span>PROFILE IMAGE</span></div>
        <h2>{session.user.email}</h2>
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
        <div className="linked-orgs"><h3>ORGANIZATIONS</h3>{linkedOrgs.length?linkedOrgs.map(o=><span key={o.id}>{o.name}</span>):<p>No organizations listed yet.</p>}</div>\n        <form className="workspace-inline" onSubmit={addOrganization}><label>ORGANIZATION YOU VOLUNTEER WITH<select value={organizationId} onChange={e=>setOrganizationId(e.target.value)}><option value="">Select an organization</option>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label><button className="account-submit" disabled={!organizationId}>ADD</button></form>
      </section>
      <div className="workspace-stack">
        <section className="workspace-card"><div className="workspace-heading"><Clock3/><h2>MEMBERSHIP QUALIFYING HOURS</h2></div>
          {threshold===null?<p>A qualifying-hours threshold has not yet been formally adopted and published. Your reviewed ledger balance is {Math.floor(qualifyingMinutes/60)}h {qualifyingMinutes%60}m.</p>:<><div className="progress-track"><span style={{width:progress+'%'}}/></div><p><strong>{(qualifyingMinutes/60).toFixed(1)} hours</strong> of {(threshold/60).toFixed(1)} hours · {progress.toFixed(0)}%</p></>}
          <small>Only manager-entered qualifying ledger adjustments count here. Participant-reported activity is shown separately and is not automatically qualifying time.</small>
        </section>
        <section className="workspace-card"><div className="workspace-heading"><CalendarDays/><h2>SCHEDULE / LOG CONTRIBUTION</h2></div>
          <form onSubmit={logActivity} className="workspace-form">
            <label>ACTIVITY<input required value={activity.title} onChange={e=>setActivity({...activity,title:e.target.value})}/></label>
            <label>DESCRIPTION<textarea required value={activity.description} onChange={e=>setActivity({...activity,description:e.target.value})}/></label>
            <label>CATEGORY<select value={activity.category} onChange={e=>setActivity({...activity,category:e.target.value})}>{['mutual_aid','education','storytelling_culture','external_volunteering','community_action','collective_building','other'].map(v=><option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>
            <label>START<input required type="datetime-local" value={activity.started_at} onChange={e=>setActivity({...activity,started_at:e.target.value})}/></label>
            <label>END<input required type="datetime-local" value={activity.ended_at} onChange={e=>setActivity({...activity,ended_at:e.target.value})}/></label>
            <label>LOCATION<input value={activity.location_label} onChange={e=>setActivity({...activity,location_label:e.target.value})}/></label>
            <button className="account-submit" disabled={busy}>SUBMIT ACTIVITY <ArrowUpRight size={15}/></button>
          </form>
        </section>
        <section className="workspace-card"><h2>RECENT CONTRIBUTIONS</h2>{activities.length===0?<p>No activities recorded yet.</p>:activities.map(a=><div className="activity-summary" key={a.id}><b>{a.title}</b><span>{new Date(a.started_at).toLocaleDateString()} · {Math.floor(a.duration_minutes/60)}h {a.duration_minutes%60}m · {a.record_status}</span></div>)}</section>
      </div>
    </div>
    {message&&<p className="account-message" role="status">{message}</p>}
  </WorkspaceShell>
}

export function CommunityForum({session}:{session:Session|null}){return <MfaGate session={session}><CommunityForumContent session={session}/></MfaGate>}

function CommunityForumContent({session}:{session:Session|null}){
 const [categories,setCategories]=useState<{id:string;name:string;description:string}[]>([])
 const [posts,setPosts]=useState<{id:string;title:string;body:string;created_at:string;category_id:string}[]>([])
 const [category,setCategory]=useState('')
 const [title,setTitle]=useState('')
 const [body,setBody]=useState('')
 const [message,setMessage]=useState('')
 async function load(){
  if(!supabase)return
  const [c,p]=await Promise.all([supabase.from('forum_categories').select('id,name,description').order('sort_order'),supabase.from('forum_posts').select('id,title,body,created_at,category_id').eq('status','published').order('created_at',{ascending:false}).limit(50)])
  if(c.data){setCategories(c.data);if(!category&&c.data[0])setCategory(c.data[0].id)}
  if(p.data)setPosts(p.data)
 }
 useEffect(()=>{void load()},[session?.user.id])
 async function publish(e:FormEvent){
  e.preventDefault();if(!supabase||!session)return
  const {error}=await supabase.from('forum_posts').insert({author_id:session.user.id,category_id:category,title,body})
  setMessage(error?.message??'Discussion posted.')
  if(!error){setTitle('');setBody('');void load()}
 }
 return <WorkspaceShell title="THE COMMON ROOM">
  <p className="workspace-intro">Member discussions about events, collective structure and bylaws, organizational development, mutual aid, help needed, and skills offered.</p>
  {!session?<p>Sign in to participate in member discussions.</p>:<form className="workspace-card workspace-form" onSubmit={publish}><h2>START A DISCUSSION</h2><label>TOPIC<select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>TITLE<input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>MESSAGE<textarea required maxLength={12000} value={body} onChange={e=>setBody(e.target.value)}/></label><button className="account-submit">POST <ArrowUpRight size={15}/></button></form>}
  {message&&<p className="account-message">{message}</p>}
  <div className="forum-list">{posts.map(p=><article className="workspace-card" key={p.id}><div className="workspace-heading"><MessageSquare/><span>{categories.find(c=>c.id===p.category_id)?.name??'DISCUSSION'}</span></div><h2>{p.title}</h2><p>{p.body}</p><small>{new Date(p.created_at).toLocaleString()}</small></article>)}</div>
 </WorkspaceShell>
}

function WorkspaceShell({children,title}:{children:ReactNode;title:string}){
 return <main className="workspace-page"><div className="workspace-title"><span>COMMONWEALTH COLLECTIVE / MEMBER SPACE</span><h1>{title}<i>.</i></h1></div>{children}</main>
}
