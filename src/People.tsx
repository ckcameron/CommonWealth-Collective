import { ArrowUpRight } from 'lucide-react'

const founderLinks = [
  { label: 'GITHUB', href: 'https://github.com/ckcameron' },
  { label: 'SUBSTACK', href: 'https://ckcameron.substack.com' },
  { label: 'ORCID', href: 'https://orcid.org/0009-0001-5373-5129' },
  { label: 'REDDIT', href: 'https://www.reddit.com/user/Ckcameron/' },
]

export function People() {
  return <section className="people-page">
    <header className="people-intro">
      <span className="eyebrow"><span /> THE PEOPLE BEHIND THE COLLECTIVE</span>
      <h1>PEOPLE.<br /><em>POWER.</em></h1>
      <p>CommonWealth Collective is built by the people who contribute to it. This page recognizes the people helping shape the organization and its work.</p>
    </header>

    <section className="people-featured">
      <div className="people-section-heading"><span>01 / COMMUNITY</span><h2>FEATURED MEMBERS</h2></div>
      <p className="people-pending">Member features will be published as members opt in and approve their biographies and photographs. No member profile is published without their consent.</p>
    </section>

    <section className="people-board">
      <div className="people-section-heading"><span>02 / GOVERNANCE</span><h2>BOARD OF DIRECTORS</h2></div>
      <p className="people-pending">The board roster and director biographies will be listed here after the initial directors have formally accepted their appointments and approved publication of their profiles.</p>
    </section>

    <section className="people-leadership">
      <div className="people-section-heading"><span>03 / FOUNDING LEADERSHIP</span><h2>FOUNDING TEAM</h2></div>
      <article className="founder-card">
        <img src="https://avatars.githubusercontent.com/u/25638002?v=4" alt="CK Cameron's GitHub profile photograph" loading="lazy" referrerPolicy="no-referrer" />
        <div className="founder-details">
          <span className="founder-kicker">FOUNDER</span>
          <h3>CK CAMERON</h3>
          <p className="founder-role">Founder · Executive Director · Manager</p>
          <p>CK Cameron is the founder of CommonWealth Collective and currently serves as its Executive Director and manager, coordinating its formation, organizational development, and day-to-day work. These roles are identified as interim founding leadership pending the organization's formal governance and appointments.</p>
          <div className="founder-links">
            {founderLinks.map(link => <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label} <ArrowUpRight size={14}/></a>)}
          </div>
        </div>
      </article>
    </section>
  </section>
}
