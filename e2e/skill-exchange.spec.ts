import {test,expect} from '@playwright/test'
test('anonymous skill exchange is readable as an introduction, never requests private forum data',async({page})=>{
 const requests:string[]=[]
 await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.hostname!=='127.0.0.1')return route.abort()
  if(url.pathname.startsWith('/api/')){requests.push(url.pathname);return route.fulfill({status:401,json:{error:'Unauthorized'}})}
  return route.continue()
 })
 await page.goto('http://127.0.0.1:4173/forum')
 await expect(page.getByRole('heading',{name:'COMMUNITY EXCHANGE / COMMON ROOM'})).toBeVisible()
 await expect(page.getByText(/Sign in to participate in community discussions/)).toBeVisible()
 expect(requests).not.toContain('/api/forum')
 await expect(page.getByRole('button',{name:'POST A SKILL, NEED OR DISCUSSION'})).toHaveCount(0)
})
