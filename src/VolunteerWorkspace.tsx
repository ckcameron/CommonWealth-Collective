import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { proposedMembershipHours, proposedMembershipMinutes } from './lib/governance'
import { ArrowUpRight, CalendarDays, Clock3, UserRound } from 'lucide-react'
import { api, type Session } from './lib/api'
import { VolunteerCertificates } from './VolunteerCertificates'
import {ProfileMedia} from './ProfileMedia'
import {ForumProfileCard} from './ForumProfileCard'

type ProfileData = {
  displayName: string | null
  profile: {
    biography: string | null
    interests: string[]
    skills_offered: string[]
    profile_visibility: 'private' | 'members' | 'public'
    forum_consent_at: string | null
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
  const { data, status, reload } = useResource<ProfileData>(session, '/api/profile')
  const [tab,setTab]=useState('overview')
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
      forum_share: fields.get('forum_share')==='on' && field(fields,'profile_visibility')!=='private',
      contact_email: field(fields, 'contact_email') || null,
      contact_phone: field(fields, 'contact_phone') || null,
      contact_website: field(fields, 'contact_website') || null,
    })
    reload()
    return 'Profile saved.'
  })
  return <div className="profile-overhaul">
    <header className="profile-summary"><UserRound size={42}/><div><strong>{data?.displayName&&data.displayName.toLowerCase()!=='new member'?data.displayName:session.reportedName??'Volunteer'}</strong><span>Volunteer profile</span></div></header>
    <nav className="profile-tabs" aria-label="Profile sections">{['overview','forum profile','organizations','contributions','certificates','media'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t[0].toUpperCase()+t.slice(1)}</button>)}</nav>
    {tab==='overview'&&<section className="workspace-card profile-card">
      <h2>YOUR DETAILS</h2>
      {status}
      {data&&<div className="profile-overview">
        <p className="profile-bio">{profile?.biography||'Tell the Collective a little about yourself, your interests, and the skills you offer.'}</p>
        <div className="profile-tags" aria-label="Skills offered">{profile?.skills_offered.slice(0,8).map((skill,i)=><span key={i}>{skill}</span>)}</div>
        <small>Profile preference: {profile?.profile_visibility??'private'}. Forum sharing: {profile?.forum_consent_at?'enabled':'off'}. Personal media remains private.</small>
      </div>}
      {data && <details className="profile-edit"><summary>EDIT PROFILE</summary><form onSubmit={save.submit} className="workspace-form">
        <label>YOUR NAME<input name="display_name" required maxLength={120} defaultValue={data.displayName && data.displayName.toLowerCase() !== 'new member' ? data.displayName : session.reportedName ?? ''}/></label>
        <small>We know you by the name you supply, and attest to your identity as you report it. We do not independently verify legal identity or require ID documents.</small>
        <label>BIOGRAPHY<textarea name="biography" maxLength={3000} defaultValue={profile?.biography ?? ''}/></label>
        <label>INTERESTS (comma separated)<input name="interests" defaultValue={profile?.interests.join(', ')}/></label>
        <label>SKILLS OFFERED (comma separated)<input name="skills_offered" defaultValue={profile?.skills_offered.join(', ')}/></label>
        <label>PROFILE VISIBILITY<select name="profile_visibility" defaultValue={profile?.profile_visibility ?? 'private'}>
          <option value="private">Private</option><option value="members">Members</option><option value="public">All signed-in forum participants</option>
        </select></label>
        <label className="forum-consent"><input name="forum_share" type="checkbox" defaultChecked={Boolean(profile?.forum_consent_at)}/> I explicitly agree to share my self-reported name, biography, interests and skills with the selected audience in the skill exchange forum. Do not put private details in these fields. Private visibility overrides this choice; uncheck and save to withdraw.</label>
        <details><summary>OPTIONAL CONTACT INFORMATION</summary><div className="profile-fields">
        <label>CONTACT EMAIL<input name="contact_email" type="email" maxLength={254} defaultValue={contact?.contact_email ?? ''}/></label>
        <label>PHONE<input name="contact_phone" type="tel" maxLength={40} defaultValue={contact?.contact_phone ?? ''}/></label>
        <label>WEBSITE<input name="contact_website" type="url" maxLength={2048} defaultValue={contact?.contact_website ?? ''}/></label>
        </div></details><button className="account-submit" disabled={save.busy}>SAVE PROFILE <ArrowUpRight size={15}/></button>
      </form></details>}{save.status}
    </section>}
      {tab==='forum profile'&&<section className="workspace-card"><h2>YOUR SKILL EXCHANGE PROFILE</h2>{status}
        {data&&<><p>{!profile?.forum_consent_at?'Private preview only. Enable sharing and choose an audience in Edit Profile.':profile.profile_visibility==='members'?'Visible to signed-in voting members on your forum contributions.':'Visible to signed-in forum participants on your forum contributions.'}</p>
        <ForumProfileCard profile={{display_name:data.displayName||session.reportedName||'Volunteer',biography:profile?.biography??null,interests:profile?.interests??[],skills_offered:profile?.skills_offered??[]}}/>
        <button className="account-switch" onClick={()=>setTab('overview')}>Edit profile and sharing preferences</button></>}
      </section>}
      {tab==='organizations'&&<Organizations session={session}/>}
      {tab==='overview'&&qualifyingMinutes !== undefined && <section className="workspace-card">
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
      {tab==='certificates'&&<VolunteerCertificates session={session}/>}
      {tab==='contributions'&&<Contributions session={session}/>}
      {tab==='media'&&<ProfileMedia session={session}/>}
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
  const [visibleActivities,setVisibleActivities]=useState(10)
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
      {data?.activities.slice(0,visibleActivities).map(activity => <div className="activity-summary" key={activity.id}>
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
      {data&&data.activities.length>visibleActivities&&<button className="account-switch" onClick={()=>setVisibleActivities(n=>n+10)}>Show more contributions</button>}
    </section>
  </>
}
