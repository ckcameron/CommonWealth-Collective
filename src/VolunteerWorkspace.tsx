import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { proposedMembershipHours, proposedMembershipMinutes } from './lib/governance'
import { ArrowUpRight, CalendarDays, Clock3, MessageSquare, UserRound } from 'lucide-react'
import { api, type Session } from './lib/api'
import { VolunteerCertificates } from './VolunteerCertificates'

type ProfileData = {
  displayName: string | null
  profile: {
    biography: string | null
    interests: string[]
    skills_offered: string[]
    profile_visibility: 'private' | 'members' | 'public'
  } | null
  contact: {
    contact_email: string | null
    contact_phone: string | null
    contact_website: string | null
  } | null
  qualifyingMinutes: number
  membershipThresholdMinutes: number | null
}
type Organization = { id: string; name: string; linked: boolean }
type Activity = {
  id: string
  title: string
  category: string
  description: string
  certificate_description: string | null
  certificate_beneficiary: string | null
  location_label: string | null
  started_at: string
  ended_at: string
  duration_minutes: number
  record_status: string
}
type ForumData = {
  categories: { id: string; name: string }[]
  posts: { id: string; title: string; body: string; created_at: string; category_id: string }[]
}

const categories = ['mutual_aid', 'education', 'storytelling_culture', 'external_volunteering', 'community_action', 'collective_building', 'other']
// This is the exact text accepted by validateParticipantDeclaration in the API.
const declaration = 'I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.'

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'The request failed. Please try again.'
}

// Each resource loads independently. An unavailable feed should never turn into
// an empty, editable profile or make a successful write appear to have failed.
function useResource<T>(session: Session, path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  function reload() {
    setData(null)
    setError('')
    setRevision(n => n + 1)
  }
  useEffect(() => {
    let active = true
    api<T>(session, path).then(result => {
      if (active) { setData(result); setError('') }
    }).catch(reason => {
      if (active) { setData(null); setError(errorMessage(reason)) }
    })
    return () => { active = false }
  }, [session, path, revision])

  const status = error
    ? <p role="alert">{error} <button className="account-switch" onClick={reload}>Try again</button></p>
    : !data && <p role="status">Loading…</p>
  return { data, reload, status }
}

function useSubmission(save: (data: FormData, form: HTMLFormElement) => Promise<string>) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      setMessage(await save(new FormData(event.currentTarget), event.currentTarget))
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  const status = message && <p className="account-message" role="status">{message}</p>
  return { submit, busy, status }
}

function field(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim()
}

function list(data: FormData, name: string) {
  return field(data, name).split(',').map(item => item.trim()).filter(Boolean)
}

function WorkspaceShell({ children, title }: { children: ReactNode; title: string }) {
  return <main className="workspace-page">
    <div className="workspace-title"><span>COMMONWEALTH COLLECTIVE / MEMBER SPACE</span><h1>{title}<i>.</i></h1></div>
    {children}
  </main>
}

export function VolunteerProfile({ session }: { session: Session | null }) {
  return <WorkspaceShell title="YOUR PROFILE">
    {session
      ? <ProfileWorkspace key={session.sub} session={session} />
      : <p>Sign in to view your volunteer profile.</p>}
  </WorkspaceShell>
}

