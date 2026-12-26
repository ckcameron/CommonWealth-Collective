import { test, expect, type Page } from '@playwright/test'

async function isolate(page: Page) {
  // These are rendered production bundles, not an SSR or dev-server
  // simulation. Stub only public API data and third-party image/font requests.
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.hostname !== '127.0.0.1') return route.abort()
    if (url.pathname === '/api/public/announcements') return route.fulfill({ json: { announcements: [] } })
    if (url.pathname === '/api/public/events') return route.fulfill({ json: { upcoming: [], past: [] } })
    if (url.pathname === '/api/public/organizations') return route.fulfill({ json: { organizations: [] } })
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } })
    return route.continue()
  })
  return errors
}

test('production public bundle executes and renders the homepage', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4173/')
  await expect(page.locator('.hero h1')).toContainText('WE MAKE')
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'TEST ENVIRONMENT' })).toBeVisible()
  expect(errors).toEqual([])
})

test('public confirmation has a bookmarkable URL and working history', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4173/volunteer-confirmation')
  await expect(page.locator('.page-hero h1')).toContainText('VOLUNTEER')
  await expect(page.locator('.legal-contact a')).toHaveAttribute('href', 'mailto:ck@commonwealthcollective.website')
  await page.getByRole('navigation').getByRole('button', {name:'ABOUT',exact:true}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Organization & mission',exact:true}).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/about')
  await page.goBack()
  await expect(page).toHaveURL('http://127.0.0.1:4173/volunteer-confirmation')
  await expect(page.locator('.page-hero h1')).toContainText('CONFIRMATION')
  expect(errors).toEqual([])
})

test('private admin bundle executes and renders authentication without credentials', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4174/')
  await expect(page.locator('.login h1')).toContainText('ADMIN')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
  expect(errors).toEqual([])
})

test('anonymous homepage exposes meeting and announcement sections without private data', async ({ page }) => {
  const errors = await isolate(page)
  const requests: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/member/meetings') requests.push(request.url())
  })
  await page.goto('http://127.0.0.1:4173/')
  await page.locator('summary').filter({hasText:'Announcements'}).click()
  await page.locator('summary').filter({hasText:'Weekly member meetings'}).click()
  await expect(page.getByText('No announcements have been published yet.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'WEEKLY MEMBER MEETINGS.' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in to view member meetings' })).toBeVisible()
  await expect(page.locator('.member-meetings a[target="_blank"]')).toHaveCount(0)
  await page.getByRole('navigation').getByRole('button',{name:'GET INVOLVED',exact:true}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Membership',exact:true}).click()
  await expect(page.getByRole('heading', { name: 'WEEKLY MEMBER MEETINGS.' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign in to view member meetings' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/account')
  expect(requests).toEqual([])
  expect(errors).toEqual([])
})

test('terms link to the site and certification contacts and the separate abuse mailbox', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4173/terms-and-privacy')
  for (const email of ['admin@commonwealthcollective.website', 'ck@commonwealthcollective.website', 'abuse@commonwealth.la']) {
    await expect(page.locator('.legal-contact').getByRole('link', { name: email, exact: true })).toHaveAttribute('href', 'mailto:' + email)
  }
  expect(errors).toEqual([])
})

