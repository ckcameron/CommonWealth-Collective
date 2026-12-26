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

export function certificateDocument(row: {id:string;issued_at:Date|string;certification_statement:string;
  signer_name:string;signer_title:string}, image: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>CommonWealth Collective | Volunteer service</title>
<style>body{max-width:42rem;margin:6% auto;padding:2rem;font:17px/1.55 Georgia,serif;color:#142738}
h1{border-top:6px solid;padding-top:1rem;font:700 32px Arial,sans-serif}
img{display:block;width:180px;margin:2rem 0 0}footer{border-top:1px solid;margin-top:2rem;padding-top:1rem;font:14px/1.6 Arial,sans-serif}</style>
<main><b>COMMONWEALTH COLLECTIVE</b><h1>Monthly volunteer service certification</h1>
<p>${escape(row.certification_statement)}</p>
<p>This certificate is the organization’s legal attestation of the volunteer service recorded above.</p>
<img alt="Signature of the executive director" src="data:image/png;base64,${image}">
<strong>${escape(row.signer_name)}</strong><br>${escape(row.signer_title)}
<footer>Issued ${new Date(row.issued_at).toISOString().slice(0,10)} · Record ${escape(row.id)}<br>
Public officials may verify this record with CK Cameron at ck@commonwealthcollective.website.</footer></main></html>`
}

// Unsigned, non-verifiable demonstration: never embed the actual signature, a
// certificate identifier, proof, QR code, or link to an official status record.
export function certificatePreviewDocument(name:string, month:string, totalMinutes:number, sample:boolean) {
  const hours=Math.floor(totalMinutes/60), minutes=totalMinutes%60
  const label=sample?'SAMPLE — NOT VALID':'TEST ENVIRONMENT — NOT VALID'
  const claim=sample?'This example uses fictitious volunteer details and hours.':
    'This preview uses the reviewed activity records in the test environment only.'
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>CommonWealth Collective | ${label}</title>
<style>body{max-width:42rem;margin:6% auto;padding:2rem;font:17px/1.55 Georgia,serif;color:#142738}
h1{border-top:6px solid;padding-top:1rem;font:700 32px Arial,sans-serif}
.warning{background:#ffefc2;border:4px solid #862b13;padding:1rem;font:bold 22px Arial,sans-serif;color:#862b13}
footer{border-top:1px solid;margin-top:2rem;padding-top:1rem;font:14px/1.6 Arial,sans-serif}</style>
<main><div class="warning">${label} — NOT AN OFFICIAL CERTIFICATION</div>
<p><b>COMMONWEALTH COLLECTIVE</b></p><h1>Monthly volunteer service certification</h1>
<p><b>Illustrative statement:</b> CommonWealth Collective affirms that ${escape(name)} volunteered with the organization for ${hours} hour${hours===1?'':'s'} and ${minutes} minute${minutes===1?'':'s'} during ${escape(month)}, based on volunteer-attested activity records reviewed and maintained by the organization. Unreviewed or disputed time is excluded.</p>
<p>The Collective knows volunteers by the names they provide and attests to their identity as reported, not to an independently verified legal identity.</p>
<p>${claim} No recipient should rely on this demonstration as proof of hours, identity, or eligibility for any program.</p>
<p><strong>CK Cameron</strong><br>Founder and Executive Director<br><em>Signature intentionally omitted.</em></p>
<footer>${label} — no certificate number or cryptographic proof has been issued.</footer></main></html>`
}