function ProfileWorkspace({ session }: { session: Session }) {
  const { data, status } = useResource<ProfileData>(session, '/api/profile')
  const { profile, contact, qualifyingMinutes, membershipThresholdMinutes: threshold } = data ?? {}
  const save = useSubmission(async fields => {
    const interests = list(fields, 'interests')
    const skills_offered = list(fields, 'skills_offered')
    if (interests.length > 40 || skills_offered.length > 40) return 'Enter up to 40 interests and 40 skills.'
    await api<void>(session, '/api/profile', 'PUT', {
      display_name: field(fields, 'display_name'),
      biography: field(fields, 'biography') || null,
      interests,
      skills_offered,
      profile_visibility: field(fields, 'profile_visibility'),
      contact_email: field(fields, 'contact_email') || null,
      contact_phone: field(fields, 'contact_phone') || null,
      contact_website: field(fields, 'contact_website') || null,
    })
    return 'Profile saved.'
  })
  return <div className="workspace-grid">
    <section className="workspace-card profile-card">
      <div className="avatar-placeholder"><UserRound size={48}/><span>PROFILE IMAGE</span></div>
      <h2>{session.email}</h2>
      <p className="muted">Your profile photo will appear here when private image storage and upload controls are enabled.</p>
      {status}
      {data && <form onSubmit={save.submit} className="workspace-form">
        <label>YOUR NAME<input name="display_name" required maxLength={120} defaultValue={data.displayName && data.displayName.toLowerCase() !== 'new member' ? data.displayName : session.reportedName ?? ''}/></label>
        <small>We know you by the name you supply, and attest to your identity as you report it. We do not independently verify legal identity or require ID documents.</small>
        <label>BIOGRAPHY<textarea name="biography" maxLength={3000} defaultValue={profile?.biography ?? ''}/></label>
        <label>INTERESTS (comma separated)<input name="interests" defaultValue={profile?.interests.join(', ')}/></label>
        <label>SKILLS OFFERED (comma separated)<input name="skills_offered" defaultValue={profile?.skills_offered.join(', ')}/></label>
        <label>PROFILE VISIBILITY<select name="profile_visibility" defaultValue={profile?.profile_visibility ?? 'private'}>
          <option value="private">Private</option><option value="members">Members</option><option value="public">Public</option>
        </select></label>
        <h3>OPTIONAL CONTACT INFORMATION</h3>
        <label>CONTACT EMAIL<input name="contact_email" type="email" maxLength={254} defaultValue={contact?.contact_email ?? ''}/></label>
        <label>PHONE<input name="contact_phone" type="tel" maxLength={40} defaultValue={contact?.contact_phone ?? ''}/></label>
        <label>WEBSITE<input name="contact_website" type="url" maxLength={2048} defaultValue={contact?.contact_website ?? ''}/></label>
        <button className="account-submit" disabled={save.busy}>SAVE PROFILE <ArrowUpRight size={15}/></button>
        {save.status}
      </form>}
      <Organizations session={session}/>
    </section>
    <div className="workspace-stack">
      {qualifyingMinutes !== undefined && <section className="workspace-card">
        <div className="workspace-heading"><Clock3/><h2>MEMBERSHIP QUALIFYING HOURS</h2></div>
        {threshold == null
          ? <><p>The proposed threshold is {proposedMembershipHours} hours, pending formal adoption. Your reviewed ledger balance is {duration(qualifyingMinutes)}.</p>
              <progress value={Math.max(0, Math.min(qualifyingMinutes, proposedMembershipMinutes))} max={proposedMembershipMinutes} aria-label="Proposed qualifying hours progress"/>
              <p><strong>{duration(qualifyingMinutes)}</strong> of {duration(proposedMembershipMinutes)} (draft target only; no membership eligibility is granted).</p><a href="/bylaws">Read the proposed bylaws</a></>
          : <>
              {threshold > 0 && <progress value={Math.max(0, Math.min(qualifyingMinutes, threshold))} max={threshold} aria-label="Qualifying minutes"/>}
              <p><strong>{duration(qualifyingMinutes)}</strong> of {duration(threshold)}</p>
            </>}
        <small>Only manager-entered qualifying ledger adjustments count here. Participant-reported activity is shown separately and is not automatically qualifying time.</small>
      </section>}
      <VolunteerCertificates session={session}/>
      <Contributions session={session}/>
    </div>
  </div>
}

