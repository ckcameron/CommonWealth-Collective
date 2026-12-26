import type { PoolClient } from 'pg'
import { participantDeclaration } from './security.js'

export type CertificateEvent = {
  activity_id:string, title:string, description:string, beneficiary:string,
  started_at:string, ended_at:string, reported_minutes:number,
  reviewed_minutes:number, review_status:string, category:string,
  participant_attested_at:string|null, participant_legal_attestation:string|null
}

// Certificate text is intentionally separate from addresses, private contact
// fields, notes and credentials. Limit legacy activity summaries and fail closed
// on recognizable sensitive patterns: contributors must use non-identifying
// summaries, and reviewers must ensure remaining free text is fit for sharing.
export function safeCertificateText(value:unknown,max:number,fallback:string):string {
  if(typeof value!=='string')return fallback
  const s=value.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim()
  if(!s)return fallback
  if(/@|https?:\/\/|www\.|\b(?:password|passcode|token|api[-_ ]?key|authorization|credential|secret|bearer|private key)\b|\b\d{1,6}\s+[\w .'-]{1,60}\s(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way|place|pl)\b|\b(?:[A-Za-z0-9_-]{30,})\b/i.test(s)
    || /(?:\+?\d[\s().-]*){7,}/.test(s))return 'Details omitted for privacy'
  return s.length>max?s.slice(0,max-1).trimEnd()+'…':s
}
type EventRow={id:string,title:string,description:string,certificate_description:string|null,
  certificate_beneficiary:string|null,organization_name:string|null,started_at:Date|string,ended_at:Date|string,
  duration_minutes:number,category:string,record_status:string,participant_attested_at:Date|string|null,
  participant_legal_attestation:string|null,outcome:string|null,verified_minutes:number|null}

function trackedEvent(row:EventRow):CertificateEvent {
  const attested=row.record_status==='submitted' && row.participant_attested_at!==null &&
    row.participant_legal_attestation===participantDeclaration
  let review_status='Unreviewed — excluded'
  let reviewed_minutes=0
  if(row.record_status==='withdrawn')review_status='Withdrawn — excluded'
  else if(!attested)review_status='Not participant-attested — excluded'
  else if(row.outcome==='disputed')review_status='Disputed — excluded'
  else if(row.outcome==='unable_to_verify')review_status='Unable to verify — excluded'
  else if(row.outcome==='confirmed'||row.outcome==='partially_confirmed'){
    const proposed=row.verified_minutes ?? (row.outcome==='confirmed'?row.duration_minutes:0)
    if(Number.isInteger(proposed)&&proposed>0&&proposed<=row.duration_minutes&&
      (row.outcome==='confirmed'?proposed===row.duration_minutes:proposed<row.duration_minutes)){
      reviewed_minutes=proposed
      review_status=row.outcome==='confirmed'?'Confirmed':'Partially confirmed'
    } else review_status='Invalid or zero reviewed duration — excluded'
  }
  return {activity_id:row.id,title:safeCertificateText(row.title,120,'Volunteer activity'),
    description:safeCertificateText(row.certificate_description??row.description,280,'Activity description not supplied'),
    beneficiary:safeCertificateText(row.certificate_beneficiary??row.organization_name,160,'Not supplied'),
    started_at:new Date(row.started_at).toISOString(),ended_at:new Date(row.ended_at).toISOString(),
    reported_minutes:row.duration_minutes,reviewed_minutes,review_status,category:row.category,
    participant_attested_at:attested?new Date(row.participant_attested_at!).toISOString():null,
    participant_legal_attestation:attested?row.participant_legal_attestation:null}
}

export async function monthlyCertificateLedger(c:PoolClient,participantId:string,monthStart:string) {
  const user=await c.query<{display_name:string}>('SELECT display_name FROM public.app_users WHERE id=$1',[participantId])
  const account=user.rows[0]
  if(!account)return null
  // Month assignment is the start timestamp in UTC, consistent with the
  // existing certificate period. RLS and explicit participant filter apply.
  const rows=await c.query<EventRow>(`
    SELECT a.id,a.title,a.description,a.certificate_description,a.certificate_beneficiary,
      o.name AS organization_name,a.started_at,a.ended_at,a.duration_minutes,a.category,a.record_status,
      a.participant_attested_at,a.participant_legal_attestation,v.outcome,v.verified_minutes
    FROM public.activities a LEFT JOIN public.organizations o ON o.id=a.organization_id
    LEFT JOIN LATERAL (SELECT outcome,verified_minutes FROM public.activity_verifications
      WHERE activity_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1) v ON true
    WHERE a.participant_id=$1 AND a.started_at >= ($2::date::timestamp AT TIME ZONE 'UTC')
      AND a.started_at < (($2::date+interval '1 month') AT TIME ZONE 'UTC') ORDER BY a.started_at,a.id
  `,[participantId,monthStart])
  const activity_snapshot=rows.rows.map(trackedEvent)
  const reviewed=activity_snapshot.filter(a=>a.reviewed_minutes>0)
  return {display_name:account.display_name,activity_snapshot,activity_count:reviewed.length,
    total_minutes:reviewed.reduce((sum,a)=>sum+a.reviewed_minutes,0),
    last_participant_attested_at:reviewed.reduce<string|null>((max,a)=>
      a.participant_attested_at && (!max||a.participant_attested_at>max)?a.participant_attested_at:max,null)}
}

export const sampleCertificateEvents:CertificateEvent[]=[
  ['2026-01-05T17:00:00Z','2026-01-05T20:00:00Z','Food distribution','Sorted supplies and assembled meal boxes','Neighborhood mutual aid pantry',180,180,'Confirmed'],
  ['2026-01-12T18:00:00Z','2026-01-12T22:00:00Z','Community cleanup','Collected litter and sorted recyclables','Local park volunteers',240,240,'Confirmed'],
  ['2026-01-20T16:00:00Z','2026-01-20T21:00:00Z','Skills workshop','Prepared lesson materials and helped attendees','Community learners',300,240,'Partially confirmed'],
  ['2026-01-25T19:00:00Z','2026-01-25T20:30:00Z','Volunteer orientation','Facilitated the welcome session','CommonWealth Collective',90,90,'Confirmed'],
  ['2026-01-27T19:00:00Z','2026-01-27T20:00:00Z','Planning session','Outlined supplies for a future event','Community project team',60,0,'Unreviewed — excluded'],
].map(([started_at,ended_at,title,description,beneficiary,reported_minutes,reviewed_minutes,review_status],i)=>({
  activity_id:'sample-'+i,started_at:String(started_at),ended_at:String(ended_at),title:String(title),
  description:String(description),beneficiary:String(beneficiary),reported_minutes:Number(reported_minutes),
  reviewed_minutes:Number(reviewed_minutes),review_status:String(review_status),category:'community_action',
  participant_attested_at:null,participant_legal_attestation:null
}))
