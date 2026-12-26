import document from '../docs/proposed-founding-bylaws.md?raw'
import './TermsPrivacy.css'

// The repository draft is the same document published on the site. Render
// only static plain text; no embedded HTML or arbitrary markdown execution.
const sections = document.trim().split(/\n(?=## )/)
const paragraphs = (value: string) => value.trim().split(/\n\n+/)
export function Bylaws() {
  return <main className="legal-content">
    <div className="legal-updated">PROPOSED FOUNDING BYLAWS · NOT ADOPTED · NO EFFECTIVE DATE</div>
    {paragraphs(sections[0]).slice(2).map((text,i)=><p key={i}>{text}</p>)}
    {sections.slice(1).map(section=>{
      const [heading,...body]=section.split('\n')
      return <section className="legal-section" key={heading}>
        <h2>{heading.replace(/^## /,'')}</h2>
        <div>{paragraphs(body.join('\n')).map((text,i)=><p key={i}>{text.includes('admin@commonwealthcollective.website')?<>
          {text.split('admin@commonwealthcollective.website')[0]}<a href="mailto:admin@commonwealthcollective.website">admin@commonwealthcollective.website</a>{text.split('admin@commonwealthcollective.website')[1]}
        </>:text}</p>)}</div>
      </section>
    })}
    <p><a href="/membership">Membership</a> · <a href="/about">About the Collective</a> · <a href="/terms-and-privacy">Terms and privacy</a> · <a href="/policies-and-forms">Safety policies and forms</a></p>
  </main>
}
