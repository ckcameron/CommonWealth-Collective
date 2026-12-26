import { test, expect } from '@playwright/test'

for (const viewport of [{width:320,height:640},{width:390,height:844},{width:1280,height:720}]) {
  test(`public pages remain accessible at ${viewport.width}px`, async ({page}) => {
    await page.setViewportSize(viewport)
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.hostname !== '127.0.0.1') return route.abort()
      if (url.pathname === '/api/public/announcements') return route.fulfill({json:{announcements:[]}})
      if (url.pathname === '/api/public/events') return route.fulfill({json:{upcoming:[],past:[]}})
      if (url.pathname === '/api/public/organizations') return route.fulfill({json:{organizations:[]}})
      if (url.pathname.startsWith('/api/')) return route.fulfill({status:401,json:{error:'Unauthorized'}})
      return route.continue()
    })
    await page.goto('http://127.0.0.1:4173/signup')
    await expect(page.getByRole('heading',{name:'CREATE ACCOUNT.'})).toBeVisible()
    const consent=page.getByRole('checkbox',{name:/I have read and agree/})
    await expect(consent).not.toBeChecked()
    await expect(consent).toBeVisible()
    if(viewport.width<=900){
      const menu=page.getByRole('button',{name:'Toggle navigation'})
      await expect(menu).toHaveAttribute('aria-expanded','false')
      await menu.click()
      await expect(menu).toHaveAttribute('aria-expanded','true')
      await expect(page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'ABOUT',exact:true})).toBeVisible()
    }
    for(const path of ['/signup','/account','/','/about','/people','/volunteers','/membership','/calendar','/bylaws','/terms-and-privacy','/fundraising','/policies-and-forms','/meeting-archive','/financial-accountability','/volunteer-confirmation','/profile','/forum']){
      await page.goto('http://127.0.0.1:4173'+path)
      await expect(page.locator('h1').first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      // Collect every route's dimensional failures in one CI run. Soft assertions
      // still fail the test and preserve the same strict viewport budget.
      expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth),path).toBeLessThanOrEqual(viewport.width+1)
      expect.soft(await page.evaluate(()=>document.documentElement.scrollHeight),path+' initial reading budget').toBeLessThanOrEqual(viewport.height*2+4)
    }
    await page.goto('http://127.0.0.1:4173/terms-and-privacy#agreement')
    await expect(page.locator('#agreement')).toHaveAttribute('open','')
    await page.goto('http://127.0.0.1:4173/bylaws')
    await page.getByText('Read all proposed bylaws articles',{exact:true}).click()
    const article=page.locator('.compact-legal').filter({hasText:'Article II — Founding and subsequent membership'})
    await expect(article).not.toHaveAttribute('open','')
    await article.locator('summary').click()
    await expect(article.getByText(/20 membership-qualifying hours/)).toBeVisible()
  })
}
