// Startup planning allowances, USD; not actual expenses or vendor quotes.
// Statutory fees are published amounts checked December 2026.
export const fundraisingGoal = 5000
export const pledgeLink = 'mailto:admin@commonwealthcollective.website?subject=CommonWealth%20Collective%20-%20fundraising%20pledge'
export const tiers = [
  { title: 'FORM THE COLLECTIVE', description: 'Create the legal and administrative foundation first.', items: [
    { label: 'California nonprofit public benefit articles', amount: 30, fee: true },
    { label: 'California initial Statement of Information', amount: 20, fee: true },
    { label: 'California charity initial registration (CT-1)', amount: 50, fee: true },
    { label: 'Federal 501(c)(3) application (full Form 1023)', amount: 600, fee: true },
    { label: 'Registered agent service (first year)', amount: 150 },
    { label: 'Filing preparation, copies and administrative reserve', amount: 150 },
  ] },
  { title: 'KEEP THE SITE ONLINE', description: 'A year of lean launch technology, not the full target cloud architecture.', items: [
    { label: 'Domain registration/renewal (12 months)', amount: 50 },
    { label: 'Website hosting and core infrastructure (12 months)', amount: 1200 },
    { label: 'Organizational email hosting and archiving (12 months)', amount: 300 },
    { label: 'Data backups, monitoring and security reserve (12 months)', amount: 250 },
  ] },
  { title: 'BUILD THE OPERATING ROUTINE', description: 'Make the organization reachable, accountable and visible.', items: [
    { label: 'Organizational phone service (12 months)', amount: 240 },
    { label: 'Basic bookkeeping setup and first-year support', amount: 600 },
    { label: 'Initial promotional materials and local distribution', amount: 360 },
  ] },
  { title: 'PROTECT AND GROW THE COLLECTIVE', description: 'Set aside an initial insurance allowance and retain a modest operating and outreach cushion.', items: [
    { label: 'Organizational insurance (initial first-year allowance)', amount: 600 },
    { label: 'Additional printing and distribution', amount: 200 },
    { label: 'Bookkeeping and reporting reserve', amount: 100 },
    { label: 'Infrastructure and renewals contingency', amount: 100 },
  ] },
] as const

export function tierTotal(tier: typeof tiers[number]) {
  return tier.items.reduce((sum:number,item)=>sum+item.amount,0)
}

export const feeSources = [
  {label:'California nonprofit articles ($30)',url:'https://bpd.cdn.sos.ca.gov/corp/pdf/articles/arts-pb.pdf'},
  {label:'California nonprofit Statement of Information ($20)',url:'https://www.sos.ca.gov/business-programs/customer-alerts/misleading-statement-information-solicitations'},
  {label:'California charity initial registration ($50)',url:'https://oag.ca.gov/charities/forms'},
  {label:'IRS Form 1023 ($600) or eligible Form 1023-EZ ($275)',url:'https://www.irs.gov/charities-non-profits/form-1023-and-1023-ez-amount-of-user-fee'},
  {label:'California exemption application fee eliminated',url:'https://www.ftb.ca.gov/forms/misc/3500-booklet.html'},
] as const