test('test signup is bookmarkable and linked from public navigation and volunteer page', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4173/')
  await page.getByRole('navigation').getByRole('button',{name:'GET INVOLVED',exact:true}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Sign up',exact:true}).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/signup')
  await expect(page.getByRole('heading', { name: 'CREATE ACCOUNT.' })).toBeVisible()
  await expect(page.getByLabel('DISPLAY NAME')).toBeVisible()
  await expect(page.getByLabel('EMAIL', { exact: true })).toBeVisible()
  await expect(page.getByLabel('PASSWORD', { exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox',{name:/I have read and agree/})).toBeVisible()
  await expect(page.getByRole('checkbox',{name:/I have read and agree/})).not.toBeChecked()
  for(const [name,anchor] of [['Terms of Use','terms'],['Privacy Policy','privacy'],['Site Login / User Agreement','agreement']]) {
    await expect(page.locator('form').getByRole('link',{name,exact:true})).toHaveAttribute('href','/terms-and-privacy#'+anchor)
    await expect(page.locator('footer').getByRole('link',{name,exact:true})).toHaveAttribute('href','/terms-and-privacy#'+anchor)
  }
  await expect(page.getByText(/email address you can access/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'CREATE ACCOUNT.' })).toBeVisible()
  await page.goto('http://127.0.0.1:4173/volunteers')
  await page.getByRole('link', { name: 'SIGN UP AS A VOLUNTEER' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/signup')
  expect(errors).toEqual([])
})

test('Who We Are links to the actual founder biography', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4173/about')
  await page.locator('summary').filter({hasText:'Governance and founding leadership'}).click()
  await expect(page.locator('.founder-about')).toContainText('CK CAMERON')
  await page.getByRole('link', { name: 'READ CK’S BIOGRAPHY' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/people')
  await page.locator('summary').filter({hasText:'Founding team'}).click()
  const bio = page.locator('.founder-card')
  await expect(bio).toContainText('Portland State University')
  await expect(bio).toContainText('Noisebridge')
  await expect(bio).toContainText('Scality')
  await expect(bio.getByRole('link', { name: 'GITHUB' })).toHaveAttribute('href', 'https://github.com/ckcameron')
  expect(errors).toEqual([])
})

test('fundraising roadmap opens by link and direct URL, shows all stages and pledge-only CTA', async ({ page }) => {
  const errors=await isolate(page)
  await page.goto('http://127.0.0.1:4173/')
  await page.getByRole('link',{name:'VIEW FUNDRAISING & PLEDGE OPTIONS',exact:true}).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/fundraising')
  await expect(page.locator('.page-hero h1')).toContainText('FUTURE.')
  await expect(page.locator('.fundraising-summary strong')).toHaveText('$5,000')
  await expect(page.locator('.fundraising-tier')).toHaveCount(4)
  await expect(page.locator('.fundraising-tier').last()).toContainText('$5,000')
  await expect(page.getByRole('link',{name:'PLEDGE / ASK HOW TO DONATE'})).toHaveAttribute('href','mailto:admin@commonwealthcollective.website?subject=CommonWealth%20Collective%20-%20fundraising%20pledge')
  await expect(page.getByText(/No payment is collected on this site/)).toBeVisible()
  await page.goto('http://127.0.0.1:4173/donate')
  await expect(page.locator('.fundraising-summary strong')).toHaveText('$5,000')
  expect(errors).toEqual([])
})

test('public meeting archive exposes only explicitly supplied fictional public records', async ({ page }) => {
  const errors=await isolate(page)
  const id='00000000-0000-0000-0000-000000000001'
  const row={id,meeting_date:'2025-01-01',title:'Fictional meeting',agenda:'Fictional public agenda',has_recording:false,is_test:true}
  await page.route('**/api/public/meeting-archive?page=1',route=>route.fulfill({json:{meetings:[row],hasMore:false}}))
  await page.route('**/api/public/meeting-archive/'+id,route=>route.fulfill({json:{meeting:{...row,minutes:'Reviewed fictional minutes',transcript:'Reviewed fictional transcript',recording_url:null}}}))
  await page.goto('http://127.0.0.1:4173/')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'ABOUT',exact:true}).click()
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Meetings, notes & announcements',exact:true}).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/meeting-archive')
  await expect(page.getByRole('heading',{name:'Fictional meeting'})).toBeVisible()
  await expect(page.getByText('FICTIONAL TEST RECORD',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'READ MINUTES / TRANSCRIPT / RECORDING'}).click()
  await expect(page.getByText('Reviewed fictional minutes',{exact:true})).toBeVisible()
  await expect(page.getByText('Reviewed fictional transcript',{exact:true})).toBeVisible()
  await expect(page.getByText('No publicly available recording has been linked.')).toBeVisible()
  expect(errors).toEqual([])
})

test('published managed recording requests a short-lived link only on user action', async ({ page }) => {
  const errors=await isolate(page)
  const id='00000000-0000-0000-0000-000000000002'
  const row={id,meeting_date:'2025-01-01',title:'Fictional recorded meeting',agenda:'Fictional agenda',has_recording:true,is_test:true}
  let requests=0
  await page.route('**/api/public/meeting-archive?page=1',route=>route.fulfill({json:{meetings:[row],hasMore:false}}))
  await page.route('**/api/public/meeting-archive/'+id,route=>route.fulfill({json:{meeting:{...row,minutes:'Reviewed notes',transcript:'Reviewed transcript',recording_url:null,managed_recording_available:true}}}))
  const mockUrl='https://fictional-recordings.s3.us-west-2.amazonaws.com/fixture?versionId=example'
  await page.route('**/api/public/meeting-archive/'+id+'/recording',route=>{requests++;return route.fulfill({json:{url:mockUrl,expiresIn:60}})})
  await page.goto('http://127.0.0.1:4173/meeting-archive')
  await page.getByRole('button',{name:'READ MINUTES / TRANSCRIPT / RECORDING'}).click()
  const action=page.getByRole('button',{name:'GET RECORDING DOWNLOAD LINK'})
  await expect(action).toBeVisible()
  expect(requests).toBe(0)
  await action.click()
  await expect(page.getByRole('link',{name:'Download recording (short-lived link)'})).toHaveAttribute('href',mockUrl)
  expect(requests).toBe(1)
  expect(errors).toEqual([])
})

test('proposed bylaws are public, linked from governance and membership, and do not claim adoption', async ({ page }) => {
  const errors = await isolate(page)
  await page.goto('http://127.0.0.1:4173/bylaws')
  await expect(page.locator('.legal-updated')).toContainText('NOT ADOPTED')
  await page.getByText('Read all proposed bylaws articles',{exact:true}).click()
  await expect(page.getByRole('heading',{name:'Article II — Founding and subsequent membership'})).toBeVisible()
  await page.locator('.compact-legal').filter({has:page.getByRole('heading',{name:'Article II — Founding and subsequent membership'})}).locator('summary').click()
  await expect(page.getByText(/20 membership-qualifying hours \(1,200 minutes\)/)).toBeVisible()
  await expect(page.getByRole('heading',{name:'Article VII — Volunteer eligibility, safety and responsibility'})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Article VIII — Insurance, risk management and operational safeguards'})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Article IX — Amendment, records and adoption'})).toBeVisible()
  await expect(page.locator('.legal-content').getByRole('link',{name:'Safety policies and forms',exact:true})).toHaveAttribute('href','/policies-and-forms')
  await page.goto('http://127.0.0.1:4173/about')
  await page.getByText('Governance and founding leadership',{exact:true}).click()
  await expect(page.getByRole('link',{name:'READ THE PROPOSED FOUNDING BYLAWS'})).toHaveAttribute('href','/bylaws')
  await page.goto('http://127.0.0.1:4173/membership')
  await expect(page.getByRole('link',{name:'READ THE PROPOSED FOUNDING BYLAWS'})).toHaveAttribute('href','/bylaws')
  await page.locator('summary').filter({hasText:'Membership eligibility and admission'}).click()
  await expect(page.getByText(/After initial formation and formal adoption/)).toBeVisible()
  expect(errors).toEqual([])
})

