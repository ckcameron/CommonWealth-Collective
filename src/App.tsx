import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowDownRight, ArrowUpRight, CalendarDays, Clock3, Menu, Plus, X, ShieldCheck, LogOut } from 'lucide-react'
import { supabase } from './lib/supabase'
import { VolunteerProfile, CommunityForum } from './VolunteerWorkspace'
import { AnnouncementFeed, EventArchive } from './PublicUpdates'
import { TermsPrivacy } from './TermsPrivacy'
import { People } from './People'

type Page = 'home' | 'about' | 'people' | 'volunteer' | 'membership' | 'calendar' | 'account' | 'profile' | 'forum' | 'terms' | 'confirmation'

const nav: { id: Page; label: string }[] = [
  { id: 'about', label: 'ABOUT' },
  { id: 'people', label: 'PEOPLE' },
  { id: 'terms', label: 'TERMS & PRIVACY' },
  { id: 'confirmation', label: 'VOLUNTEER CONFIRMATION' },
  { id: 'volunteer', label: 'GET INVOLVED' },
  { id: 'membership', label: 'MEMBERSHIP' },
  { id: 'calendar', label: 'CALENDAR' },
  { id: 'forum', label: 'FORUM' },
  { id: 'profile', label: 'MY PROFILE' },
  { id: 'account', label: 'ACCOUNT' },
]

function Header({ page, go }: { page: Page; go: (p: Page) => void }) {
  const [open, setOpen] = useState(false)
  return <header className="site-header">
    <button className="wordmark" onClick={() => go('home')} aria-label="CommonWealth Collective home">
      <span className="wordmark-mark">CW<span>✳</span></span>
      <span className="wordmark-name">COMMONWEALTH<br />COLLECTIVE</span>
    </button>
    <button className="mobile-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation">{open ? <X /> : <Menu />}</button>
    <nav className={open ? 'nav nav-open' : 'nav'} aria-label="Main navigation">
      {nav.map(item => <button key={item.id} className={page === item.id ? 'nav-link active' : 'nav-link'} onClick={() => { go(item.id); setOpen(false) }}>{item.label}</button>)}
      <button className="nav-join" onClick={() => { go('account'); setOpen(false) }}>ACCOUNT / SIGN IN <ArrowUpRight size={15} /></button>
    </nav>
  </header>
}

function Footer({ go }: { go: (p: Page) => void }) {
  return <footer className="footer">
    <div className="footer-top"><div><div className="footer-brand">COMMONWEALTH<br /><span>COLLECTIVE.</span></div><p>Shared power. Common future.</p></div>
      <div className="footer-links"><button onClick={() => go('about')}>About</button><button onClick={() => go('volunteer')}>Get involved</button><button onClick={() => go('membership')}>Membership</button><button onClick={() => go('calendar')}>Calendar</button><button onClick={() => go('terms')}>Terms & privacy</button><button onClick={() => go('confirmation')}>Volunteer confirmation</button><a href="mailto:admin@commonwealthcollective.la">Contact</a><a href="mailto:abuse@commonwealth.la">Report abuse</a></div>
      <div className="footer-note">A community is something<br />we make together.</div></div>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} COMMONWEALTH COLLECTIVE</span><span>BE EXCELLENT TO EACH OTHER.</span><span>INDEPENDENTLY ORGANIZED · LOS ANGELES</span></div>
  </footer>
}

function Eyebrow({ children }: { children: ReactNode }) { return <div className="eyebrow"><span />{children}</div> }

