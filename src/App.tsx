import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, type MouseEvent } from 'react'
import type { Login } from './lib/auth'
import type { Session } from './lib/api'
import { ArrowDownRight, ArrowUpRight, CalendarDays, Clock3, Menu, Plus, X } from 'lucide-react'
import { Account, AgreementCheckbox, signupAvailable } from './Account'
import { api } from './lib/api'
import { VolunteerProfile } from './VolunteerWorkspace'
import { CommunityForum } from './CommunityForum'
import { AnnouncementFeed, EventArchive, OrganizationDirectory, UpcomingEvents, MemberMeetings } from './PublicUpdates'
import { TermsPrivacy } from './TermsPrivacy'
import { CompactDisclosure } from './CompactDisclosure'
import { People, FounderPortrait } from './People'
import collectiveMark from './assets/commonwealth-mark.svg'
import { FundraisingRoadmap } from './Fundraising'
import { FinancialAccountability } from './FinancialAccountability'
import { MeetingArchive } from './MeetingArchive'
import { Bylaws } from './Bylaws'
import { RiskFormLinks } from './RiskFormLinks'
import { foundingBoardCandidates } from './lib/founding-board'
import { proposedMembershipHours, currentAgreementVersion } from './lib/governance'

import { pageForPath, pagePaths, pageTitles, type Page } from './lib/routes'

const RiskPolicies = lazy(()=>import('./RiskPolicies').then(module=>({default:module.RiskPolicies})))

type NavigationItem={id:Page;label:string;anchor?:string}
const navigationGroups:{label:string;items:NavigationItem[]}[]=[
  {label:'ABOUT',items:[
    {id:'about',label:'Organization & mission'},{id:'people',label:'Members & board'},{id:'finance',label:'Financial records'},
    {id:'meetingArchive',label:'Meetings, notes & announcements'},{id:'bylaws',label:'Proposed founding bylaws'},
    {id:'riskPolicies',label:'Forms & documentation'},{id:'terms',label:'Terms & privacy'},{id:'confirmation',label:'Volunteer confirmation'}]},
  {label:'GET INVOLVED',items:[{id:'volunteer',label:'Volunteer opportunities'},{id:'signup',label:'Sign up'},{id:'forum',label:'Skills exchange'},{id:'membership',label:'Membership'}]},
  {label:'EVENTS',items:[{id:'calendar',label:'Calendar'},{id:'calendar',anchor:'past-events',label:'Past events, media & stories'},{id:'calendar',anchor:'meeting-conference',label:'Meeting conferences'}]},
  {label:'ACCOUNT',items:[{id:'account',label:'Account information / sign in'},{id:'profile',label:'My profile'}]},
]
function follow(event: MouseEvent<HTMLAnchorElement>, page: Page, go: (p: Page) => void) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  go(page)
}

function followLegal(event: MouseEvent<HTMLAnchorElement>, section: 'terms'|'privacy'|'agreement', go: (p: Page) => void) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  if (window.location.pathname === pagePaths.terms) return
  event.preventDefault()
  go('terms')
  window.history.replaceState(null, '', pagePaths.terms+'#'+section)
}