function Organizations({ session }: { session: Session }) {
  const { data, status, reload } = useResource<{ organizations: Organization[] }>(session, '/api/organizations')
  const linked = data?.organizations.filter(org => org.linked) ?? []
  const available = data?.organizations.filter(org => !org.linked) ?? []
  const add = useSubmission(async fields => {
    const id = field(fields, 'organization')
    await api<void>(session, '/api/organizations/' + encodeURIComponent(id), 'PUT')
    reload()
    return 'Organization added to your profile.'
  })
  return <>
    <div className="linked-orgs">
      <h3>ORGANIZATIONS</h3>
      {status}
      {linked.map(org => <span key={org.id}>{org.name}</span>)}
      {data && !linked.length && <p>No organizations listed yet.</p>}
    </div>
    {available.length > 0 && <form className="workspace-inline" onSubmit={add.submit}>
      <label>ORGANIZATION YOU VOLUNTEER WITH<select name="organization" required defaultValue="">
        <option value="">Select an organization</option>
        {available.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
      </select></label>
      <button className="account-submit" disabled={add.busy}>ADD</button>
    </form>}
    {add.status}
  </>
}

function duration(minutes: number) {
  return (minutes < 0 ? '−' : '') + Math.floor(Math.abs(minutes) / 60) + 'h ' + Math.abs(minutes) % 60 + 'm'
}

function Contributions({ session }: { session: Session }) {
  const { data, status, reload } = useResource<{ activities: Activity[] }>(session, '/api/activities')
  const create = useSubmission(async (fields, form) => {
    const start = Date.parse(field(fields, 'started_at'))
    const end = Date.parse(field(fields, 'ended_at'))
    const minutes = (end - start) / 60000
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) return 'The end must be 1 minute to 24 hours after the start.'
    await api(session, '/api/activities', 'POST', {
      title: field(fields, 'title'),
      description: field(fields, 'description'),
      certificate_description: field(fields, 'certificate_description') || null,
      certificate_beneficiary: field(fields, 'certificate_beneficiary') || null,
      category: field(fields, 'category'),
      started_at: new Date(start).toISOString(),
      ended_at: new Date(end).toISOString(),
      location_label: field(fields, 'location_label') || null,
      visibility: 'private',
    })
    form.reset()
    reload()
    return 'Draft saved. Review the entry under Recent Contributions and attest after completing the work.'
  })
  const attest = useSubmission(async fields => {
    const id = field(fields, 'activity')
    await api(session, '/api/activities/' + encodeURIComponent(id) + '/attest', 'POST', { declaration })
    reload()
    return 'Activity submitted for independent review.'
  })
  return <>
    <section className="workspace-card">
      <div className="workspace-heading"><CalendarDays/><h2>SCHEDULE / LOG CONTRIBUTION</h2></div>
      <form onSubmit={create.submit} className="workspace-form">
        <label>ACTIVITY<input name="title" required maxLength={160}/></label>
        <label>DESCRIPTION<textarea name="description" required maxLength={5000}/></label>
        <label>FOR WHOM / ORGANIZATION (optional)<input name="certificate_beneficiary" maxLength={160} placeholder="Organization name or general beneficiary group"/></label>
        <label>BRIEF DESCRIPTION FOR CERTIFICATE (optional)<textarea name="certificate_description" maxLength={280} placeholder="Briefly describe the work you performed"/></label>
        <small>Use shareable descriptions and organization/group names only. Do not include private individuals’ names, contact details, addresses, links or sensitive information. Certificates may use a shortened activity description if no separate summary is supplied.</small>
        <label>CATEGORY<select name="category" defaultValue="community_action">
          {categories.map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}
        </select></label>
        <label>START<input name="started_at" required type="datetime-local"/></label>
        <label>END<input name="ended_at" required type="datetime-local"/></label>
        <label>LOCATION<input name="location_label"/></label>
        <button className="account-submit" disabled={create.busy || attest.busy}>SAVE DRAFT <ArrowUpRight size={15}/></button>
        {create.status}
      </form>
    </section>
    <section className="workspace-card">
      <h2>RECENT CONTRIBUTIONS</h2>
      {status}
      {attest.status}
      {data?.activities.length === 0 && <p>No activities recorded yet.</p>}
      {data?.activities.map(activity => <div className="activity-summary" key={activity.id}>
        <b>{activity.title}</b>
        <span>{new Date(activity.started_at).toLocaleString()} – {new Date(activity.ended_at).toLocaleString()} · {duration(activity.duration_minutes)} · {activity.record_status}</span>
        {activity.record_status === 'draft' && <details>
          <summary>Review draft</summary>
          <p>{activity.category.replaceAll('_', ' ')}{activity.location_label && ' · ' + activity.location_label}</p>
          <p>{activity.description}</p>
          {activity.certificate_beneficiary&&<p>For: {activity.certificate_beneficiary}</p>}
          {activity.certificate_description&&<p>Certificate summary: {activity.certificate_description}</p>}
          {Date.parse(activity.ended_at) > Date.now()
            ? <p>Return after the activity ends to attest.</p>
            : <form onSubmit={attest.submit}>
                <input type="hidden" name="activity" value={activity.id}/>
                <p><label><input type="checkbox" required/> {declaration}</label></p>
                <button className="account-submit" disabled={attest.busy || create.busy}>ATTEST &amp; SUBMIT</button>
              </form>}
        </details>}
      </div>)}
    </section>
  </>
}