function Home({ go }: { go: (p: Page) => void }) {
  return <>
    <section className="hero">
      <div className="hero-grain" />
      <div className="hero-content">
        <Eyebrow>PEOPLE POWER / COMMUNITY CULTURE / MUTUAL AID</Eyebrow>
        <h1>WE MAKE<br />OUR <em>OWN</em><br />COMMON<br />WEALTH<span className="red-dot">.</span></h1>
        <div className="hero-bottom"><p>A living network of people sharing what we know, what we can do, and what we have — building a future none of us can build alone.</p><button className="round-link" onClick={() => go('about')} aria-label="Discover the collective"><ArrowDownRight /></button></div>
      </div>
      <div className="hero-side">LOS ANGELES · EVERYWHERE<br />EST. BY THE PEOPLE</div>
      <div className="hero-index">01 / 05</div>
    </section>
    <AnnouncementFeed />\n    <section className="ticker" aria-label="Our principles"><div>KNOWLEDGE IS COMMON WEALTH <b>✳</b> SKILLS ARE COMMON WEALTH <b>✳</b> CULTURE IS COMMON WEALTH <b>✳</b> CARE IS COMMON WEALTH <b>✳</b> </div></section>
    <section className="intro section-pad">
      <div className="section-label">01 — THE BIG IDEA</div>
      <div className="intro-copy"><Eyebrow>NOT A CHARITY. A COLLECTIVE.</Eyebrow><h2>WE ALL HAVE<br />SOMETHING TO<br /><span>BRING TO THE TABLE.</span></h2><p className="lead">CommonWealth Collective cultivates the shared wealth of our communities: knowledge, experience, relationships, skills, culture, and collective capacity.</p><p>Through storytelling, public education, civic participation, mutual aid, and organized community service, we create ways for people to contribute their abilities and experiences toward a more equitable and resilient society.</p><button className="text-link" onClick={() => go('about')}>GET TO KNOW US <ArrowUpRight size={17} /></button></div>
    </section>
    <section className="photo-band">
      <div className="photo-panel photo-one"><div className="photo-caption">01 / STORIES ARE A FORM OF WEALTH</div></div>
      <div className="photo-panel photo-two"><div className="photo-caption">02 / SHOW UP FOR EACH OTHER</div></div>
      <div className="photo-stamp">PEOPLE<br />POWER<br /><span>✳</span></div>
    </section>
    <section className="pillars section-pad">
      <div className="section-label">02 — WHAT WE DO</div><div className="pillar-heading"><h2>MAKE IT<br /><em>MATTER.</em></h2><p>Contribution takes many forms. We make room for the things people already know how to do — and the things they want to learn.</p></div>
      <div className="pillar-grid">
        {[
          ['01','MUTUAL AID','Neighbors helping neighbors. Practical support, shared resources, and solidarity without judgment.'],
          ['02','KNOWLEDGE EXCHANGE','Workshops, teaching, conversations, storytelling, and skills shared freely.'],
          ['03','COMMUNITY ACTION','Volunteering with local organizations, civic participation, and projects shaped by community needs.'],
          ['04','CULTURE & CONNECTION','Art, music, performances, gatherings, and the relationships that make a community real.'],
        ].map(([n,t,d]) => <article className="pillar" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p><Plus size={18} /></article>)}
      </div>
    </section>
    <section className="manifesto"><div className="manifesto-mark">✳</div><Eyebrow>A SIMPLE STANDARD. A DAILY PRACTICE.</Eyebrow><h2>BE EXCELLENT<br />TO EACH OTHER<span>.</span></h2><button className="light-link" onClick={() => go('about')}>READ OUR STORY <ArrowUpRight size={16} /></button></section>
    <section className="next-up section-pad"><div className="section-label">03 — GET IN THE MIX</div><div className="next-grid"><div><Eyebrow>THERE'S ROOM FOR YOU HERE</Eyebrow><h2>DO A LITTLE.<br /><em>CHANGE A LOT.</em></h2></div><div className="next-actions"><button onClick={() => go('volunteer')}><span>01</span><b>Share your time & skills</b><ArrowUpRight /></button><button onClick={() => go('membership')}><span>02</span><b>Become a member</b><ArrowUpRight /></button><button onClick={() => go('calendar')}><span>03</span><b>Find the next gathering</b><ArrowUpRight /></button></div></div></section>
  </>
}

