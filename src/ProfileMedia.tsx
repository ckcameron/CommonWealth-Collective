import { useEffect, useState, type FormEvent } from 'react'
import { api, type Session } from './lib/api'
import './ProfileMedia.css'
type Media = {
  id: string
  content_type: string
  size_bytes: number
  verified_at: string | null
  consent_at: string | null
  consent_revoked_at: string | null
}
const synthetic = import.meta.env.VITE_DEPLOYMENT_ENVIRONMENT === 'test'
// The preview currently uses an isolated Oregon S3 bucket. Fail closed if a
// returned grant points elsewhere; never send a selected volunteer file to an
// arbitrary external destination or put a bearer token in an object request.
function mediaUrl(raw: string) {
  const u = new URL(raw)
  if (u.protocol !== 'https:' || u.username || u.password || u.port ||
      !/^[a-z0-9-]+\.s3\.us-west-2\.amazonaws\.com$/.test(u.hostname)) {
    throw new Error('Invalid private media destination.')
  }
  return u.href
}

export function ProfileMedia({ session }: { session: Session }) {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<{ enabled: boolean; media: Media[] } | null>(
      null,
    ),
    [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false),
    [previews, setPreviews] = useState<Record<string, string>>({})
  // Keep the gallery intentionally short on phones; all items remain
  // reachable using pagination rather than cropping or an inner scroll pane.
  const pageSize = 4
  const pages = Math.max(1, Math.ceil((data?.media.length ?? 0) / pageSize))
  const shownPage = Math.min(page, pages)
  async function load() {
    setData(await api(session, '/api/profile/media'))
  }

  useEffect(() => {
    let live = true
    api<{ enabled: boolean; media: Media[] }>(session, '/api/profile/media')
      .then((d) => {
        if (live) setData(d)
      })
      .catch(() => {
        if (live) setStatus('Could not load your private media.')
      })
    return () => {
      live = false
    }
  }, [session])
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget,
      fields = new FormData(form),
      file = fields.get('media')
    if (!(file instanceof File) || !file.size) return
    setBusy(true)
    setStatus('')
    try {
      // Upload directly to the narrowly scoped storage grant. Authentication
      // remains same-origin; no Cognito bearer token is sent to S3.
      const grant = await api<{
        id: string
        url: string
        fields: Record<string, string>
      }>(session, '/api/profile/media', 'POST', {
        content_type: file.type,
        size_bytes: file.size,
        consent: fields.get('consent') === 'on',
        consent_version: 'profile-media-promotion-v1',
        synthetic: fields.get('synthetic') === 'on',
      })
      const body = new FormData()
      Object.entries(grant.fields).forEach(([k, v]) => body.append(k, v))
      body.append('file', file)
      const response = await fetch(mediaUrl(grant.url), {
        method: 'POST',
        body,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw Error('Upload failed.')
      // The upload is not ready for preview until the server verifies and pins
      // its version. Consent is recorded separately from public visibility.
      await api(session, '/api/profile/media/' + encodeURIComponent(grant.id) + '/verify', 'POST')
      form.reset()
      setPage(1)
      setStatus('Media uploaded privately.')
      await load()
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Upload failed.')
      try {
        await load()
      } catch {
        /* retain visible error */
      }
    } finally {
      setBusy(false)
    }
  }
  async function action(
    id: string,
    verb: 'download' | 'revoke' | 'delete' | 'verify',
  ) {
    if (busy) return
    if (
      verb === 'delete' &&
      !window.confirm('Delete this media and revoke its permission?')
    )
      return
    setBusy(true)
    setStatus('')
    try {
      if (verb === 'download') {
        const result = await api<{ url: string; expiresIn: number }>(
          session,
          '/api/profile/media/' + encodeURIComponent(id) + '/download',
          'POST',
        )
        setPreviews((p) => ({ ...p, [id]: mediaUrl(result.url) }))
      } else {
        await api(session, '/api/profile/media/' + encodeURIComponent(id) + '/' + verb, 'POST')
        setPreviews((p) => {
          const n = { ...p }
          delete n[id]
          return n
        })
        await load()
        setStatus(
          verb === 'revoke'
            ? 'Promotional permission revoked.'
            : verb === 'delete'
              ? 'Media deleted.'
              : 'Upload verified.',
        )
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="workspace-card profile-media">
      <h2>YOUR MEDIA</h2>
      <p>
        Images and videos are private by default. Giving promotional permission
        does not publish anything. Only submit material you own or have
        authority to share, with consent of identifiable others. Withdrawing
        permission prevents future use, not retrieval of already distributed
        copies. Previously issued preview links can remain valid for up to 60
        seconds.
      </p>
      {status && <p role="status">{status}</p>}
      {data?.enabled ? (
        <>
          <form className="workspace-form" onSubmit={upload}>
            <label>
              IMAGE OR VIDEO
              <input
                type="file"
                name="media"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                required
              />
            </label>
            <small>
              JPEG, PNG, WebP up to 10 MiB; MP4 or WebM up to 100 MiB. 20 files
              / 500 MiB total.
            </small>
            <label className="media-consent">
              <input type="checkbox" name="consent" /> I grant CommonWealth
              Collective permission to use this specific media for its website
              and promotional purposes. Optional; I can withdraw permission for
              future use.
            </label>
            {synthetic && (
              <label className="media-consent">
                <input type="checkbox" name="synthetic" required /> This is
                synthetic test content, not real volunteer information.
              </label>
            )}
            <button className="account-submit" disabled={busy}>
              UPLOAD PRIVATELY
            </button>
          </form>
          <div className="media-grid">
            {data.media
              .slice((shownPage - 1) * pageSize, shownPage * pageSize)
              .map((m) => (
                <article className="media-card" key={m.id}>
                  {previews[m.id] ? (
                    m.content_type.startsWith('image/') ? (
                      <img alt="Your uploaded media" src={previews[m.id]} />
                    ) : (
                      <video controls preload="metadata" src={previews[m.id]} />
                    )
                  ) : (
                    <div className="media-placeholder">
                      {m.content_type.startsWith('image/') ? 'IMAGE' : 'VIDEO'}
                    </div>
                  )}
                  <p>
                    {m.content_type} · {(m.size_bytes / 1048576).toFixed(2)} MiB
                  </p>
                  <p>
                    {m.consent_at && !m.consent_revoked_at
                      ? 'Promotional permission granted on ' +
                        new Date(m.consent_at).toLocaleDateString()
                      : m.consent_revoked_at
                        ? 'Permission withdrawn'
                        : 'Private / no promotional permission'}
                  </p>
                  <div className="media-actions">
                    {m.verified_at ? (
                      <button
                        disabled={busy}
                        onClick={() => action(m.id, 'download')}
                      >
                        Preview / refresh
                      </button>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() => action(m.id, 'verify')}
                      >
                        Verify upload
                      </button>
                    )}
                    {m.consent_at && !m.consent_revoked_at && (
                      <button
                        disabled={busy}
                        onClick={() => action(m.id, 'revoke')}
                      >
                        Withdraw permission
                      </button>
                    )}
                    <button
                      disabled={busy}
                      onClick={() => action(m.id, 'delete')}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
          </div>
          {pages > 1 && (
            <nav className="media-actions" aria-label="Media pages">
              <button
                type="button"
                disabled={shownPage === 1}
                onClick={() => setPage(shownPage - 1)}
              >
                Previous
              </button>
              <span>
                Page {shownPage} / {pages}
              </span>
              <button
                type="button"
                disabled={shownPage === pages}
                onClick={() => setPage(shownPage + 1)}
              >
                Next
              </button>
            </nav>
          )}
          {!data.media.length && <p>No uploads yet.</p>}
        </>
      ) : data ? (
        <p>Private media storage is not configured for this environment.</p>
      ) : (
        <p>Loading media…</p>
      )}
    </section>
  )
}
