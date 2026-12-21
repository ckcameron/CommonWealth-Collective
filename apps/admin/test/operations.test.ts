import test from 'node:test'
import assert from 'node:assert/strict'
import { operationRequest, operationsMarkup, directoryMarkup, reviewMarkup, discussionMarkup, repliesMarkup } from '../src/operations.js'

const form=(values:Record<string,string>)=>({get:(key:string)=>values[key]??null})
const uuid='90feef8a-03bb-4a8a-923a-6d9260faf089'

test('directors can request private records but have no write controls',()=>{
  const read=operationsMarkup(false)
  assert.match(read,/Load directory and applications/)
  assert.doesNotMatch(read,/data-operation=|data-load="reviews"|SCHEDULE MEETING/)
  const write=operationsMarkup(true)
  for(const action of ['event','announcement','notes','conference','ledger','moderate'])assert.match(write,new RegExp('data-operation="'+action+'"'))
})
test('conference schedule validates interval and converts local dates to UTC',()=>{
  const data={title:'Weekly meeting',starts_at:'2026-12-21T01:00:00Z',ends_at:'2026-12-21T02:00:00Z',join_url:'https://meet.google.com/abc-defg-hij',visibility:'members'}
  assert.deepEqual(operationRequest('conference',form(data),'America/Los_Angeles'),{path:'/api/admin/web-conferences',method:'POST',body:{...data,starts_at:'2026-12-21T01:00:00.000Z',ends_at:'2026-12-21T02:00:00.000Z'}})
  assert.throws(()=>operationRequest('conference',form({...data,ends_at:data.starts_at}),'UTC'),/after start/)
  assert.throws(()=>operationRequest('conference',form({...data,starts_at:'invalid'}),'UTC'),/valid date/)
})
test('events preserve selected audience, status and organizer timezone',()=>{
  const r=operationRequest('event',form({title:'Community day',description:'Event',starts_at:'2026-12-21T01:00:00Z',ends_at:'2026-12-21T02:00:00Z',visibility:'public',status:'draft'}),'America/Los_Angeles')
  assert.equal(r.path,'/api/admin/events')
  assert.equal(r.body.timezone_name,'America/Los_Angeles')
  assert.equal(r.body.location_label,null)
})
test('announcements and notes publish only with explicit selection',()=>{
  assert.equal(operationRequest('announcement',form({title:'News',body:'Details',published:'no'}),'UTC').body.published,false)
  assert.equal(operationRequest('notes',form({title:'Notes',notes_markdown:'Minutes',visibility:'members',published:'yes'}),'UTC').body.published,true)
  assert.throws(()=>operationRequest('announcement',form({publish_at:'2026-12-22',expires_at:'2026-12-21'}),'UTC'),/Expiry/)
})
test('membership ledger requires an explicitly identified record and nonzero whole minutes',()=>{
  assert.deepEqual(operationRequest('ledger',form({user_id:uuid,minutes:'-60',reason:'Correct prior adjustment'}),'UTC').body,{user_id:uuid,minutes:-60,reason:'Correct prior adjustment'})
  for(const minutes of ['0','','2.5','100001'])assert.throws(()=>operationRequest('ledger',form({user_id:uuid,minutes}),'UTC'))
  assert.throws(()=>operationRequest('ledger',form({user_id:'../other',minutes:'60'}),'UTC'),/valid record/)
})
test('review request does not send partial minutes for confirmed or disputed reviews',()=>{
  const values={activity_id:uuid,verified_minutes:'30',note:'Reviewed evidence'}
  assert.equal(operationRequest('verify',form({...values,outcome:'confirmed'}),'UTC').body.verified_minutes,null)
  assert.equal(operationRequest('verify',form({...values,outcome:'partially_confirmed'}),'UTC').body.verified_minutes,30)
  assert.throws(()=>operationRequest('verify',form({...values,outcome:'partially_confirmed',verified_minutes:'0'}),'UTC'),/positive/)
})
test('moderation path is limited to known record types and UUIDs',()=>{
  assert.equal(operationRequest('moderate',form({kind:'posts',record_id:uuid,status:'hidden'}),'UTC').path,'/api/admin/forum/posts/'+uuid)
  assert.throws(()=>operationRequest('moderate',form({kind:'../members',record_id:uuid}),'UTC'),/posts or replies/)
})
test('private data is HTML escaped and empty directories are explicit',()=>{
  assert.match(directoryMarkup([],[]),/No volunteer records/)
  const output=directoryMarkup([{id:uuid,display_name:'<img onerror=alert(1)>',contact_email:'<script>',qualifying_minutes:90}],[{statement:'<b>unsafe</b>'}])
  assert.doesNotMatch(output,/<img|<script|<b>unsafe/)
  assert.match(output,/&lt;img/)
  assert.match(output,/1h 30m/)
  assert.match(reviewMarkup([]),/No submitted/)
  const review=reviewMarkup([{id:'"><script>',title:'<script>',description:'<img>',duration_minutes:22}])
  assert.doesNotMatch(review,/<script>|<img>/)
  assert.match(review,/data-operation="verify"/)
})


test('discussion and reply review renders text safely and binds record IDs',()=>{
  const posts=discussionMarkup([{id:uuid,title:'<script>',body:'<img>'}])
  assert.doesNotMatch(posts,/<script>|<img>/)
  assert.match(posts,/data-replies="90feef8a-03bb-4a8a-923a-6d9260faf089"/)
  assert.match(posts,/name="kind" value="posts"/)
  const replies=repliesMarkup([{id:uuid,body:'<b>test</b>'}])
  assert.match(replies,/name="kind" value="replies"/)
  assert.doesNotMatch(replies,/<b>test/)
  assert.match(discussionMarkup([]),/No published discussions/)
  assert.match(repliesMarkup([]),/No published replies/)
})