function About() {
  return <PageShell number="01" title={<>WHO WE ARE<span>.</span></>} kicker="ABOUT THE COLLECTIVE">
    <div className="prose-grid"><div><h2>WE BELIEVE THE MOST VALUABLE THINGS WE HAVE ARE THE THINGS WE SHARE.</h2></div><div><p>CommonWealth Collective is an independently organized, member-governed community built around a simple idea: our communities are richer when people can share their knowledge, time, skills, stories, creativity, and care.</p><p>We bring people together to learn from one another, support neighbors, contribute to community projects, and make culture together. We are building the relationships and shared capacity that make collective action possible.</p><p>Our ambition is both practical and expansive: begin with people and projects, grow a durable network, and work toward welcoming physical community spaces where learning, art, mutual aid, and public life can happen side by side.</p></div></div>
    <div className="values-strip"><div><span>01</span><b>MEMBER-GOVERNED</b><p>Those who make the collective shape its direction.</p></div><div><span>02</span><b>NON-HIERARCHICAL</b><p>Shared responsibility, transparent decisions, distributed initiative.</p></div><div><span>03</span><b>OPEN-HANDED</b><p>Knowledge and community capacity grow when shared.</p></div></div>
    <section className="work-requirements-position">
      <Eyebrow>OUR POSITION ON PUBLIC BENEFITS</Eyebrow>
      <h2>POVERTY IS NOT A MORAL FAILURE.<br /><em>BENEFITS ARE NOT A PRIVILEGE TO BE EARNED.</em></h2>
      <p>CommonWealth Collective states its unequivocal opposition to work requirements attached to Medicaid and the Supplemental Nutrition Assistance Program (SNAP). We regard these requirements as an indignity imposed on people already navigating poverty, illness, disability, unstable work, caregiving, and the administrative burdens of daily survival. We express our distaste for these policies and our disgust at the needless complications they introduce into the lives of people seeking basic support.</p>
      <p>In our view, it is not the proper role of government to make the lives of people with the fewest resources harder or more complicated as a condition of receiving healthcare or food assistance. Work requirements do not treat the causes of poverty, make healthcare more accessible, or meaningfully reduce the public costs of these programs. Instead, they add paperwork, verification demands, and the risk of losing essential support.</p>
      <p>We consider these requirements a slight and an insult to the struggle of people who are already struggling. Access to healthcare and food should not be turned into an administrative test of deservingness. Our commitment is to dignity, practical solidarity, and policies that reduce hardship rather than compound it.</p>
    </section>
    <section className="excellent"><Eyebrow>OUR CULTURAL NORTH STAR</Eyebrow><h2>BE EXCELLENT<br />TO EACH OTHER<span>.</span></h2><p>This principle was inspired in part by the founder's time at Noisebridge, the community-run hackerspace in San Francisco. It is a reminder that how we treat one another is not separate from what we build — it is the foundation of it.</p><p>CommonWealth Collective is independently organized and is not affiliated with Noisebridge.</p></section>
    <section className="governance"><Eyebrow>HOW WE ORGANIZE</Eyebrow><h2>POWER FLOWS<br />THROUGH THE PEOPLE.</h2><div className="governance-grid"><div><b>THE MEMBERS</b><p>Members participate in assemblies, shape priorities, and elect the board. Meetings are intended to be open gatherings, with formal voting rights reserved to voting members.</p></div><div><b>THE BOARD</b><p>Directors provide accountable corporate governance and carry the legal and fiduciary responsibilities assigned to the board.</p></div><div><b>THE COLLECTIVE MANAGER</b><p>The manager coordinates day-to-day operations and helps turn member decisions into practical work.</p></div></div><p className="small-note">Founding and leadership biographies will be published here once the initial directors and manager have confirmed their roles and approved their bios.</p></section>
  </PageShell>
}

