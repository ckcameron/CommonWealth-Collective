import {test,expect} from '@playwright/test'

const fixture='http://127.0.0.1:4175/e2e/fixtures/workspace.html'
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')

test('mobile volunteer profile uploads private synthetic media, records optional consent, then withdraws it',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  const items:{id:string;content_type:string;size_bytes:number;verified_at:string|null;consent_at:string|null;consent_revoked_at:string|null}[]=[]
  const choices:boolean[]=[]
  let uploads=0
  await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url())
    if(u.hostname==='cw-fictional-test.s3.us-west-2.amazonaws.com'){
      expect(req.headers().authorization).toBeUndefined()
      expect(req.postDataBuffer()?.includes(png)).toBeTruthy()
      uploads++
      return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:4175'}})
    }
    if(u.hostname!=='127.0.0.1')return route.abort()
    if(!u.pathname.startsWith('/api/'))return route.continue()
    expect(req.headers().authorization).toBe('Bearer synthetic-test-token')
    if(u.pathname==='/api/profile')return route.fulfill({json:{displayName:'Synthetic Volunteer',profile:{biography:'Testing the workspace',interests:['learning'],skills_offered:['repair'],profile_visibility:'private'},contact:null,qualifyingMinutes:30,membershipThresholdMinutes:null}})
    if(u.pathname==='/api/profile/media'){
      if(req.method()==='GET')return route.fulfill({json:{enabled:true,media:items}})
      const b=req.postDataJSON()
      expect(b.synthetic).toBe(true)
      expect(b.content_type).toBe('image/png')
      expect(b.size_bytes).toBe(png.length)
      choices.push(b.consent)
      const id='synthetic-'+choices.length
      items.unshift({id,content_type:b.content_type,size_bytes:b.size_bytes,verified_at:null,consent_at:b.consent?'2026-01-01T00:00:00Z':null,consent_revoked_at:null})
      return route.fulfill({status:201,json:{id,url:'https://cw-fictional-test.s3.us-west-2.amazonaws.com/',fields:{key:'fictional'}}})
    }
    const found=u.pathname.match(/^\/api\/profile\/media\/([^/]+)\/(verify|revoke|delete)$/)
    if(found){const item=items.find(x=>x.id===found[1])!;
      if(found[2]==='verify')item.verified_at='2026-01-01T00:00:00Z'
      if(found[2]==='revoke')item.consent_revoked_at='2026-01-02T00:00:00Z'
      if(found[2]==='delete')items.splice(items.indexOf(item),1)
      return route.fulfill({json:{ok:true}})
    }
    return route.fulfill({status:404,json:{error:'Not a fixture route'}})
  })
  await page.goto(fixture)
  await expect(page.getByText('Synthetic Volunteer',{exact:true})).toBeVisible()
  await expect(page.getByText('repair',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Media',exact:true}).click()
  await expect(page.getByRole('heading',{name:'YOUR MEDIA'})).toBeVisible()
  for(const consent of [false,true]){
    const checkbox=page.getByRole('checkbox',{name:/permission to use this specific media/})
    await expect(checkbox).not.toBeChecked()
    await page.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png})
    if(consent)await checkbox.check()
    await page.getByRole('checkbox',{name:/synthetic test content/}).check()
    await page.getByRole('button',{name:'UPLOAD PRIVATELY'}).click()
    await expect(page.getByText('Media uploaded privately.')).toBeVisible()
  }
  expect(choices).toEqual([false,true]);expect(uploads).toBe(2)
  await expect(page.getByText('Private / no promotional permission')).toBeVisible()
  await page.getByRole('button',{name:'Withdraw permission'}).click()
  await expect(page.getByText('Permission withdrawn',{exact:true})).toBeVisible()
  page.once('dialog',dialog=>dialog.accept())
  await page.getByRole('button',{name:'Delete',exact:true}).first().click()
  await expect(page.getByText('Media deleted.',{exact:true})).toBeVisible()
  expect(items).toHaveLength(1)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
})

