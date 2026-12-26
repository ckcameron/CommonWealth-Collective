import { test, expect } from '@playwright/test'

for (const width of [390, 1280]) {
  test(`approved founder portrait is local, visible and sized responsively (${width}px)`, async ({page}) => {
    await page.setViewportSize({width,height:880})
    const externalImages:string[]=[]
    page.on('request', request => {
      if (request.resourceType()==='image' && new URL(request.url()).hostname!=='127.0.0.1') externalImages.push(request.url())
    })
    await page.route('**/api/**', route=>route.fulfill({status:200,contentType:'application/json',body:'{}'}))
    await page.goto('http://127.0.0.1:4173/people')
    const founding=page.locator('summary').filter({hasText:'Founding team'})
    await founding.click()
    const photo=page.locator('.founder-card').getByRole('img',{name:"CK Cameron's GitHub profile photograph"})
    await expect(photo).toBeVisible()
    await expect.poll(()=>photo.evaluate((image:HTMLImageElement)=>image.complete && image.naturalWidth===460 && image.naturalHeight===460)).toBe(true)
    const local=await photo.evaluate((image:HTMLImageElement)=>new URL(image.currentSrc).origin===window.location.origin)
    expect(local).toBe(true)
    expect(await photo.evaluate(image=>image.getBoundingClientRect().width)).toBeLessThanOrEqual(width<700?260:300)
    expect(externalImages).toEqual([])
    await expect(page.locator('.founder-card')).toContainText('interim pending')
  })
}