function Volunteer() {
  return <PageShell number="02" title={<>PUT YOUR<br /><em>GOOD TO WORK.</em></>} kicker="GET INVOLVED">
    <div className="prose-grid"><div><h2>THERE ARE A THOUSAND WAYS TO SHOW UP.</h2></div><div><p>Give an hour. Teach something you know. Help a neighbor. Tell a story. Lend a hand to an organization doing work you believe in. Contribution is bigger than a job title or a donation.</p><p>We are building a community activity system where participants can record what they did, when and where they did it, how much time they contributed, and whether they are comfortable sharing photos or other supporting media.</p></div></div>
    <div className="activity-list"><div className="activity-head"><span>WAYS TO CONTRIBUTE</span><span>EVERY SKILL COUNTS</span></div>{[['01','MUTUAL AID','Help a neighbor, share resources, or organize practical support.'],['02','TEACH & LEARN','Lead a workshop, tutor, host a discussion, or share a skill.'],['03','STORY & CULTURE','Record community histories, tell stories, make art, or organize a performance.'],['04','VOLUNTEER','Contribute time to a community organization or local project.'],['05','BUILD THE COLLECTIVE','Help organize, maintain, promote, and strengthen CommonWealth Collective.']].map(([n,t,d])=><div className="activity-row" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p><ArrowUpRight /></div>)}</div>
    <section className="recording"><div><Eyebrow>MAKE YOUR WORK VISIBLE</Eyebrow><h2>YOUR TIME<br />COUNTS.</h2><p>Our planned contribution log will let participants record activities, dates, duration, categories, descriptions, and locations. You will be able to choose whether media is private or shared. Monthly summaries will itemize recorded activity and include a participant attestation.</p><p>Work that directly builds the Collective will be separately identified for internal membership purposes and will also appear in the overall contribution total.</p></div><aside><Clock3 size={27}/><b>HONEST RECORDS.<br />CLEAR CATEGORIES.</b><p>Participants attest to the time they personally contributed. Organizational confirmation will be limited to activities the Collective can reasonably verify.</p><span>MEMBERSHIP THRESHOLDS AND THE MEMBER PORTAL ARE IN DEVELOPMENT.</span></aside></section>
    <div className="callout"><h2>HAVE A PROJECT<br />THAT NEEDS PEOPLE?</h2><p>We want to connect volunteers with organizations and neighbors who could use an extra set of hands. The public opportunity directory is being developed.</p><span>OPPORTUNITY DIRECTORY — COMING SOON</span></div>
    <p className="disclaimer">Activity records describe contributions reported by participants and, where applicable, confirmed by the organization. They are not a guarantee that any government agency, benefits program, employer, or third party will accept an activity or hour for a particular purpose.</p>
  </PageShell>
}