test('mobile skill exchange creates an organization request, opens the thread and replies',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  const categories=[{id:'help',slug:'help-needed',name:'Help needed'},{id:'skill',slug:'skills-offered',name:'Skills offered'}]
  const posts:Record<string,unknown>[]=[]
  const replies:Record<string,unknown>[]=[]
  await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url())
    if(u.hostname!=='127.0.0.1')return route.abort()
    if(!u.pathname.startsWith('/api/'))return route.continue()
    expect(req.headers().authorization).toBe('Bearer synthetic-test-token')
    if(u.pathname==='/api/forum'){
      if(req.method()==='GET')return route.fulfill({json:{categories,posts,hasMore:false,organizations:[]}})
      const b=req.postDataJSON()
      expect(b.exchange_kind).toBe('organization_need')
      expect(b.organization_label).toBe('Fictional Local Group')
      expect(b.category_id).toBe('help')
      posts.unshift({...b,id:'fictional-thread',created_at:'2026-01-01T00:00:00Z',closed_at:null,owned:true})
      return route.fulfill({status:201,json:{post:{id:'fictional-thread'}}})
    }
    if(u.pathname==='/api/forum/fictional-thread/author-profile')return route.fulfill({json:{profile:{display_name:'Fictional profile author',biography:'Shared biography',interests:['community'],skills_offered:['repair']}}})
    if(u.pathname==='/api/forum/fictional-thread/replies'){
      if(req.method()==='GET')return route.fulfill({json:{replies,hasMore:false}})
      replies.push({id:'reply1',body:req.postDataJSON().body,created_at:'2026-01-01T00:00:00Z'})
      return route.fulfill({status:201,json:{reply:replies[0]}})
    }
    return route.fulfill({status:404,json:{error:'Not a fixture route'}})
  })
  await page.goto(fixture+'?view=forum')
  await expect(page.getByRole('heading',{name:'COMMUNITY EXCHANGE / COMMON ROOM'})).toBeVisible()
  await page.getByRole('button',{name:'POST A SKILL, NEED OR DISCUSSION'}).click()
  const composer=page.locator('form.exchange-compose')
  await composer.getByLabel('Post type').selectOption('organization_need')
  await composer.getByLabel('Skill or volunteer role').fill('Bike repair')
  await composer.getByLabel('Organization name (self-reported)').fill('Fictional Local Group')
  await composer.getByLabel('Title').fill('Volunteer repair day')
  await composer.getByLabel('Description').fill('Help teach safe bicycle maintenance.')
  await composer.getByRole('button',{name:'POST',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Volunteer repair day'})).toBeVisible()
  await expect(page.getByText(/Fictional Local Group.*self-reported/)).toBeVisible()
  await page.getByRole('button',{name:'View author profile'}).click()
  await expect(page.getByText('Fictional profile author',{exact:true})).toBeVisible()
  await expect(page.getByText('Shared biography',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Close author profile'}).click()
  await page.getByRole('button',{name:'Open discussion and replies'}).click()
  await page.getByLabel('Reply',{exact:true}).fill('I can volunteer for this event.')
  await page.getByRole('button',{name:'Post reply',exact:true}).click()
  await expect(page.getByText('I can volunteer for this event.',{exact:true})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
})

test('volunteer author card sharing is off until affirmatively selected and can be withdrawn',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  let visibility='private',sharing=false
  const choices:boolean[]=[]
  await page.route('**/api/profile',async route=>{
    const req=route.request()
    expect(req.headers().authorization).toBe('Bearer synthetic-test-token')
    if(req.method()==='PUT'){
      const b=req.postDataJSON()
      visibility=b.profile_visibility; sharing=b.forum_share;choices.push(sharing)
      return route.fulfill({json:{ok:true}})
    }
    return route.fulfill({json:{displayName:'Synthetic Volunteer',profile:{biography:'A fictional profile',interests:['learning'],skills_offered:['repair'],profile_visibility:visibility,forum_consent_at:sharing?'2026-12-26T00:00:00Z':null},contact:null,qualifyingMinutes:0,membershipThresholdMinutes:null}})
  })
  await page.goto(fixture)
  await page.getByText('EDIT PROFILE',{exact:true}).click()
  const consent=page.getByRole('checkbox',{name:/explicitly agree to share/})
  await expect(consent).not.toBeChecked()
  await page.getByLabel('PROFILE VISIBILITY').selectOption('public')
  await expect(consent).not.toBeChecked()
  await consent.check()
  await page.getByRole('button',{name:/SAVE PROFILE/}).click()
  await expect(page.getByText('Profile saved.',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Forum profile',exact:true}).click()
  await expect(page.getByText('Visible to signed-in forum participants on your forum contributions.')).toBeVisible()
  await expect(page.getByText('A fictional profile',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:/Edit profile and sharing preferences/}).click()
  await page.getByText('EDIT PROFILE',{exact:true}).click()
  await expect(consent).toBeChecked()
  await consent.uncheck()
  await page.getByRole('button',{name:/SAVE PROFILE/}).click()
  await expect(page.getByText('Profile saved.',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Forum profile',exact:true}).click()
  await expect(page.getByText(/Private preview only/)).toBeVisible()
  expect(choices).toEqual([true,false])
})
