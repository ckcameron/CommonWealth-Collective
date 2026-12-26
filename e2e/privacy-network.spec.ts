import {test,expect} from '@playwright/test'

test('anonymous browsing never loads unrelated third-party resources',async({page})=>{
  const external:string[]=[]
  const origin='http://127.0.0.1:4173'
  // Visiting a page must not contact a font/image CDN, tracking service or
  // independent website. Outbound links remain user-initiated navigation.
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin){
      external.push(url.origin)
      return route.abort()
    }
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{announcements:[],upcoming:[],past:[],organizations:[],meetings:[],months:[],entries:[]}})
    return route.continue()
  })
  for(const path of ['/','/people','/about','/signup','/terms-and-privacy']){
    await page.goto(origin+path)
    await page.waitForLoadState('networkidle')
    await page.evaluate(()=>document.fonts.ready)
    if(path==='/people'){
      await page.locator('summary').filter({hasText:'Founding team'}).click()
      const photo=page.locator('.founder-card img')
      await expect.poll(()=>photo.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true)
    }
  }
  expect(external).toEqual([])
})