function Membership() {
  return <PageShell number="03" title={<>BELONG TO<br /><em>SOMETHING.</em></>} kicker="MEMBERSHIP">
    <div className="prose-grid"><div><h2>MEMBERSHIP IS PARTICIPATION, NOT A PRICE TAG.</h2></div><div><p>CommonWealth Collective is being built by the people who take part in it. Membership is a way to share responsibility for the organization, help set its direction, and take part in its ongoing community.</p><p>People begin by participating in activities and contributing to the collective. Once the published contribution criteria are met, they may apply for membership. Applications are considered through the member-governance process at a monthly meeting.</p></div></div>
    <div className="membership-steps">{[['01','SHOW UP','Take part in community activities, events, mutual aid, and shared learning.'],['02','CONTRIBUTE','Help strengthen the Collective through organizing, maintenance, outreach, and other internal work.'],['03','APPLY','When the adopted contribution threshold is met, submit a membership application.'],['04','DECIDE TOGETHER','Membership applications are considered by the voting membership at a monthly meeting.']].map(([n,t,d])=><div key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}</div>
    <section className="dues"><div><Eyebrow>NO ONE SHOULD BE PRICED OUT</Eyebrow><h2>PAY WHAT<br /><em>YOU CAN.</em></h2></div><div><p>Any dues structure will be voluntary and designed around a sliding scale, including a $0 option for people who cannot contribute financially. Financial contribution is not a substitute for participation, and inability to pay should not prevent someone from belonging.</p><p>Specific dues, eligibility criteria, and membership procedures will be finalized through the organization's formal governance process.</p></div></section>
    <section className="meeting-card"><CalendarDays size={30}/><div><Eyebrow>MEMBER ASSEMBLY</Eyebrow><h2>ONE TABLE.<br />MANY VOICES.</h2><p>Monthly general assemblies are planned as the regular place for member discussion, proposals, and decisions. A weekly virtual member gathering is also being organized.</p><span>MEETING SCHEDULE AND VIDEO LINK WILL BE PUBLISHED HERE WHEN CONFIRMED.</span></div></section>
  </PageShell>
}

function Calendar() {
  return <PageShell number="04" title={<>MAKE TIME<br /><em>TOGETHER.</em></>} kicker="CALENDAR & GATHERINGS">
    <div className="prose-grid"><div><h2>COMMUNITY DOESN'T HAPPEN BY ACCIDENT.</h2></div><div><p>Gatherings are where ideas become relationships and relationships become action. This calendar will list public events, workshops, volunteer days, performances, and community meetings.</p><p>Events shown here will be published once dates, locations, and hosts are confirmed. No placeholder event listings are presented as scheduled activities.</p></div></div>
    <EventArchive />
  </PageShell>
}


function Account({ session, authReady }: { session: Session | null; authReady: boolean }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [verificationId, setVerificationId] = useState<string | null>(null)
  const [verificationStatus, setVerificationStatus] = useState<string | null>(null)
  const [verificationUrl, setVerificationUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !session) return
    let active = true
    supabase.from('identity_verifications')
      .select('id, status')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) setMessage('Could not load verification status.')
        if (data) {
          setVerificationId(data.id)
          setVerificationStatus(data.status)
        }
      })
    return () => { active = false }
  }, [session])

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage('')
    const result = mode === 'signup'
      ? await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName.trim() } },
        })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (result.error) {
      setMessage(result.error.message)
      return
    }
    if (mode === 'signup' && !result.data.session) {
      setMessage('Account created. Check your email for the confirmation link, then return here to sign in.')
    } else {
      setMessage('Signed in successfully.')
    }
  }

  async function startVerification() {
    if (!supabase) return
    setBusy(true)
    setMessage('')
    const { data, error } = await supabase.functions.invoke('credflare-verification', {
      body: { action: 'start' },
    })
    setBusy(false)
    if (data?.verification_id && !data?.verification_url) {
      setVerificationId(data.verification_id)
      setVerificationStatus(data.status ?? null)
    }
    if (error || !data?.verification_id || !data?.verification_url) {
      setMessage(data?.error ?? error?.message ?? 'Could not start identity verification.')
      return
    }
    setVerificationId(data.verification_id)
    setVerificationStatus(data.status)
    setVerificationUrl(data.verification_url)
    setMessage('Your private verification link is ready. Open it to continue with Credflare.')
  }

  async function refreshVerification() {
    if (!supabase || !verificationId) return
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('credflare-verification', {
      body: { action: 'status', verification_id: verificationId },
    })
    setBusy(false)
    if (error || !data?.status) {
      setMessage(data?.error ?? error?.message ?? 'Could not refresh verification status.')
      return
    }
    setVerificationStatus(data.status)
    setMessage('Verification status refreshed.')
  }

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    setVerificationId(null)
    setVerificationStatus(null)
    setVerificationUrl(null)
    setMessage('You have signed out.')
  }

  return <PageShell number="05" title={<>YOUR<br /><em>ACCOUNT.</em></>} kicker="MEMBER ACCESS">
    {!supabase ? <section className="account-panel"><h2>ACCOUNT SERVICES NOT CONFIGURED.</h2><p>Supabase project settings have not been added to this deployment. No account data is being collected by this page.</p></section>
      : !authReady ? <section className="account-panel"><p>Loading account session…</p></section>
      : !session ? <section className="account-panel">
        <Eyebrow>{mode === 'signup' ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}</Eyebrow>
        <h2>{mode === 'signup' ? 'START HERE.' : 'SIGN IN.'}</h2>
        <form className="account-form" onSubmit={submitAuth}>
          {mode === 'signup' && <label>DISPLAY NAME<input required maxLength={120} autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} /></label>}
          <label>EMAIL<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>PASSWORD<input type="password" required minLength={8} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button className="account-submit" disabled={busy}>{busy ? 'PLEASE WAIT…' : mode === 'signup' ? 'CREATE ACCOUNT' : 'SIGN IN'} <ArrowUpRight size={16}/></button>
        </form>
        <button className="account-switch" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setMessage('') }}>
          {mode === 'signup' ? 'Already have an account? Sign in.' : 'Need an account? Create one.'}
        </button>
        {message && <p className="account-message" role="status">{message}</p>}
      </section>
      : <section className="account-panel">
        <Eyebrow>AUTHENTICATED ACCOUNT</Eyebrow>
        <h2>YOU'RE IN.</h2>
        <p>Signed in as <strong>{session.user.email}</strong>.</p>
        <div className="verification-card">
          <ShieldCheck size={28}/>
          <div><b>IDENTITY VERIFICATION</b><p>{verificationStatus ? `Current case status: ${verificationStatus.replace('_', ' ')}.` : 'No identity verification case has been started.'}</p>
            <small>Credflare identity verification is separate from account login. A completed case records an approval; it does not automatically grant membership or access to restricted functions.</small>
          </div>
        </div>
        <div className="account-actions">
          {!verificationId || verificationStatus === 'rejected' || verificationStatus === 'expired'
            ? <button className="account-submit" disabled={busy} onClick={startVerification}>START VERIFICATION <ArrowUpRight size={16}/></button>
            : <button className="account-submit" disabled={busy} onClick={refreshVerification}>REFRESH STATUS <ArrowUpRight size={16}/></button>}
          {verificationUrl && <a className="verification-link" href={verificationUrl} target="_blank" rel="noreferrer">CONTINUE WITH CREDflare <ArrowUpRight size={15}/></a>}
          <button className="account-switch" onClick={signOut}><LogOut size={15}/> SIGN OUT</button>
        </div>
        {message && <p className="account-message" role="status">{message}</p>}
      </section>}
  </PageShell>
}


