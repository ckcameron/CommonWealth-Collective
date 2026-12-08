import { useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Clock3, HeartHandshake, Menu, Plus, X } from 'lucide-react'

type Page = 'home' | 'about' | 'volunteer' | 'membership' | 'calendar'

const nav: { id: Page; label: string }[] = [
  { id: 'about', label: 'ABOUT' },
  { id: 'volunteer', label: 'GET INVOLVED' },
  { id: 'membership', label: 'MEMBERSHIP' },
  { id: 'calendar', label: 'CALENDAR' },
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
      <button className="nav-join" onClick={() => { go('membership'); setOpen(false) }}>FIND YOUR PEOPLE <ArrowUpRight size={15} /></button>
    </nav>
  </header>
}

function Footer({ go }: { go: (p: Page) => void }) {
  return <footer className="footer">
    <div className="footer-top"><div><div className="footer-brand">COMMONWEALTH<br /><span>COLLECTIVE.</span></div><p>Shared power. Common future.</p></div>
      <div className="footer-links"><button onClick={() => go('about')}>About</button><button onClick={() => go('volunteer')}>Get involved</button><button onClick={() => go('membership')}>Membership</button><button onClick={() => go('calendar')}>Calendar</button></div>
      <div className="footer-note">A community is something<br />we make together.</div></div>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} COMMONWEALTH COLLECTIVE</span><span>BE EXCELLENT TO EACH OTHER.</span><span>INDEPENDENTLY ORGANIZED · LOS ANGELES</span></div>
  </footer>
}

function Eyebrow({ children }: { children: React.ReactNode }) { return <div className="eyebrow"><span />{children}</div> }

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
    <section className="ticker" aria-label="Our principles"><div>KNOWLEDGE IS COMMON WEALTH <b>✳</b> SKILLS ARE COMMON WEALTH <b>✳</b> CULTURE IS COMMON WEALTH <b>✳</b> CARE IS COMMON WEALTH <b>✳</b> </div></section>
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
    <div className="calendar-empty"><div className="calendar-icon"><CalendarDays size={48}/></div><Eyebrow>THE NEXT CHAPTER IS BEING SCHEDULED</Eyebrow><h2>GOOD THINGS<br />ARE IN THE WORKS.</h2><p>Confirmed public events will appear here. Check back for workshops, skill shares, mutual-aid projects, and community gatherings.</p><button className="text-link" onClick={() => window.location.href = 'mailto:hello@commonwealthcollective.org?subject=CommonWealth%20Collective%20events'}>ASK ABOUT UPCOMING EVENTS <ArrowUpRight size={17}/></button></div>
  </PageShell>
}

function PageShell({ children, number, title, kicker }: { children: React.ReactNode; number: string; title: React.ReactNode; kicker: string }) {
  return <><section className="page-hero"><div className="page-hero-top"><Eyebrow>{kicker}</Eyebrow><span>{number} / 05</span></div><h1>{title}</h1><div className="page-hero-bottom">COMMONWEALTH COLLECTIVE <span>✳</span> SHARED POWER. COMMON FUTURE.</div></section><main>{children}</main></>
}

export default function App() {
  const [page, setPage] = useState<Page>('home')
  const go = (p: Page) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  return <><Header page={page} go={go} />{page === 'home' ? <Home go={go}/> : page === 'about' ? <About/> : page === 'volunteer' ? <Volunteer/> : page === 'membership' ? <Membership/> : <Calendar/>}<Footer go={go}/></>
}