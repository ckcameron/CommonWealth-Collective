import type { MouseEvent } from 'react'
import { riskFormIndex } from './lib/risk-form-index'
import { pagePaths, type Page } from './lib/routes'
import './RiskFormLinks.css'

export function RiskFormLinks({placement,go}:{placement:'about'|'footer';go:(page:Page)=>void}) {
  function openForm(event:MouseEvent<HTMLAnchorElement>,id:string) {
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
    event.preventDefault()
    const alreadyOnLibrary=window.location.pathname===pagePaths.riskPolicies
    go('riskPolicies')
    if(alreadyOnLibrary)window.location.hash=id
    else window.history.replaceState(null,'',pagePaths.riskPolicies+'#'+id)
  }
  return <section className={'risk-form-links risk-form-links-'+placement} aria-label={placement==='about'?'About page safety forms':'Footer safety forms'}>
    <h3>Safety forms &amp; templates</h3>
    {placement==='about'&&<p>Blank drafts for review, printing and editable download. Completed forms and sensitive information remain private.</p>}
    <ul>{riskFormIndex.map(([id,title])=><li key={id}><a href={pagePaths.riskPolicies+'#'+id} onClick={event=>openForm(event,id)}>{title}</a></li>)}</ul>
  </section>
}