function ConfirmationSection({title,children}:{title:string;children:ReactNode}) { return <section className="legal-section"><h2>{title}</h2>{children}</section> }

function VolunteerConfirmation() {
  return <PageShell number="06" title={<>VOLUNTEER<br /><em>CONFIRMATION.</em></>} kicker="INSTITUTIONAL VERIFICATION">
    <main className="legal-content confirmation-page">
      <div className="legal-intro"><Eyebrow>FOR PUBLIC AGENCIES / COMMUNITY PARTNERS / EMPLOYERS</Eyebrow><p className="lead">A clear explanation of CommonWealth Collective, our volunteer records, and how to authenticate a monthly service certification.</p></div>
      <ConfirmationSection title="ABOUT COMMONWEALTH COLLECTIVE">
        <p>CommonWealth Collective is a community-oriented organization that cultivates shared knowledge, skills, relationships, culture, and capacity. Our activities include mutual aid, community service, storytelling, public education, civic participation, skills exchange, workshops, and service with partner organizations.</p>
        <p>Our guiding principle is simple: <strong>Be excellent to each other.</strong> We aim to make meaningful participation accessible and to recognize the many ways people contribute to their communities.</p>
      </ConfirmationSection>
      <ConfirmationSection title="HOW VOLUNTEERING AND TIME LOGGING WORK">
        <p>Volunteers create an account and record each activity, including its description, category, date, start and end times, duration, and relevant organization or location. The volunteer personally affirms that the described work was performed by them and that the dates, periods, and hours claimed are accurate. This is the participant's own attestation and is distinct from the organization's review.</p>
        <p>Where applicable, records may be corroborated through partner-organization acknowledgments, activity documentation, administrative review, or other available supporting information. Our review process is designed to identify inconsistencies, prevent duplicate or unsupported entries, preserve an audit trail, and distinguish participant-reported time from time the organization has verified. A submitted entry is not automatically an approved or certified hour.</p>
        <p>Monthly certifications are generated from the volunteer time-logging platform and reflect the hours that have passed the organization's review for the stated reporting period. They distinguish the participant's declaration from the organization's separate certification.</p>
      </ConfirmationSection>
      <ConfirmationSection title="ORGANIZATIONAL CERTIFICATION">
        <p>For each certification issued, CommonWealth Collective affirms, based on the records maintained in its volunteer time-logging platform and the review performed under its verification procedures, that the identified volunteer performed <strong>the stated number of verified volunteer hours during the stated month</strong> in the activities described in the underlying records.</p>
        <p>This organizational statement is a formal attestation by CommonWealth Collective concerning the volunteer hours recorded and verified by the organization. It is not merely a reproduction of the volunteer's unreviewed self-report. The organization retains the underlying activity records and review history supporting the certification, subject to its privacy and records-retention policies.</p>
        <p>We undertake diligent, good-faith verification proportionate to the activity and evidence reasonably available. We do not represent that every activity is directly observed by staff, and we do not certify hours that remain unreviewed, materially disputed, or unsupported under the applicable verification procedure. A certification does not guarantee that a government agency or other recipient will find the hours eligible for a particular program or legal requirement.</p>
      </ConfirmationSection>
      <ConfirmationSection title="AUTHENTICITY AND SIGNATURE">
        <p>Official monthly certifications are generated by the CommonWealth Collective volunteer time-logging platform and are issued in the name of the organization by its Founder and Executive Director, <strong>CK Cameron</strong>. A certification that bears the Executive Director's authorized signature and the platform's corresponding record identifiers is intended to be relied upon as an authentic organizational record unless there is a specific reason to question its authenticity. This statement describes our issuance and verification process; it does not create a statutory presumption of authenticity or prevent a recipient from independently verifying a document.</p>
        <div className="signature-verification"><div className="signature-placeholder"><span>AUTHORIZED SIGNATURE</span><b>CK Cameron</b><small>Founder and Executive Director</small><em>The signature image is being configured for production issuance.</em></div><p>The production certificate will display the authorized signature image and a unique certification reference. Until the actual signature asset is installed and validated in the private certificate-signing workflow, production certificates must not be issued as signed.</p></div>
      </ConfirmationSection>
      <ConfirmationSection title="PUBLIC OFFICIALS AND RECIPIENT VERIFICATION">
        <p>Public officials, agency personnel, program administrators, partner organizations, and other recipients are encouraged to contact the organization's Executive Director directly with questions about a certification, the underlying volunteer record, or the verification process:</p>
        <p className="executive-contact"><strong>CK Cameron</strong><br/>Founder and Executive Director<br/><a href="mailto:ck@commonwealthcollective.la">ck@commonwealthcollective.la</a></p>
        <p>For general site inquiries, contact <a href="mailto:admin@commonwealthcollective.la">admin@commonwealthcollective.la</a>. To report abuse, suspected falsification, misuse of a certificate, or security concerns, contact <a href="mailto:abuse@commonwealth.la">abuse@commonwealth.la</a>.</p>
      </ConfirmationSection>
      <div className="legal-contact"><b>VERIFY A CERTIFICATION</b><a href="mailto:ck@commonwealthcollective.la">ck@commonwealthcollective.la</a></div>
    </main>
  </PageShell>
}