test('financial accountability links from About, shows exact dollars and distinguishes unpublished records', async ({page})=>{
  await isolate(page)
  await page.route('**/api/public/finance?page=1',route=>route.fulfill({json:{
    months:[{month:'2025-01',funding_cents:'101',expense_cents:'0',funding_count:'1',expense_count:'0'}],month:'2025-01',
    entries:[{id:'fiction-1',kind:'funding',transaction_date:'2025-01-01',amount_cents:'101',category:'donations',source_label:'Fictional donor',description:'Fictional test only'}],hasMore:false,is_test:true,currency:'USD'
  }}))
  await page.goto('http://127.0.0.1:4173/about')
  await page.locator('summary').filter({hasText:'Financial accountability'}).click()
  await page.getByRole('link',{name:'VIEW PUBLIC FINANCIAL ACCOUNTING'}).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/financial-accountability')
  await expect(page.getByText('$1.01',{exact:true})).toHaveCount(2)
  await expect(page.getByText('No published entries',{exact:true})).toBeVisible()
  await expect(page.getByText(/Fictional entries only/)).toBeVisible()
  await expect(page.getByText(/Fictional donor/)).toBeVisible()
})
test('financial ledger empty state does not invent zero balances', async ({page})=>{
  await isolate(page)
  await page.route('**/api/public/finance?page=1',route=>route.fulfill({json:{months:[],month:null,entries:[],hasMore:false,is_test:true,currency:'USD'}}))
  await page.goto('http://127.0.0.1:4173/financial-accountability')
  await expect(page.getByText(/No financial records have been published yet/)).toBeVisible()
  await expect(page.getByText('$0.00',{exact:true})).toHaveCount(0)
})

