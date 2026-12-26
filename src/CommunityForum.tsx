import { useEffect, useState, type FormEvent } from 'react'
import { api, type Session } from './lib/api'
import './CommunityForum.css'
import {ForumAuthor} from './ForumProfileCard'
type Category = { id: string; slug: string; name: string }
type Post = {
  id: string
  category_id: string
  title: string
  body: string
  created_at: string
  exchange_kind: string
  organization_label: string | null
  organization_id: string | null
  skill_role: string | null
  location_label: string | null
  activity_date: string | null
  closed_at: string | null
  owned: boolean
}
type Feed = {
  categories: Category[]
  posts: Post[]
  hasMore: boolean
  organizations: { id: string; name: string }[]
}
const kinds = {
  discussion: 'Discussion',
  skill_offer: 'Offer a skill',
  volunteer_need: 'Need volunteers',
  organization_need: 'Organization seeks volunteers / skills',
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Request failed.'
const value = (f: FormData, name: string) => String(f.get(name) ?? '').trim()
function Exchange({ session }: { session: Session }) {
  // Request identity is supplied by the parent after MFA/agreements.
  // The API—not the presentation filters—enforces forum permissions.
  const [feed, setFeed] = useState<Feed | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState(''),
    [search, setSearch] = useState(''),
    [kind, setKind] = useState(''),
    [category, setCategory] = useState(''),
    [openOnly, setOpenOnly] = useState(false),
    [page, setPage] = useState(1)
  const [compose, setCompose] = useState(false),
    [type, setType] = useState('discussion'),
    [org, setOrg] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    setLoading(true)
    setLoadError('')
    const params = new URLSearchParams({
      page: String(page),
      q: query,
      kind,
      category,
      open: String(openOnly),
    })
    api<Feed>(session, '/api/forum?' + params.toString())
      .then((r) => {
        if (current) setFeed(r)
      })
      .catch((e) => {
        if (current) setLoadError(message(e))
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [session, query, kind, category, openOnly, page, revision])
  const categories = feed?.categories ?? [],
    topic = categories.find(
      (c) =>
        c.slug === (type === 'skill_offer' ? 'skills-offered' : 'help-needed'),
    )
  const reload = () => setRevision((r) => r + 1)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const form = e.currentTarget,
      f = new FormData(form)
    try {
      await api(session, '/api/forum', 'POST', {
        category_id: type === 'discussion' ? value(f, 'category') : topic?.id,
        title: value(f, 'title'),
        body: value(f, 'body'),
        exchange_kind: type,
        skill_role: value(f, 'skill_role'),
        location_label: value(f, 'location_label'),
        activity_date: value(f, 'activity_date'),
        organization_id: org,
        organization_label: value(f, 'organization_label'),
      })
      form.reset()
      setType('discussion')
      setOrg('')
      setCompose(false)
      setPage(1)
      reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const filter = (change: () => void) => {
    change()
    setPage(1)
  }
  return (
    <>
      <form
        className="exchange-filters"
        onSubmit={(e) => {
          e.preventDefault()
          filter(() => setQuery(search.trim()))
        }}
      >
        <label>
          Search by skills, needs, organization or location
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={120}
          />
        </label>
        <button type="submit">SEARCH</button>
        <details className="exchange-advanced">
          <summary>MORE FILTERS</summary>
          <label>
            Post type
            <select
              value={kind}
              onChange={(e) => filter(() => setKind(e.target.value))}
            >
              <option value="">All posts</option>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Topic
            <select
              value={category}
              onChange={(e) => filter(() => setCategory(e.target.value))}
            >
              <option value="">All accessible topics</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="exchange-check">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => filter(() => setOpenOnly(e.target.checked))}
            />{' '}
            Hide closed exchanges
          </label>
        </details>
      </form>
      <button
        type="button"
        className="account-submit"
        aria-expanded={compose}
        onClick={() => setCompose((v) => !v)}
      >
        {compose ? 'CLOSE COMPOSER' : 'POST A SKILL, NEED OR DISCUSSION'}
      </button>
      {compose && (
        <form className="workspace-card exchange-compose" onSubmit={submit}>
          <label>
            Post type
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value)
                setOrg('')
              }}
            >
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {type === 'discussion' ? (
            <label>
              Topic
              <select name="category" required>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <p>Topic: {topic?.name ?? 'Unavailable'}</p>
              <label>
                Skill or volunteer role
                <input name="skill_role" maxLength={160} required />
              </label>
              <label>
                General location / remote (optional)
                <input
                  name="location_label"
                  maxLength={160}
                  placeholder="Neighborhood or remote; no private address"
                />
              </label>
              <label>
                Activity date (optional)
                <input type="date" name="activity_date" />
              </label>
            </>
          )}
          {type === 'organization_need' && (
            <>
              <label>
                Linked organization (self-reported affiliation, not verified)
                <select value={org} onChange={(e) => setOrg(e.target.value)}>
                  <option value="">Enter organization name</option>
                  {feed?.organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              {!org && (
                <label>
                  Organization name (self-reported)
                  <input name="organization_label" maxLength={200} required />
                </label>
              )}
            </>
          )}
          <label>
            Title
            <input name="title" maxLength={180} required />
          </label>
          <label>
            Description
            <textarea name="body" maxLength={12000} required />
          </label>
          <p>
            Use replies to coordinate. Do not post private contact details,
            residential addresses or sensitive volunteer information.
            Organizational affiliation is self-reported and not verified.
          </p>
          <button
            disabled={
              busy || !categories.length || (type !== 'discussion' && !topic)
            }
            className="account-submit"
          >
            POST
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {loadError && (
        <p role="alert">
          {loadError} <button onClick={reload}>Try again</button>
        </p>
      )}
      {loading && <p role="status">Loading exchanges…</p>}
      {feed && !loading && !loadError && !feed.posts.length && (
        <p>No matching discussions or exchanges.</p>
      )}
      {feed && !loading && !loadError && (
        <div className="exchange-feed">
          {feed.posts.map((post) => (
            <Thread
              key={post.id}
              session={session}
              post={post}
              category={
                categories.find((c) => c.id === post.category_id)?.name ??
                'Discussion'
              }
              reload={reload}
            />
          ))}
        </div>
      )}
      {feed && !loadError && (
        <nav className="exchange-pagination" aria-label="Forum pages">
          <button
            disabled={loading || page === 1}
            onClick={() => setPage((v) => v - 1)}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            disabled={loading || !feed.hasMore}
            onClick={() => setPage((v) => v + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </>
  )
}
function Thread({
  session,
  post,
  category,
  reload,
}: {
  session: Session
  post: Post
  category: string
  reload: () => void
}) {
  const [expanded, setExpanded] = useState(false),
    [editing, setEditing] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const path = '/api/forum/' + encodeURIComponent(post.id)
  async function update(body: object) {
    setBusy(true)
    setError('')
    try {
      await api(session, path, 'PUT', body)
      setEditing(false)
      reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="workspace-card exchange-thread">
      <p className="exchange-badge">
        {kinds[post.exchange_kind as keyof typeof kinds] ?? 'Discussion'} ·{' '}
        {category}
        {post.closed_at ? ' · CLOSED' : ''}
      </p>
      <h3>{post.title}</h3>
      {post.skill_role && (
        <p>
          <strong>{post.skill_role}</strong>
          {post.location_label ? ' · ' + post.location_label : ''}
          {post.activity_date ? ' · ' + post.activity_date : ''}
        </p>
      )}
      {post.organization_label && (
        <p>
          Organization: {post.organization_label} (self-reported, not verified)
        </p>
      )}
      {expanded ? (
        <p className="exchange-body">{post.body}</p>
      ) : (
        <p className="exchange-excerpt">
          {post.body.slice(0, 140)}
          {post.body.length > 140 ? '…' : ''}
        </p>
      )}
      <small>{new Date(post.created_at).toLocaleString()}</small>
      <ForumAuthor session={session} path={path+'/author-profile'}/>
      <div className="exchange-actions">
        <button aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Close discussion' : 'Open discussion and replies'}
        </button>
        {expanded && post.owned && (
          <>
            <button disabled={busy} onClick={() => setEditing((v) => !v)}>
              {editing ? 'Cancel edit' : 'Edit title / description'}
            </button>
            {post.exchange_kind !== 'discussion' && (
              <button
                disabled={busy}
                onClick={() => void update({ closed: !post.closed_at })}
              >
                {post.closed_at ? 'Reopen exchange' : 'Close exchange'}
              </button>
            )}
          </>
        )}
      </div>
      {expanded && editing && (
        <form
          className="exchange-compose"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            void update({ title: value(f, 'title'), body: value(f, 'body') })
          }}
        >
          <label>
            Title
            <input
              name="title"
              defaultValue={post.title}
              required
              maxLength={180}
            />
          </label>
          <label>
            Description
            <textarea
              name="body"
              defaultValue={post.body}
              required
              maxLength={12000}
            />
          </label>
          <button disabled={busy}>Save edit</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {expanded && (
        <Replies
          session={session}
          path={path + '/replies'}
          closed={!!post.closed_at}
        />
      )}
    </article>
  )
}
function Replies({
  session,
  path,
  closed,
}: {
  session: Session
  path: string
  closed: boolean
}) {
  const [page, setPage] = useState(1),
    [data, setData] = useState<{
      replies: { id: string; body: string; created_at: string }[]
      hasMore: boolean
    } | null>(null),
    [rev, setRev] = useState(0),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setError('')
    setData(null)
    api<typeof data>(session, path + '?page=' + page)
      .then((r) => {
        if (live) setData(r)
      })
      .catch((e) => {
        if (live) setError(message(e))
      })
    return () => {
      live = false
    }
  }, [session, path, page, rev])
  return (
    <div className="exchange-replies">
      {error && <p role="alert">{error}</p>}
      {data?.replies.map((r) => (
        <article key={r.id}>
          <p>{r.body}</p>
          <small>{new Date(r.created_at).toLocaleString()}</small>
          <ForumAuthor session={session} path={path.replace(/\/replies$/,'/author-profile')+'?reply='+encodeURIComponent(r.id)}/>
        </article>
      ))}
      {data && (
        <nav aria-label="Reply pages">
          <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>Page {page}</span>
          <button
            disabled={!data.hasMore}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </nav>
      )}
      {closed ? (
        <p>This exchange is closed.</p>
      ) : (
        <form
          className="exchange-compose"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            setBusy(true)
            setError('')
            try {
              await api(session, path, 'POST', {
                body: value(new FormData(form), 'reply'),
              })
              form.reset()
              setRev((v) => v + 1)
            } catch (e) {
              setError(message(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          <label>
            Reply
            <textarea name="reply" maxLength={8000} required />
          </label>
          <button disabled={busy}>Post reply</button>
        </form>
      )}
    </div>
  )
}
export function CommunityForum({ session }: { session: Session | null }) {
  return (
    <main className="workspace-page exchange">
      <h1>COMMUNITY EXCHANGE / COMMON ROOM</h1>
      <p>
        Share skills, seek volunteers, post organizational needs, and discuss
        community events. Formal member-only governance topics remain
        restricted.
      </p>
      {session ? (
        <Exchange key={session.sub} session={session} />
      ) : (
        <p>
          Sign in to participate in community discussions.{' '}
          <a href="/account">Sign in</a> or{' '}
          <a href="/signup">create an account</a>.
        </p>
      )}
    </main>
  )
}