function PageShell({ children, number, title, kicker }: { children: ReactNode; number: string; title: ReactNode; kicker: string }) {
  return <><section className="page-hero"><div className="page-hero-top"><Eyebrow>{kicker}</Eyebrow><span>{number} / 05</span></div><h1>{title}</h1><div className="page-hero-bottom">COMMONWEALTH COLLECTIVE <span>✳</span> SHARED POWER. COMMON FUTURE.</div></section><main>{children}</main></>
}

export default function App() {
  const [page, setPage] = useState<Page>('home')
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  useEffect(() => {
    if (!supabase) { setAuthReady(true); return }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setAuthReady(true)
    })
    return () => subscription.unsubscribe()
  }, [])
  const go = (p: Page) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  return <><Header page={page} go={go} />{page === 'home' ? <Home go={go}/> : page === 'about' ? <About/> : page === 'people' ? <People/> : page === 'terms' ? <TermsPrivacy/> : page === 'confirmation' ? <VolunteerConfirmation/> : page === 'volunteer' ? <Volunteer/> : page === 'membership' ? <Membership/> : page === 'calendar' ? <Calendar/> : page === 'profile' ? <VolunteerProfile session={session}/> : page === 'forum' ? <CommunityForum session={session}/> : <Account session={session} authReady={authReady}/>}<Footer go={go}/></>
}