function Header({ page, go }: { page: Page | null; go: (p: Page, anchor?:string) => void }) {
  const [open, setOpen] = useState(false)
  const [group,setGroup]=useState<string|null>(null)
  const headerRef=useRef<HTMLElement>(null)
  const mobileRef=useRef<HTMLButtonElement>(null)
  const close=()=>{setOpen(false);setGroup(null)}
  useEffect(()=>{
    const outside=(event:PointerEvent)=>{if(!headerRef.current?.contains(event.target as Node))close()}
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[])
  return <header className="site-header" ref={headerRef} onKeyDown={event=>{
    if(event.key!=='Escape')return
    if(group){event.preventDefault();headerRef.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"].nav-group-toggle')?.focus();setGroup(null)}
    else if(open){event.preventDefault();close();mobileRef.current?.focus()}
  }}>
    <a href={pagePaths.home} className="wordmark" onClick={event => follow(event, 'home',p=>{go(p);close()})} aria-label="CommonWealth Collective home">
      <img className="wordmark-icon" src={collectiveMark} alt="" width="42" height="42"/>
      <span className="wordmark-name">COMMONWEALTH<br />COLLECTIVE</span>
    </a>
    <div className="mobile-account-action">{signupAvailable ?
      <a href={pagePaths.signup} onClick={event=>follow(event,'signup',p=>{go(p);close()})}>SIGN UP</a>:
      <a href={pagePaths.account} onClick={event=>follow(event,'account',p=>{go(p);close()})}>SIGN IN</a>}</div>
    <button ref={mobileRef} className="mobile-menu" onClick={()=>{setOpen(!open);setGroup(null)}} aria-label="Toggle navigation" aria-expanded={open} aria-controls="main-navigation">{open?<X/>:<Menu/>}</button>
    <nav id="main-navigation" className={open?'nav grouped-nav nav-open':'nav grouped-nav'} aria-label="Main navigation">
      {navigationGroups.map((entry,index)=><div className="nav-group" key={entry.label}>
        <button className={'nav-group-toggle nav-link'+(entry.items.some(item=>item.id===page)?' active':'')} type="button"
          aria-expanded={group===entry.label} aria-controls={'nav-group-'+index} onClick={()=>setGroup(group===entry.label?null:entry.label)}>
          {entry.label}<span aria-hidden="true">▾</span>
        </button>
        <ul id={'nav-group-'+index} className="nav-submenu" hidden={group!==entry.label}>
          {entry.items.filter(item=>item.id!=='signup'||signupAvailable).map(item=><li key={item.id+(item.anchor??'')}>
            <a href={pagePaths[item.id]+(item.anchor?'#'+item.anchor:'')} aria-current={page===item.id&&!item.anchor?'page':undefined}
              onClick={event=>follow(event,item.id,p=>{go(p,item.anchor);close()})}>{item.label}</a>
          </li>)}
          {entry.label==='ABOUT'&&<li><a href="https://github.com/CommonWealth-Collective/CommonWealth-Collective" target="_blank" rel="noopener noreferrer" onClick={close}>Git repository ↗</a></li>}
        </ul>
      </div>)}
    </nav>
  </header>
}

function Footer({ go }: { go: (p: Page) => void }) {
  return <footer className="footer">
    <div className="footer-top"><div><div className="footer-brand">COMMONWEALTH<br /><span>COLLECTIVE.</span></div><p>Shared power. Common future.</p></div>
      <div className="footer-directory"><CompactDisclosure title="Explore the site"><div className="footer-links"><a href={pagePaths.about} onClick={event => follow(event, 'about', go)}>About</a><a href={pagePaths.volunteer} onClick={event => follow(event, 'volunteer', go)}>Get involved</a><a href={pagePaths.membership} onClick={event => follow(event, 'membership', go)}>Membership</a><a href={pagePaths.bylaws} onClick={event => follow(event, 'bylaws', go)}>Proposed founding bylaws</a><a href={pagePaths.riskPolicies} onClick={event => follow(event, 'riskPolicies', go)}>Safety policies and forms</a><a href={pagePaths.finance} onClick={event => follow(event, 'finance', go)}>Financial accountability</a><a href={pagePaths.meetingArchive} onClick={event => follow(event, 'meetingArchive', go)}>Meeting archive</a><a href={pagePaths.calendar} onClick={event => follow(event, 'calendar', go)}>Calendar</a><a href={pagePaths.forum} onClick={event => follow(event, 'forum', go)}>Skills exchange</a><a href={pagePaths.fundraising} onClick={event => follow(event, 'fundraising', go)}>Fundraising / Donate</a></div></CompactDisclosure><div className="footer-links"><a href="/terms-and-privacy#terms" onClick={event => followLegal(event, 'terms', go)}>Terms of Use</a><a href="/terms-and-privacy#privacy" onClick={event => followLegal(event, 'privacy', go)}>Privacy Policy</a><a href="/terms-and-privacy#agreement" onClick={event => followLegal(event, 'agreement', go)}>Site Login / User Agreement</a><a href={pagePaths.confirmation} onClick={event => follow(event, 'confirmation', go)}>Volunteer confirmation</a><a href="mailto:admin@commonwealthcollective.website">Contact</a><a href="tel:+12138751186">+1 (213) 875-1186</a><a href="mailto:abuse@commonwealth.la">Report abuse</a></div></div>
      <div className="footer-note">A community is something<br />we make together.</div></div>
    <CompactDisclosure title="Individual safety forms"><RiskFormLinks placement="footer" go={go}/></CompactDisclosure>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} COMMONWEALTH COLLECTIVE</span><span>BE EXCELLENT TO EACH OTHER.</span><span>INDEPENDENTLY ORGANIZED · LOS ANGELES</span></div>
  </footer>
}

function Eyebrow({ children }: { children: ReactNode }) { return <div className="eyebrow"><span />{children}</div> }

function Home({ go, session }: { go: (p: Page) => void; session: Session | null }) {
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
    <section className="home-fundraising" aria-labelledby="home-fundraising-heading"><div><h2 id="home-fundraising-heading">HELP FUND THE $5,000 LAUNCH.</h2><p>Proposed startup budget: formation, first-year services, insurance and outreach. Not funds received.</p></div><a className="text-link" href={pagePaths.fundraising} onClick={event=>follow(event,'fundraising',go)}>VIEW FUNDRAISING &amp; PLEDGE OPTIONS <ArrowUpRight size={17}/></a></section>
    <CompactDisclosure title="Announcements"><AnnouncementFeed /></CompactDisclosure>
    <CompactDisclosure title="Upcoming events"><UpcomingEvents /></CompactDisclosure>
    <CompactDisclosure title="Weekly member meetings"><MemberMeetings key={session?.sub ?? 'anonymous'} session={session} onSignIn={()=>go('account')}/></CompactDisclosure>
    <section className="ticker" aria-label="Our principles"><div>KNOWLEDGE IS COMMON WEALTH <b>✳</b> SKILLS ARE COMMON WEALTH <b>✳</b> CULTURE IS COMMON WEALTH <b>✳</b> CARE IS COMMON WEALTH <b>✳</b> </div></section>
    <CompactDisclosure title="The big idea"><section className="intro section-pad">
      <div className="section-label">01 — THE BIG IDEA</div>
      <div className="intro-copy"><Eyebrow>NOT A CHARITY. A COLLECTIVE.</Eyebrow><h2>WE ALL HAVE<br />SOMETHING TO<br /><span>BRING TO THE TABLE.</span></h2><p className="lead">CommonWealth Collective cultivates the shared wealth of our communities: knowledge, experience, relationships, skills, culture, and collective capacity.</p><p>Through storytelling, public education, civic participation, mutual aid, and organized community service, we create ways for people to contribute their abilities and experiences toward a more equitable and resilient society.</p><button className="text-link" onClick={() => go('about')}>GET TO KNOW US <ArrowUpRight size={17} /></button></div>
    </section></CompactDisclosure>
    <CompactDisclosure title="Community in pictures"><section className="photo-band">
      <div className="photo-panel photo-one"><div className="photo-caption">01 / STORIES ARE A FORM OF WEALTH</div></div>
      <div className="photo-panel photo-two"><div className="photo-caption">02 / SHOW UP FOR EACH OTHER</div></div>
      <div className="photo-stamp">PEOPLE<br />POWER<br /><span>✳</span></div>
    </section></CompactDisclosure>
    <CompactDisclosure title="What we do"><section className="pillars section-pad">
      <div className="section-label">02 — WHAT WE DO</div><div className="pillar-heading"><h2>MAKE IT<br /><em>MATTER.</em></h2><p>Contribution takes many forms. We make room for the things people already know how to do — and the things they want to learn.</p></div>
      <div className="pillar-grid">
        {[
          ['01','MUTUAL AID','Neighbors helping neighbors. Practical support, shared resources, and solidarity without judgment.'],
          ['02','KNOWLEDGE EXCHANGE','Workshops, teaching, conversations, storytelling, and skills shared freely.'],
          ['03','COMMUNITY ACTION','Volunteering with local organizations, civic participation, and projects shaped by community needs.'],
          ['04','CULTURE & CONNECTION','Art, music, performances, gatherings, and the relationships that make a community real.'],
        ].map(([n,t,d]) => <article className="pillar" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p><Plus size={18} /></article>)}
      </div>
    </section></CompactDisclosure>
    <CompactDisclosure title="Our cultural north star"><section className="manifesto"><div className="manifesto-mark">✳</div><Eyebrow>A SIMPLE STANDARD. A DAILY PRACTICE.</Eyebrow><h2>BE EXCELLENT<br />TO EACH OTHER<span>.</span></h2><button className="light-link" onClick={() => go('about')}>READ OUR STORY <ArrowUpRight size={16} /></button></section></CompactDisclosure>
    <CompactDisclosure title="Get involved and support the Collective"><section className="next-up section-pad"><div className="section-label">03 — GET IN THE MIX</div><div className="next-grid"><div><Eyebrow>THERE'S ROOM FOR YOU HERE</Eyebrow><h2>DO A LITTLE.<br /><em>CHANGE A LOT.</em></h2></div><div className="next-actions"><button onClick={() => go('volunteer')}><span>01</span><b>Share your time & skills</b><ArrowUpRight /></button><button onClick={() => go('membership')}><span>02</span><b>Become a member</b><ArrowUpRight /></button><button onClick={() => go('calendar')}><span>03</span><b>Find the next gathering</b><ArrowUpRight /></button><button onClick={() => go('fundraising')}><span>04</span><b>Help fund the launch</b><ArrowUpRight /></button></div></div></section></CompactDisclosure>
  </>
}

function About({go}:{go:(p:Page)=>void}) {
  return <PageShell number="01" title={<>WHO WE ARE<span>.</span></>} kicker="ABOUT THE COLLECTIVE">
    <CompactDisclosure title="Our mission"><div className="prose-grid"><div><h2>WE BELIEVE THE MOST VALUABLE THINGS WE HAVE ARE THE THINGS WE SHARE.</h2></div><div><p>CommonWealth Collective is an independently organized, member-governed community built around a simple idea: our communities are richer when people can share their knowledge, time, skills, stories, creativity, and care.</p><p>We bring people together to learn from one another, support neighbors, contribute to community projects, and make culture together. We are building the relationships and shared capacity that make collective action possible.</p><p>Our ambition is both practical and expansive: begin with people and projects, grow a durable network, and work toward welcoming physical community spaces where learning, art, mutual aid, and public life can happen side by side.</p></div></div></CompactDisclosure>
    <div className="values-strip"><div><span>01</span><b>MEMBER-GOVERNED</b><p>Those who make the collective shape its direction.</p></div><div><span>02</span><b>NON-HIERARCHICAL</b><p>Shared responsibility, transparent decisions, distributed initiative.</p></div><div><span>03</span><b>OPEN-HANDED</b><p>Knowledge and community capacity grow when shared.</p></div></div>
    <CompactDisclosure title="Our position on public benefits"><section className="work-requirements-position">
      <Eyebrow>OUR POSITION ON PUBLIC BENEFITS</Eyebrow>
      <h2>POVERTY IS NOT A MORAL FAILURE.<br /><em>BENEFITS ARE NOT A PRIVILEGE TO BE EARNED.</em></h2>
      <p>CommonWealth Collective states its unequivocal opposition to work requirements attached to Medicaid and the Supplemental Nutrition Assistance Program (SNAP). We regard these requirements as an indignity imposed on people already navigating poverty, illness, disability, unstable work, caregiving, and the administrative burdens of daily survival. We express our distaste for these policies and our disgust at the needless complications they introduce into the lives of people seeking basic support.</p>
      <p>In our view, it is not the proper role of government to make the lives of people with the fewest resources harder or more complicated as a condition of receiving healthcare or food assistance. Work requirements do not treat the causes of poverty, make healthcare more accessible, or meaningfully reduce the public costs of these programs. Instead, they add paperwork, verification demands, and the risk of losing essential support.</p>
      <p>We consider these requirements a slight and an insult to the struggle of people who are already struggling. Access to healthcare and food should not be turned into an administrative test of deservingness. Our commitment is to dignity, practical solidarity, and policies that reduce hardship rather than compound it.</p>
    </section></CompactDisclosure>
    <CompactDisclosure title="Be excellent to each other"><section className="excellent"><Eyebrow>OUR CULTURAL NORTH STAR</Eyebrow><h2>BE EXCELLENT<br />TO EACH OTHER<span>.</span></h2><p>This principle was inspired in part by the founder's time at Noisebridge, the community-run hackerspace in San Francisco. It is a reminder that how we treat one another is not separate from what we build — it is the foundation of it. This principle guides everything we do.</p><p>Patriarchy, racism, sexism, ableism, homophobia, transphobia and other oppressive dynamics have no place here and will not be tolerated.</p><p>CommonWealth Collective is independently organized and is not affiliated with Noisebridge.</p></section></CompactDisclosure>
    <CompactDisclosure title="Governance and founding leadership"><section className="governance"><Eyebrow>HOW WE ORGANIZE</Eyebrow><h2>POWER FLOWS<br />THROUGH THE PEOPLE.</h2><div className="governance-grid"><div><b>THE MEMBERS</b><p>Members are the ultimate authority in the shared space, elect the board and shape the Collective’s direction, subject to law and the board’s statutory duties. The proposed initial membership comprises the board, manager/executive director and selected founding members. Member meetings are weekly, never less than monthly.</p></div><div><b>THE BOARD</b><p>Directors are selected by the voting members and share responsibility for official operations, corporate affairs and fiduciary oversight. The board selects and may remove the manager/executive director.</p></div><div><b>THE COLLECTIVE MANAGER</b><p>The manager/executive director coordinates daily operations, maintains and administers the website, implements authorized decisions and reports to the board and membership.</p></div></div><p>Infrastructure access is limited to specifically authorized members and directors, granted at the discretion of existing authorized access holders subject to manager confirmation, least privilege and lawful oversight. No office or membership automatically confers access.</p><p>Proposed amendments may be discussed at any member meeting and adopted by consensus, or consensus minus one when circumstances warrant and lawful voting requirements are met.</p><a className="text-link" href={pagePaths.bylaws}>READ THE PROPOSED FOUNDING BYLAWS <ArrowUpRight size={17}/></a><p className="small-note">Draft for discussion; not yet formally adopted.</p><div className="founder-about"><Eyebrow>FOUNDING LEADERSHIP</Eyebrow><FounderPortrait/><h3>CK CAMERON</h3><p>Founder, Executive Director and interim manager. CK is an enterprise systems and cloud architect, engineer, and community organizer with a background in sociology, technical education, and conflict mediation. His time at Noisebridge and Free Geek informs the Collective’s belief that knowledge and practical skills are a common resource.</p><a className="text-link" href={pagePaths.people}>READ CK’S BIOGRAPHY <ArrowUpRight size={17}/></a></div><section className="board-about" aria-label="Proposed founding board"><Eyebrow>PROPOSED FOUNDING BOARD</Eyebrow>{foundingBoardCandidates.map(candidate=><div key={candidate.name}><h3>{candidate.name}</h3><p>{candidate.role}</p><p className="small-note">{candidate.status}.</p></div>)}<a className="text-link" href={pagePaths.people}>VIEW THE FOUNDING BOARD <ArrowUpRight size={17}/></a></section><p className="small-note">Director biographies and photos will be published once the initial directors have confirmed their appointments and approved publication.</p></section></CompactDisclosure>
    <CompactDisclosure title="Safety policies and forms"><section className="section-pad"><Eyebrow>SAFETY AND INSURANCE</Eyebrow><h2>CARE IN PRACTICE.</h2><p>We are developing written safeguards for mutual aid, volunteer placements, authorized drivers, events, equipment and insurance. Our operational documents and blank templates are public for review and independent reuse; completed records remain private. Formal adoption and coverage confirmation are required before official use.</p><a className="text-link" href={pagePaths.riskPolicies}>VIEW SAFETY POLICIES AND FORMS <ArrowUpRight size={17}/></a><RiskFormLinks placement="about" go={go}/></section></CompactDisclosure>
    <CompactDisclosure title="Financial accountability"><section className="section-pad"><Eyebrow>FINANCIAL ACCOUNTABILITY</Eyebrow><h2>EVERY DOLLAR.<br/><em>IN THE OPEN.</em></h2><p>We commit to publishing the sources and exact amounts of organizational funding received and itemized expenses paid by month, subject to privacy and consent safeguards. Fundraising budgets and goals are separate from actual receipts and spending.</p><a className="text-link" href={pagePaths.finance}>VIEW PUBLIC FINANCIAL ACCOUNTING <ArrowUpRight size={17}/></a></section></CompactDisclosure>
  </PageShell>
}

function Volunteer({go}: {go: (p: Page) => void}) {
  return <PageShell number="02" title={<>PUT YOUR<br /><em>GOOD TO WORK.</em></>} kicker="GET INVOLVED">
    <CompactDisclosure title="Our approach to volunteering"><div className="prose-grid"><div><h2>THERE ARE A THOUSAND WAYS TO SHOW UP.</h2></div><div><p>Give an hour. Teach something you know. Help a neighbor. Tell a story. Lend a hand to an organization doing work you believe in. Contribution is bigger than a job title or a donation.</p><p>We are building a community activity system where participants can record what they did, when and where they did it, how much time they contributed, and whether they are comfortable sharing photos or other supporting media.</p></div></div></CompactDisclosure>
    <CompactDisclosure title="Ways to contribute"><div className="activity-list"><div className="activity-head"><span>WAYS TO CONTRIBUTE</span><span>EVERY SKILL COUNTS</span></div>{[['01','MUTUAL AID','Help a neighbor, share resources, or organize practical support within approved task boundaries.'],['02','TEACH & LEARN','Lead a workshop, tutor, host a discussion, or share a skill.'],['03','STORY & CULTURE','Record community histories, tell stories, make art, or organize a performance.'],['04','VOLUNTEER','Contribute time to a community organization or local project.'],['05','BUILD THE COLLECTIVE','Help organize, maintain, promote, and strengthen CommonWealth Collective.']].map(([n,t,d])=><div className="activity-row" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p><ArrowUpRight /></div>)}</div></CompactDisclosure>
    <CompactDisclosure title="How volunteer activity records work"><section className="recording"><div><Eyebrow>MAKE YOUR WORK VISIBLE</Eyebrow><h2>YOUR TIME<br />COUNTS.</h2><p>Our planned contribution log will let participants record activities, dates, duration, categories, descriptions, and locations. You will be able to choose whether media is private or shared. Monthly summaries will itemize recorded activity and include a participant attestation.</p><p>Work that directly builds the Collective will be separately identified for internal membership purposes and will also appear in the overall contribution total.</p></div><aside><Clock3 size={27}/><b>HONEST RECORDS.<br />CLEAR CATEGORIES.</b><p>Participants attest to the time they personally contributed. Organizational confirmation will be limited to activities the Collective can reasonably verify.</p><span>THE PROPOSED MEMBERSHIP THRESHOLD IS 20 QUALIFYING HOURS, PENDING ADOPTION.</span></aside></section></CompactDisclosure>
    <CompactDisclosure title="Have a project that needs people?"><div className="callout"><h2>HAVE A PROJECT<br />THAT NEEDS PEOPLE?</h2><p>We want to connect volunteers with organizations and neighbors who could use an extra set of hands. Browse active community organizations and contact them directly for current opportunities.</p></div></CompactDisclosure>
    {signupAvailable && <div className="callout"><h2>READY TO VOLUNTEER?</h2><p>To volunteer with the Collective, you must be at least 18 and reside in the greater Los Angeles area or elsewhere in Southern California. Create an account to start logging your contributions.</p><a href={pagePaths.signup} className="text-link" onClick={event => follow(event, 'signup', go)}>SIGN UP AS A VOLUNTEER <ArrowUpRight size={17}/></a></div>}
    <CompactDisclosure title="Local roots and participation requirements"><section className="callout"><h2>LOCAL ROOTS. SHARED IDEAS.</h2><p>Formal volunteering is open to Southern California residents aged 18 and older. If you live elsewhere, you are welcome to learn from our public resources and attend appropriate public events as a guest. Use our model as inspiration to build similar projects in your community.</p><a href="/terms-and-privacy#agreement">Read the participation requirements</a>.</section></CompactDisclosure>
    <CompactDisclosure title="Your safety matters"><section className="callout"><h2>YOUR SAFETY MATTERS.</h2><p>Volunteers take responsibility for their own actions and ordinary risks. We make every reasonable effort to maintain a safe environment and fulfill our legal duties. Decline or stop unsafe work; report concerns or incidents privately to <a href="mailto:admin@commonwealthcollective.website">admin@commonwealthcollective.website</a> or raise them at a member meeting. No provision waives liability for the Collective’s own negligence or non-waivable duties.</p><a href="/terms-and-privacy#terms">Read the participation and safety terms</a>. <a href={pagePaths.riskPolicies}>Review approved and prohibited tasks and the volunteer forms</a>.</section></CompactDisclosure>
    <CompactDisclosure title="Community organization directory"><OrganizationDirectory /></CompactDisclosure>
    <p className="disclaimer">Activity records describe contributions reported by participants and, where applicable, confirmed by the organization. They are not a guarantee that any government agency, benefits program, employer, or third party will accept an activity or hour for a particular purpose.</p>
  </PageShell>
}

function Membership({session,go}:{session:Session|null;go:(p:Page)=>void}) {
  return <PageShell number="03" title={<>BELONG TO<br /><em>SOMETHING.</em></>} kicker="MEMBERSHIP">
    <CompactDisclosure title="Membership eligibility and admission"><div className="prose-grid"><div><h2>MEMBERSHIP IS PARTICIPATION, NOT A PRICE TAG.</h2></div><div><p>CommonWealth Collective is being built by the people who take part in it. Membership is a way to share responsibility for the organization, help set its direction, and take part in its ongoing community.</p><p>The proposed founding membership consists of the board, manager/executive director and selected initial members. All members, including founding members, must be at least 21 and reside in the greater Los Angeles area or elsewhere in Southern California. After initial formation and formal adoption, the additional proposed minimum is <strong>{proposedMembershipHours} membership-qualifying hours</strong> before applying. This is not automatic admission. Applications are considered by the voting membership at a duly convened member meeting.</p></div></div></CompactDisclosure>
    <CompactDisclosure title="The membership process"><div className="membership-steps">{[['01','SHOW UP','Take part in community activities, events, mutual aid, and shared learning.'],['02','CONTRIBUTE','Help strengthen the Collective through organizing, maintenance, outreach, and other internal work.'],['03','APPLY','After the policy is formally adopted, meet the age 21+, local residency and 20-hour qualifying requirements, and submit a membership application.'],['04','DECIDE TOGETHER','Membership applications are considered by voting members at a duly convened member meeting.']].map(([n,t,d])=><div key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}</div></CompactDisclosure>
    <CompactDisclosure title="Dues and affordability"><section className="dues"><div><Eyebrow>NO ONE SHOULD BE PRICED OUT</Eyebrow><h2>PAY WHAT<br /><em>YOU CAN.</em></h2></div><div><p>Any dues structure will be voluntary and designed around a sliding scale, including a $0 option for people who cannot contribute financially. Financial contribution is not a substitute for participation, and inability to pay should not prevent someone from belonging.</p><p>The proposed 20-hour threshold and membership procedures remain subject to formal adoption.</p></div></section></CompactDisclosure>
    <CompactDisclosure title="Member assembly"><section className="meeting-card"><CalendarDays size={30}/><div><Eyebrow>MEMBER ASSEMBLY</Eyebrow><h2>ONE TABLE.<br />MANY VOICES.</h2><p>The proposed bylaws call for member meetings weekly, and never less than monthly. Member proposals and decisions take place at appropriately convened meetings.</p><span>CONFIRMED MEETINGS AND PUBLISHED NOTES APPEAR BELOW.</span></div></section></CompactDisclosure>
    <div className="callout"><h2>GOVERNANCE BY THE MEMBERS.</h2><p>The proposed founding bylaws explain voting, consensus, board and manager responsibilities, and volunteer safety. They are open for discussion, not yet adopted.</p><a className="text-link" href={pagePaths.bylaws} onClick={event=>follow(event,'bylaws',go)}>READ THE PROPOSED FOUNDING BYLAWS <ArrowUpRight size={17}/></a></div>
    <MemberMeetings key={session?.sub ?? 'anonymous'} session={session} onSignIn={()=>go('account')} showNotes/>
  </PageShell>
}

function Calendar({go,session,showPast,showMeeting}:{go:(p:Page)=>void;session:Session|null;showPast:boolean;showMeeting:boolean}) {
  return <PageShell number="04" title={<>MAKE TIME<br /><em>TOGETHER.</em></>} kicker="CALENDAR & GATHERINGS">
    <CompactDisclosure title="About our gatherings"><div className="prose-grid"><div><h2>COMMUNITY DOESN'T HAPPEN BY ACCIDENT.</h2></div><div><p>Gatherings are where ideas become relationships and relationships become action. This calendar will list public events, workshops, volunteer days, performances, and community meetings.</p><p>Events shown here will be published once dates, locations, and hosts are confirmed. No placeholder event listings are presented as scheduled activities.</p></div></div></CompactDisclosure>
    <EventArchive showPast={showPast}/>
    <div id="meeting-conference"><CompactDisclosure title="Meeting conferences" initiallyOpen={showMeeting}><MemberMeetings key={session?.sub??'anonymous'} session={session} onSignIn={()=>go('account')}/></CompactDisclosure></div>
  </PageShell>
}


function ConfirmationSection({title,children}:{title:string;children:ReactNode}) { return <details className="legal-section compact-legal"><summary><h2>{title}</h2></summary><div>{children}</div></details> }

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
        <p>Official monthly certifications are generated by the CommonWealth Collective volunteer time-logging platform and are issued in the name of the organization by its Founder and Executive Director, <strong>CK Cameron</strong>. A certification that bears the Executive Director's authorized signature and the platform's corresponding record identifiers is intended to be relied upon as an authentic organizational record unless there is a specific reason to question its authenticity. We know our volunteers by the names they supply and attest to their identities as they report them, not as independently verified legal identities. This statement describes our issuance and verification process; it does not create a statutory presumption of authenticity or prevent a recipient from independently verifying a document.</p>
        <div className="signature-verification"><div className="signature-placeholder"><span>AUTHORIZED SIGNATURE</span><b>CK Cameron</b><small>Founder and Executive Director</small><em>The signature image is being configured for production issuance.</em></div><p>The production certificate will display the authorized signature image and a unique certification reference. Until the actual signature asset is installed and validated in the private certificate-signing workflow, production certificates must not be issued as signed.</p></div>
      </ConfirmationSection>
      <ConfirmationSection title="PUBLIC OFFICIALS AND RECIPIENT VERIFICATION">
        <p>Public officials, agency personnel, program administrators, partner organizations, and other recipients are encouraged to contact the organization's Executive Director directly with questions about a certification, the underlying volunteer record, or the verification process:</p>
        <p className="executive-contact"><strong>CK Cameron</strong><br/>Founder and Executive Director<br/><a href="tel:+12138751186">+1 (213) 875-1186</a><br/><a href="mailto:ck@commonwealthcollective.website">ck@commonwealthcollective.website</a></p>
        <p>For general site inquiries, contact <a href="mailto:admin@commonwealthcollective.website">admin@commonwealthcollective.website</a>. To report abuse, suspected falsification, misuse of a certificate, or security concerns, contact <a href="mailto:abuse@commonwealth.la">abuse@commonwealth.la</a>.</p>
      </ConfirmationSection>
      <div className="legal-contact"><b>VERIFY A CERTIFICATION</b><a href="mailto:ck@commonwealthcollective.website">ck@commonwealthcollective.website</a></div>
    </main>
  </PageShell>
}

function PageShell({ children, number, title, kicker }: { children: ReactNode; number: string; title: ReactNode; kicker: string }) {
  return <><section className={'page-hero'+(kicker==='MEMBER ACCESS'?' account-hero':'')}><div className="page-hero-top"><Eyebrow>{kicker}</Eyebrow><span>{number} / 05</span></div><h1>{title}</h1><div className="page-hero-bottom">COMMONWEALTH COLLECTIVE <span>✳</span> SHARED POWER. COMMON FUTURE.</div></section><main>{children}</main></>
}

function AgreementGate({login,onAccepted,onSignOut}:{login:Login;onAccepted:()=>void;onSignOut:()=>void}) {
  const [version,setVersion]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{let active=true;api<{version:string;accepted:boolean}>(login.session,'/api/agreements').then(r=>{if(active){if(r.version!==currentAgreementVersion){setVersion('');setError('The policy is being updated. Please refresh and try again.');return}setVersion(r.version);if(r.accepted)onAccepted()}}).catch(()=>{if(active)setError('Could not load agreements. Sign out and try again.')}); return()=>{active=false}},[login])
  return <main className="account-panel"><h2>REVIEW YOUR AGREEMENTS.</h2><p>Welcome. Please confirm the current agreement before using your volunteer account.</p>
    <form className="account-form" onSubmit={async event=>{
      event.preventDefault();if(busy||version!==currentAgreementVersion||new FormData(event.currentTarget).get('agree')!=='yes')return
      setBusy(true);setError('')
      try {await api(login.session,'/api/agreements','POST',{version,accepted:true,eligibilityAttested:true,riskAcknowledged:true});onAccepted()}
      catch(e){setError(e instanceof Error?e.message:'Could not record acceptance.')}
      finally{setBusy(false)}
    }}><AgreementCheckbox disabled={busy}/><button className="account-submit" disabled={!version||busy}>ACCEPT AND CONTINUE</button></form>
    {error&&<p role="alert">{error}</p>}<button className="account-switch" onClick={onSignOut}>SIGN OUT</button></main>
}

