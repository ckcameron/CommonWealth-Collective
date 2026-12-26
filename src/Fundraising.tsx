import { ArrowUpRight } from 'lucide-react'
import { fundraisingGoal, pledgeLink, tiers, tierTotal, feeSources } from './lib/fundraising'
import './Fundraising.css'
import { CompactDisclosure } from './CompactDisclosure'

const usd = (amount:number) => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(amount)

export function FundraisingRoadmap() {
  return <div className="fundraising-roadmap">
    <section className="fundraising-summary">
      <div><span>FIRST-YEAR STARTUP TARGET</span><strong>{usd(fundraisingGoal)}</strong><p>Formation first. Then a year of lean operating infrastructure, organizational services, insurance and outreach.</p></div>
      <div><h2>HELP US GET OFF THE GROUND.</h2><p>Every stage has a concrete purpose and a transparent planning allowance. These are proposed targets, not funds received or actual incurred expenses.</p><a className="fundraising-pledge" href={pledgeLink}>PLEDGE / ASK HOW TO DONATE <ArrowUpRight size={18}/></a><p className="fundraising-note">No payment is collected on this site; no tax deductibility is claimed.</p><CompactDisclosure title="Donation and formation details"><p>Formation, fundraising compliance and tax-exempt recognition are not established; we make no claim of tax deductibility. Contact us about a nonbinding pledge or approved donation arrangements.</p></CompactDisclosure></div>
    </section>
    <CompactDisclosure title="Four funding stages: $1,000 formation to $5,000 total"><section className="fundraising-tiers" aria-label="Startup funding roadmap">
      {tiers.map((tier,index)=>{
        const amount=tierTotal(tier)
        const cumulative=tiers.slice(0,index+1).reduce((sum,t)=>sum+tierTotal(t),0)
        return <article className="fundraising-tier" key={tier.title}><details className="fundraising-details">
          <summary><header><span>STAGE 0{index+1} / {usd(cumulative)} CUMULATIVE</span><strong>{usd(amount)}</strong></header>
          <h2>{tier.title}</h2></summary><p>{tier.description}</p>
          <dl>{tier.items.map(item=><div key={item.label}><dt>{item.label}{'fee' in item&&<small> · published fee</small>}</dt><dd>{usd(item.amount)}</dd></div>)}</dl>
          <footer>Stage target {usd(amount)} · Cumulative target {usd(cumulative)}</footer></details>
        </article>
      })}
    </section></CompactDisclosure>
    <CompactDisclosure title="Budget assumptions and published filing-fee references"><section className="fundraising-disclosures">
      <h2>HOW THE FIGURES WERE ESTIMATED</h2>
      <p>The formation stage budgets the full Form 1023 filing fee; qualifying organizations may use Form 1023-EZ at a lower fee. California's separate exemption application has no application fee. Filing and exemption eligibility must be confirmed before submission.</p>
      <p>Operating allowances are estimates, not signed vendor quotes. The insurance allowance is an initial contribution toward appropriate coverage, such as general liability, directors and officers liability, and volunteer accident coverage where applicable; actual premiums and terms require quotes and review. The $600 is a startup reserve, not a full-year insurance estimate or evidence of coverage; any additional premium belongs in the broader operating budget. See the <a href="/policies-and-forms">proposed insurance and risk-management policy</a>. The technology target is a modest first-year launch contribution, subject to cloud credits and actual usage; it does not represent the cost of the proposed multi-region AWS production topology. We will update the roadmap against actual costs and approved fundraising arrangements before taking payments.</p>
      <h3>Published filing-fee references (checked December 2026)</h3><ul>{feeSources.map(source=><li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
      <a className="fundraising-pledge" href={pledgeLink}>CONTACT US ABOUT SUPPORT <ArrowUpRight size={18}/></a>
    </section></CompactDisclosure>
  </div>
}
