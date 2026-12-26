import type { CertificateEvent } from './certificate-ledger.js'
import { letterheadCss, letterheadMarkup } from './letterhead.js'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

// The path is supplied by the private host, never by a request or database key.
export async function signatureImage(path: string | undefined, digest: string): Promise<string | null> {
  if (!path || !/^[a-f0-9]{64}$/.test(digest)) return null
  try {
    const bytes = await readFile(path)
    if (bytes.length > 1_048_576 || bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' ||
        createHash('sha256').update(bytes).digest('hex') !== digest) return null
    return bytes.toString('base64')
  } catch { return null }
}

function escape(value: string) {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
}

function durationText(minutes:number) {
  return Math.floor(minutes/60)+'h '+minutes%60+'m'
}
function timeText(timestamp:string) {
  return new Date(timestamp).toISOString().slice(0,16).replace('T',' ')+' UTC'
}
function ledgerMarkup(events:CertificateEvent[]) {
  const section=(label:string,rows:CertificateEvent[])=>rows.length?`<section class="ledger"><h2>${label}</h2>
  <table><thead><tr><th scope="col">When (UTC)</th><th scope="col">Activity / beneficiary</th><th scope="col">Reported</th><th scope="col">Reviewed</th><th scope="col">Review status</th></tr></thead><tbody>${rows.map(a=>`<tr>
  <td>${escape(timeText(a.started_at))}<br>to ${escape(timeText(a.ended_at))}</td>
  <td><strong>${escape(a.title)}</strong><br>${escape(a.description)}<br><em>For: ${escape(a.beneficiary)}</em></td>
  <td>${durationText(a.reported_minutes)}</td><td>${durationText(a.reviewed_minutes)}</td><td>${escape(a.review_status)}</td></tr>`).join('')}</tbody></table></section>`:''
  return section('Certified activity breakdown',events.filter(a=>a.reviewed_minutes>0))+
    section('Other logged events — not certified',events.filter(a=>a.reviewed_minutes===0))+
    '<p class="ledger-note">The certified total includes only the reviewed minutes in the first table. Partially confirmed entries count only their reviewed portion. Activities are assigned to the month by start date (UTC); descriptions and beneficiaries are reported activity labels, not private contact or location details.</p>'
}

export function certificateDocument(row: {id:string;issued_at:Date|string;certification_statement:string;
  signer_name:string;signer_title:string;activity_snapshot?:CertificateEvent[]}, image: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'">
<title>CommonWealth Collective | Volunteer service</title>
<style>${letterheadCss}</style>
<main>${letterheadMarkup}<h1>Monthly volunteer service certification</h1>
<p>${escape(row.certification_statement)}</p>
<p>This certificate is the organization’s legal attestation of the positively reviewed volunteer service.</p>
${row.activity_snapshot?ledgerMarkup(row.activity_snapshot):''}
<img alt="Signature of the executive director" src="data:image/png;base64,${image}">
<strong>${escape(row.signer_name)}</strong><br>${escape(row.signer_title)}
<footer>Issued ${new Date(row.issued_at).toISOString().slice(0,10)} · Record ${escape(row.id)}<br>
Public officials may verify this record with CK Cameron at ck@commonwealthcollective.website or +1 (213) 875-1186.</footer></main></html>`
}

// Unsigned, non-verifiable demonstration: never embed the actual signature, a
// certificate identifier, proof, QR code, or link to an official status record.
export function certificatePreviewDocument(name:string, month:string, totalMinutes:number, sample:boolean, events:CertificateEvent[]=[]) {
  const hours=Math.floor(totalMinutes/60), minutes=totalMinutes%60
  const label=sample?'SAMPLE — NOT VALID':'TEST ENVIRONMENT — NOT VALID'
  const claim=sample?'This example uses fictitious volunteer details and hours.':
    'This preview uses the reviewed activity records in the test environment only.'
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<title>CommonWealth Collective | ${label}</title>
<style>${letterheadCss}</style>
<main>${letterheadMarkup}<div class="warning">${label} — NOT AN OFFICIAL CERTIFICATION</div>
<h1>Monthly volunteer service certification</h1>
<p><b>Illustrative statement:</b> CommonWealth Collective affirms that ${escape(name)} volunteered with the organization for ${hours} hour${hours===1?'':'s'} and ${minutes} minute${minutes===1?'':'s'} during ${escape(month)}, based on volunteer-attested activity records reviewed and maintained by the organization. Unreviewed or disputed time is excluded.</p>
${ledgerMarkup(events)}
<p>${claim} No recipient should rely on this demonstration as proof of hours or eligibility for any program.</p>
<p><strong>CK Cameron</strong><br>Founder and Executive Director<br><em>Signature intentionally omitted.</em></p>
<footer>${label} — no certificate number or cryptographic proof has been issued.</footer></main></html>`
}
