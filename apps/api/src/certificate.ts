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
