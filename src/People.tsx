import { ArrowUpRight } from 'lucide-react'
import { CompactDisclosure } from './CompactDisclosure'
import { foundingBoardCandidates } from './lib/founding-board'
import founderPortrait from './assets/ck-cameron-headshot.jpg'
import './FounderPortrait.css'

const founderLinks = [
  { label: 'GITHUB', href: 'https://github.com/ckcameron' },
  { label: 'SUBSTACK', href: 'https://ckcameron.substack.com' },
  { label: 'ORCID', href: 'https://orcid.org/0009-0001-5373-5129' },
  { label: 'REDDIT', href: 'https://www.reddit.com/user/Ckcameron/' },
]

/** The approved GitHub portrait is bundled locally: visitors do not contact
 * GitHub to render it. Keep the original asset unchanged and opt-in. */
export function FounderPortrait() {
  return <img className="founder-portrait" src={founderPortrait}
    width={460} height={460} alt="CK Cameron's GitHub profile photograph"
    loading="lazy" decoding="async" />
}

export function People() {
  return <section className="people-page">
    <header className="people-intro">
      <span className="eyebrow"><span /> THE PEOPLE BEHIND THE COLLECTIVE</span>
      <h1>PEOPLE.<br /><em>POWER.</em></h1>
      <p>CommonWealth Collective is built by the people who contribute to it. This page recognizes the people helping shape the organization and its work.</p>
    </header>

    <CompactDisclosure title="Featured members"><section className="people-featured">
      <div className="people-section-heading"><span>01 / COMMUNITY</span><h2>FEATURED MEMBERS</h2></div>
      <p className="people-pending">Member features will be published as members opt in and approve their biographies and photographs. No member profile is published without their consent.</p>
    </section></CompactDisclosure>

    <CompactDisclosure title="Board of directors"><section className="people-board">
      <div className="people-section-heading"><span>02 / GOVERNANCE</span><h2>BOARD OF DIRECTORS</h2></div>
      <p className="people-pending">The proposed founding board is taking shape. Invitations are distinguished from confirmed appointments; biographies and photographs are published only with the person's permission.</p>
      {foundingBoardCandidates.map(candidate=><article key={candidate.name} className="board-roster-card" aria-label={candidate.name}>
        <div className="board-roster-avatar" aria-hidden="true">✳</div>
        <div><span className="board-roster-kicker">FOUNDING BOARD · INVITATION PENDING</span><h3>{candidate.name}</h3><p className="board-roster-role">{candidate.role}</p><p>{candidate.status}. Biography and headshot will be added when supplied and approved for publication.</p></div>
      </article>)}
    </section></CompactDisclosure>

    <CompactDisclosure title="Founding team"><section className="people-leadership">
      <div className="people-section-heading"><span>03 / FOUNDING LEADERSHIP</span><h2>FOUNDING TEAM</h2></div>
      <article className="founder-card">
        <FounderPortrait />
        <div className="founder-details">
          <span className="founder-kicker">FOUNDER</span>
          <h3>CK CAMERON</h3>
          <p className="founder-role">Founder · Executive Director · Manager</p>
          <p>CK Cameron is the founder of CommonWealth Collective and currently serves as its Executive Director and manager, coordinating its formation, organizational development, and day-to-day work. These roles are interim pending the organization's formal governance and appointments.</p>
          <p>CK is an operations engineer and enterprise systems and cloud architect whose professional work spans large-scale distributed storage, cloud infrastructure, engineering leadership, and the reliability of critical systems. His career includes work at Scality, Amazon Web Services, Cloudmark, and Graymatter Robotics.</p>
          <p>He earned a Bachelor of Arts in Sociology from Portland State University. His community experience includes Free Geek in Portland, teaching and participating in the Noisebridge hackerspace in San Francisco, and court-appointed conflict mediation through Resolutions Northwest. Those experiences helped shape his commitment to learning, mutual aid, and making knowledge and practical skills accessible to everyone.</p>
          <p>CommonWealth Collective brings these interests together: a community where people can contribute their stories, time, creativity, and skills without having to prove their worth to participate. CK’s organizing philosophy is rooted in shared responsibility, dignity, and the Noisebridge-inspired principle, “Be excellent to each other.”</p>
          <div className="founder-links">
            {founderLinks.map(link => <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label} <ArrowUpRight size={14}/></a>)}
          </div>
        </div>
      </article>
      <p className="founding-board-crosslink">Co-founder Hannah Bussmann is listed in the proposed founding board section above.</p>
    </section></CompactDisclosure>
  </section>
}