export default function App() {
  const [page, setPage] = useState<Page | null>(() => pageForPath(window.location.pathname))
  const [anchor,setAnchor]=useState(()=>window.location.hash.slice(1))
  const [login, setLogin] = useState<Login | null>(null)
  const [acceptedLogin,setAcceptedLogin]=useState<Login|null>(null)
  const session = acceptedLogin===login ? login?.session ?? null : null
  useEffect(()=>{
    if (!login) { setAcceptedLogin(null); return }
    let active=true
    api<{version:string;accepted:boolean}>(login.session,'/api/agreements').then(r=>{
      if(active && r.version===currentAgreementVersion && r.accepted)setAcceptedLogin(login)
    }).catch(()=>{})
    return ()=>{active=false}
  },[login])
  useEffect(() => {
    if (!login) return
    const expire = () => setLogin(current => current === login ? null : current)
    const checkExpiry = () => { if (Date.now() >= login.expiresAt) expire() }
    const timer = window.setTimeout(expire, Math.max(0, login.expiresAt - Date.now()))
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [login])
  useEffect(() => {
    const onHistory = () => {setPage(pageForPath(window.location.pathname));setAnchor(window.location.hash.slice(1))}
    window.addEventListener('popstate', onHistory)
    window.addEventListener('hashchange', onHistory)
    return () => {window.removeEventListener('popstate', onHistory);window.removeEventListener('hashchange',onHistory)}
  }, [])
  useEffect(() => {
    document.title = (page ? pageTitles[page] : 'Page not found') + ' | CommonWealth Collective'
  }, [page])
  useEffect(()=>{
    if(page==='calendar'&&['past-events','meeting-conference'].includes(anchor)){
      const frame=requestAnimationFrame(()=>document.getElementById(anchor)?.scrollIntoView({block:'start'}))
      return()=>cancelAnimationFrame(frame)
    }
  },[page,anchor])
  const go = (p: Page, section='') => {
    const path = pagePaths[p]+(section?'#'+section:'')
    if (window.location.pathname+window.location.hash !== path) window.history.pushState(null, '', path)
    setPage(p);setAnchor(section)
    if(!section)window.scrollTo({ top: 0, behavior: 'auto' })
    else requestAnimationFrame(()=>document.getElementById(section)?.scrollIntoView({block:'start'}))
  }
  // The router does not grant authorization. Only an authenticated session
  // whose current agreement acceptance has been confirmed may reach member
  // components; the API independently checks identity, roles and ownership.
  const needsAgreement=login && acceptedLogin!==login &&
    page!=='terms' && page!=='bylaws' && page!=='riskPolicies'

  function renderPage() {
    if(needsAgreement && login) return <AgreementGate key={login.session.sub} login={login}
      onAccepted={()=>setAcceptedLogin(login)}
      onSignOut={()=>{setLogin(null);login.signOut()}}/>
    switch(page){
      case null:
        return <PageShell number="—" title={<>PAGE NOT FOUND<span>.</span></>} kicker="NOT FOUND">
          <section className="section-pad"><p>This page does not exist.</p>
            <a href={pagePaths.home} onClick={event=>follow(event,'home',go)}>Return home</a>
          </section>
        </PageShell>
      case 'home': return <Home go={go} session={session}/>
      case 'about': return <About go={go}/>
      case 'people': return <People/>
      case 'finance':
        return <PageShell number="09" title={<>FINANCIAL<br/><em>ACCOUNTABILITY.</em></>} kicker="PUBLIC FINANCIAL RECORDS"><section className="financial-fundraising-link"><a href={pagePaths.fundraising} onClick={event=>follow(event,'fundraising',go)}>View the startup fundraising roadmap and pledge options <ArrowUpRight size={17}/></a></section><FinancialAccountability/></PageShell>
      case 'meetingArchive':
        return <PageShell number="07" title={<>MEETING<br/><em>ARCHIVE.</em></>} kicker="PUBLIC MEETING RECORDS"><MeetingArchive/><CompactDisclosure title="Published announcements"><AnnouncementFeed/></CompactDisclosure><CompactDisclosure title="Member meeting notes and conferences"><MemberMeetings key={session?.sub??'anonymous'} session={session} onSignIn={()=>go('account')} showNotes/></CompactDisclosure></PageShell>
      case 'fundraising':
        return <PageShell number="06" title={<>FUND THE<br/><em>FUTURE.</em></>} kicker="FUNDRAISING / STARTUP ROADMAP"><FundraisingRoadmap/></PageShell>
      case 'riskPolicies':
        return <PageShell number="10" title={<>CARE IN<br/><em>PRACTICE.</em></>} kicker="SAFETY, INSURANCE & FORMS">
          <Suspense fallback={<p role="status">Loading policies and forms…</p>}><RiskPolicies/></Suspense>
        </PageShell>
      case 'bylaws':
        return <PageShell number="08" title={<>FOUNDING<br/><em>BYLAWS.</em></>} kicker="PROPOSED GOVERNANCE / NOT ADOPTED"><Bylaws/></PageShell>
      case 'terms': return <TermsPrivacy/>
      case 'confirmation': return <VolunteerConfirmation/>
      case 'volunteer': return <Volunteer go={go}/>
      case 'membership': return <Membership go={go} session={session}/>
      case 'calendar': return <Calendar go={go} session={session} showPast={anchor==='past-events'} showMeeting={anchor==='meeting-conference'}/>
      // The subject key clears component state on sign-out or account change.
      case 'profile': return <VolunteerProfile key={session?.sub} session={session}/>
      case 'forum': return <CommunityForum key={session?.sub} session={session}/>
      case 'signup':
      case 'account':
        return <PageShell number="05" title={<>YOUR <em>ACCOUNT.</em></>} kicker="MEMBER ACCESS">
          <Account key={page} login={login} onChange={setLogin} startSignup={page==='signup'}/>
        </PageShell>
    }
  }
  return <>
    {import.meta.env.VITE_DEPLOYMENT_ENVIRONMENT==='test' &&
      <div role="status" className="test-environment-notice">TEST ENVIRONMENT — Do not enter real volunteer information. Certifications are not valid.</div>}
    <Header page={page} go={go}/>
    {renderPage()}
    <Footer go={go}/>
  </>
}
