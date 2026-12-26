import { useState, type FormEvent } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { api, type Session } from './lib/api'

type CertificateResponse = { document: string; kind: 'sample' | 'test' | 'issued' }

function downloadDocument(documentHtml: string, filename: string) {
  const url = URL.createObjectURL(new Blob([documentHtml], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  // Download only; don't execute server-returned HTML in the app origin.
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function VolunteerCertificates({ session }: { session: Session }) {
  const testEnvironment = import.meta.env.VITE_DEPLOYMENT_ENVIRONMENT === 'test'
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function download(sample: boolean) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const data = await api<CertificateResponse>(session,
        '/api/certifications/' + (sample ? 'example' : encodeURIComponent(month)))
      downloadDocument(data.document, 'CommonWealth-' + (sample ? 'SAMPLE-NOT-VALID' :
        (data.kind === 'test' ? 'TEST-NOT-VALID-' : '') + month) + '.html')
      setMessage('Downloaded. Open the HTML file locally and print or save to PDF if needed.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Certificate download failed.')
    } finally { setBusy(false) }
  }
  function submit(event: FormEvent) { event.preventDefault(); void download(false) }
  return <section className="workspace-card">
    <h2>MONTHLY CERTIFICATION LETTERS</h2>
    <p>{testEnvironment
      ? 'Generate an unsigned, invalid test letter from your reviewed dummy hours. This does not issue an official certificate.'
      : 'Download your monthly certification after a manager has reviewed your hours and issued the official letter.'}</p>
    <form className="workspace-form" onSubmit={submit}>
      <label>REPORTING MONTH (UTC)<input type="month" required value={month} onChange={e => setMonth(e.target.value)}/></label>
      <button className="account-submit" disabled={busy}>{testEnvironment ? 'GENERATE TEST LETTER' : 'DOWNLOAD ISSUED LETTER'} <ArrowUpRight size={15}/></button>
    </form>
    <p>See a fictitious example, even if you have no recorded hours.</p>
    <button type="button" className="account-submit" disabled={busy} onClick={() => void download(true)}>DOWNLOAD SAMPLE — NOT VALID <ArrowUpRight size={15}/></button>
    {message && <p role="status" className="account-message">{message}</p>}
  </section>
}