test('risk policy and blank forms are available anonymously without collecting sensitive data',async({page})=>{
  const errors=await isolate(page)
  await page.goto('http://127.0.0.1:4173/about')
  await page.locator('summary').filter({hasText:'Safety policies and forms'}).click()
  await page.getByRole('link',{name:'VIEW SAFETY POLICIES AND FORMS'}).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/policies-and-forms')
  await expect(page.locator('.risk-draft')).toContainText('DRAFT')
  await page.getByText('Choose a policy or blank form (10 documents)',{exact:true}).click()
  await expect(page.getByRole('navigation',{name:'Policies and forms'}).getByRole('link')).toHaveCount(10)
  await expect(page.locator('.risk-document')).toContainText(/insurance/i)
  await page.getByRole('navigation',{name:'Policies and forms'}).getByRole('link',{name:/driver/i}).click()
  await expect(page).toHaveURL(/#03-driver-verification$/)
  await expect(page.locator('.risk-document')).toContainText(/license/i)
  await expect(page.locator('.risk-library form,.risk-library input')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'PRINT / SAVE AS PDF'})).toBeVisible()
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'DOWNLOAD EDITABLE TEMPLATE (.MD)'}).click()
  expect((await download).suggestedFilename()).toBe('03-driver-verification.md')
  await page.goto('http://127.0.0.1:4173/policies-and-forms#05-partner-host-mou')
  await expect(page.locator('.risk-document')).toContainText(/supervision/i)
  await page.goto('http://127.0.0.1:4173/signup')
  await expect(page.getByRole('checkbox',{name:/I have read and agree/})).toHaveAccessibleName(/safety and task boundaries/)
  await expect(page.locator('form').getByRole('link',{name:'Safety policies and forms'})).toHaveAttribute('href','/policies-and-forms')
  expect(errors).toEqual([])
})

test('all nine individual safety forms are directly linked in About and the footer',async({page})=>{
  const errors=await isolate(page)
  await page.goto('http://127.0.0.1:4173/about')
  await page.locator('summary').filter({hasText:'Safety policies and forms'}).click()
  const about=page.getByRole('region',{name:'About page safety forms'})
  await page.getByText('Individual safety forms',{exact:true}).click()
  const footer=page.getByRole('region',{name:'Footer safety forms'})
  await expect(about.getByRole('link')).toHaveCount(9)
  await expect(footer.getByRole('link')).toHaveCount(9)
  for(const [id,title] of [['01-volunteer-participation','Volunteer participation and risk acknowledgment'],['03-driver-verification','Driver and vehicle verification'],['09-broker-quote-checklist','Insurance broker quote checklist']]){
    await expect(about.getByRole('link',{name:title,exact:true})).toHaveAttribute('href','/policies-and-forms#'+id)
    await expect(footer.getByRole('link',{name:title,exact:true})).toHaveAttribute('href','/policies-and-forms#'+id)
  }
  await about.getByRole('link',{name:'Driver and vehicle verification'}).click()
  await expect(page).toHaveURL(/\/policies-and-forms#03-driver-verification$/)
  await expect(page.locator('.risk-document')).toContainText(/driver and vehicle/i)
  if(!(await footer.isVisible())) await page.getByText('Individual safety forms',{exact:true}).click()
  await footer.getByRole('link',{name:'Optional media consent'}).click()
  await expect(page).toHaveURL(/#02-media-consent$/)
  await expect(page.locator('.risk-document')).toContainText(/media/i)
  expect(errors).toEqual([])
})

test('invited founding board member is listed as co-founder without a confirmed appointment or personal contact data',async({page})=>{
 const errors=await isolate(page)
 await page.goto('http://127.0.0.1:4173/about')
 await page.locator('summary').filter({hasText:'Governance and founding leadership'}).click()
 const roster=page.getByRole('region',{name:'Proposed founding board'})
 await expect(roster).toContainText('Hannah Bussmann')
 await expect(roster).toContainText('Co-founder · Invited founding board member')
 await expect(roster).toContainText('pending confirmation')
 await roster.getByRole('link',{name:'VIEW THE FOUNDING BOARD'}).click()
 await expect(page).toHaveURL('http://127.0.0.1:4173/people')
 await page.locator('summary').filter({hasText:'Board of directors'}).click()
 const candidate=page.locator('.board-roster-card')
 await expect(candidate).toContainText('Hannah Bussmann')
 await expect(candidate).toContainText('Biography and headshot will be added')
 await expect(candidate.locator('img,a[href^="mailto:"],a[href^="tel:"]')).toHaveCount(0)
 expect(errors).toEqual([])
})