export function CommunityForum({ session }: { session: Session | null }) {
  return <WorkspaceShell title="THE COMMON ROOM">
    <p className="workspace-intro">Volunteers can discuss events, help needed, and skills offered. Formal members also have access to collective governance and organizational development.</p>
    {session
      ? <Forum key={session.sub} session={session}/>
      : <p>Sign in to participate in community discussions.</p>}
  </WorkspaceShell>
}

function Forum({ session }: { session: Session }) {
  const { data, status, reload } = useResource<ForumData>(session, '/api/forum')
  const topics = data?.categories ?? []
  const publish = useSubmission(async (fields, form) => {
    await api(session, '/api/forum', 'POST', {
      category_id: field(fields, 'category'),
      title: field(fields, 'title'),
      body: field(fields, 'body'),
    })
    form.reset()
    reload()
    return 'Discussion posted.'
  })
  return <>
    {status}
    {topics.length > 0 && <form className="workspace-card workspace-form" onSubmit={publish.submit}>
      <h2>START A DISCUSSION</h2>
      <label>TOPIC<select name="category" required>
        {topics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
      </select></label>
      <label>TITLE<input name="title" required maxLength={180}/></label>
      <label>MESSAGE<textarea name="body" required maxLength={12000}/></label>
      <button className="account-submit" disabled={publish.busy}>POST <ArrowUpRight size={15}/></button>
    </form>}
    {publish.status}
    {data && !topics.length && <p>No topics are open for posting.</p>}
    {data?.posts.length === 0 && <p>No discussions have been posted yet.</p>}
    <div className="forum-list">
      {data?.posts.map(post => <article className="workspace-card" key={post.id}>
        <div className="workspace-heading"><MessageSquare/><span>{data.categories.find(topic => topic.id === post.category_id)?.name ?? 'DISCUSSION'}</span></div>
        <h2>{post.title}</h2><p>{post.body}</p>
        <small>{new Date(post.created_at).toLocaleString()}</small><ForumReplies session={session} postId={post.id}/>
      </article>)}
    </div>
  </>
}

function ForumReplies({session,postId}:{session:Session;postId:string}){
 const [open,setOpen]=useState(false)
 return <>{open?<ReplyThread session={session} postId={postId}/>:<button type="button" onClick={()=>setOpen(true)}>VIEW REPLIES</button>}</>
}
function ReplyThread({session,postId}:{session:Session;postId:string}){
 const path='/api/forum/'+encodeURIComponent(postId)+'/replies'
 const {data,status,reload}=useResource<{replies:{id:string;body:string;created_at:string}[]}>(session,path)
 const submit=useSubmission(async(fields,form)=>{
  await api(session,path,'POST',{body:field(fields,'reply')});form.reset();reload();return 'Reply posted.'
 })
 return <div>{status}{data?.replies.map(r=><div key={r.id}><p>{r.body}</p><small>{new Date(r.created_at).toLocaleString()}</small></div>)}<form className="workspace-form" onSubmit={submit.submit}><label>REPLY<textarea name="reply" required maxLength={8000}/></label><button className="account-submit" disabled={submit.busy}>POST REPLY</button>{submit.status}</form></div>
}
