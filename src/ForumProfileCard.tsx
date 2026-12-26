import {useState} from 'react'
import {api,type Session} from './lib/api'
import './ForumProfileCard.css'
export type ForumCard={display_name:string;biography:string|null;interests:string[];skills_offered:string[]}
export function ForumProfileCard({profile}:{profile:ForumCard}){
 return <div className="forum-profile-card">
  <strong>{profile.display_name}</strong><small>Self-reported volunteer profile</small>
  {profile.biography&&<p className="forum-profile-bio">{profile.biography}</p>}
  {profile.skills_offered.length>0&&<><b>Skills offered</b><ul>{profile.skills_offered.map((v,i)=><li key={i}>{v}</li>)}</ul></>}
  {profile.interests.length>0&&<><b>Interests</b><ul>{profile.interests.map((v,i)=><li key={i}>{v}</li>)}</ul></>}
  <small>Use forum replies to connect. Private contact details and media are never included.</small>
 </div>
}
export function ForumAuthor({session,path}:{session:Session;path:string}){
 const [profile,setProfile]=useState<ForumCard|null>(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('')
 async function toggle(){
  if(open){setOpen(false);setProfile(null);return}
  setBusy(true);setStatus('');setOpen(true)
  try{setProfile((await api<{profile:ForumCard}>(session,path)).profile)}
  catch(e){setStatus(e instanceof Error?e.message:'Profile unavailable.')}
  finally{setBusy(false)}
 }
 return <div className="forum-author"><button type="button" className="account-switch" aria-expanded={open} disabled={busy} onClick={()=>void toggle()}>{open?'Close author profile':'View author profile'}</button>
 {open&&(busy?<p role="status">Loading profile…</p>:profile?<ForumProfileCard profile={profile}/>:<p role="status">{status}</p>)}</div>
}
