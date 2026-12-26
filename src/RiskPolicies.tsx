import { useEffect, useState, type ReactNode } from 'react'
import mark from './assets/commonwealth-mark.svg'
import policy from '../docs/insurance-risk-management-policy.md?raw'
import './RiskPolicies.css'
import {CompactDisclosure} from './CompactDisclosure'

const formFiles = import.meta.glob<string>('../docs/risk-forms/*.md', {query:'?raw',import:'default',eager:true})
type Document = {id:string; title:string; markdown:string; file:string}
const heading = (contents:string, fallback:string) => contents.match(/^#\s+(.+)$/m)?.[1] ?? fallback
const docs:Document[] = [{id:'risk-management',title:heading(policy,'Insurance and risk management'),markdown:policy,file:'insurance-risk-management-policy.md'},
  ...Object.entries(formFiles).filter(([path])=>!path.endsWith('/README.md')).sort(([a],[b])=>a.localeCompare(b)).map(([path,markdown])=>{
    const file=path.split('/').at(-1)!
    return {id:file.replace(/\.md$/,''),title:heading(markdown,file.replace(/[-_]/g,' ').replace(/\.md$/,'')),markdown,file}
  })]

function inline(text:string):ReactNode[] {
  // This renderer never evaluates HTML. Only literal HTTPS and safe same-origin
  // markdown destinations become links. Checkbox notation remains printable.
  return text.split(/(\[[^\]]+\]\((?:https:\/\/[^\s)]+|\/[^\s)]*)\)|\*\*[^*]+\*\*)/g).map((part,i)=>{
    const link=part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if(link && (link[2].startsWith('https://') || (link[2].startsWith('/') && !link[2].startsWith('//'))))return <a key={i} href={link[2]}>{link[1]}</a>
    if(part.startsWith('**')&&part.endsWith('**'))return <strong key={i}>{part.slice(2,-2)}</strong>
    return part
  })
}
function DocumentBody({markdown}:{markdown:string}) {
  const lines=markdown.trim().split(/\r?\n/)
  const blocks:ReactNode[]=[]
  for(let i=0;i<lines.length;i++){
    const line=lines[i]
    if(!line.trim())continue
    const h=line.match(/^(#{1,6})\s+(.+)$/)
    if(h){
      if(h[1]==='#')continue
      blocks.push(h[1].length===2?<h3 key={i}>{inline(h[2])}</h3>:<h4 key={i}>{inline(h[2])}</h4>);continue
    }
    if(/^\|/.test(line)){
      const rows:string[][]=[]
      const k=i
      while(i<lines.length&&/^\|/.test(lines[i])){
        if(!/^\|[| :\-]+\|$/.test(lines[i])) rows.push(lines[i].split('|').slice(1,-1).map(x=>x.trim()))
        i++
      }
      i--
      if(rows.length)blocks.push(<div className="risk-table" key={k}><table><thead><tr>{rows[0].map((cell,j)=><th key={j}>{inline(cell)}</th>)}</tr></thead><tbody>{rows.slice(1).map((row,j)=><tr key={j}>{row.map((cell,n)=><td key={n}>{inline(cell)}</td>)}</tr>)}</tbody></table></div>)
      continue
    }
    if(/^[-*]\s/.test(line)||/^\d+\.\s/.test(line)){
      const k=i
      const ordered=/^\d+\.\s/.test(line)
      const items:string[]=[]
      while(i<lines.length&&(ordered?/^\d+\.\s/:/^[-*]\s/).test(lines[i])){
        items.push(lines[i].replace(ordered?/^\d+\.\s+/:/^[-*]\s+/,''));i++
      }
      i--
      const list=items.map((item,j)=><li key={j}>{inline(item)}</li>)
      blocks.push(ordered?<ol key={k}>{list}</ol>:<ul key={k}>{list}</ul>)
      continue
    }
    if(/^---+$/.test(line.trim())){blocks.push(<hr key={i}/>);continue}
    blocks.push(<p key={i}>{inline(line)}</p>)
  }
  return <>{blocks}</>
}
const selectDocument=()=>docs.find(d=>d.id===window.location.hash.slice(1))??docs[0]
export function RiskPolicies(){
  const [active,setActive]=useState(selectDocument)
  useEffect(()=>{
    const sync=()=>setActive(selectDocument())
    window.addEventListener('hashchange',sync)
    return()=>window.removeEventListener('hashchange',sync)
  },[])
  function download(){
    const url=URL.createObjectURL(new Blob([active.markdown],{type:'text/markdown;charset=utf-8'}))
    const anchor=document.createElement('a')
    anchor.href=url;anchor.download=active.file;anchor.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <section className="risk-library">
    <div className="risk-intro">
      <p className="legal-updated">DRAFTS FOR REVIEW · NO ADOPTION OR INSURANCE COVERAGE IMPLIED</p>
      <h2>Care is a practice. Safety is a responsibility.</h2>
      <p>Blank drafts for volunteer safety and operations. Do not enter personal details or post completed forms here.</p>
      <CompactDisclosure title="Documents & private submissions"><p>These are the Collective’s proposed operational safeguards and blank forms for volunteers, authorized drivers, partner hosts and event participants. Before official use, the board must adopt the policies and approve the forms after legal and insurance review.</p>
      <h3>Organizational documents</h3><ul>
        <li><a href="/bylaws">Complete proposed founding bylaws</a> (pending formal adoption)</li>
        <li><a href="/terms-and-privacy">Terms, privacy policy and user agreement</a></li>
        <li><a href="/volunteer-confirmation">Volunteer confirmation and certification information</a></li>
        <li><a href="/financial-accountability">Financial records and fundraising</a></li>
        <li><a href="https://github.com/CommonWealth-Collective/CommonWealth-Collective/tree/main/docs" target="_blank" rel="noopener noreferrer">Public organizational documentation and source repository</a></li>
      </ul>
      <p>Read or print a blank template, or download its editable Markdown source. Do not enter personal details here or post completed forms to GitHub. Completed forms, incident reports, driver credentials, insurance documents and equipment details must be handled privately by the authorized manager.</p></CompactDisclosure>
    </div>
    <CompactDisclosure title="Choose a policy or blank form (10 documents)"><nav className="risk-document-nav" aria-label="Policies and forms">
      {docs.map(d=><a key={d.id} href={'#'+d.id} aria-current={active.id===d.id?'page':undefined} onClick={()=>setActive(d)}>{d.title}</a>)}
    </nav></CompactDisclosure>
    <div className="risk-actions"><button type="button" onClick={download}>DOWNLOAD EDITABLE TEMPLATE (.MD)</button><button type="button" onClick={()=>{const reader=document.getElementById('risk-policy-reader') as HTMLDetailsElement|null;const wasOpen=reader?.open;if(reader)reader.open=true;window.print();if(reader)reader.open=Boolean(wasOpen)}}>PRINT / SAVE AS PDF</button></div>
    <article className="risk-document" aria-label={active.title} key={active.id}>
      <div className="risk-brand"><img src={mark} alt="" width="50" height="50"/><div><b>COMMONWEALTH COLLECTIVE</b><span>BE EXCELLENT TO EACH OTHER.</span></div></div>
      <p className="risk-draft">DRAFT · SUBJECT TO BOARD, LEGAL AND INSURANCE REVIEW</p>
      <h2>{active.title}</h2>
      <details className="risk-reader compact-disclosure" id="risk-policy-reader" open={active.id!=='risk-management'}><summary>Read full document</summary><DocumentBody markdown={active.markdown}/></details>
    </article>
    <CompactDisclosure title="Questions and private submissions"><p className="risk-contact">Questions about approved activities or completed forms? Contact <a href="mailto:admin@commonwealthcollective.website">admin@commonwealthcollective.website</a>. Do not email sensitive identity documents.</p></CompactDisclosure>
  </section>
}
