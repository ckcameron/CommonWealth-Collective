# API feature contract and database migration order

The API verifies Cognito access tokens on protected routes. Authenticated operations use transaction-local identity and database-derived roles. Only the explicitly allowlisted public GET/HEAD routes and health checks are anonymous. Public API mutations require acceptance of the current agreement (except the acceptance endpoint itself). Authorization is independent of frontend visibility.

- `GET /api/public/announcements` returns the five most recent published notices inside their publication windows.
- `GET /api/public/events` returns upcoming or ongoing published public events and a separate completed public archive.

- `GET /api/public/organizations` returns active directory entries without volunteer links or contact records.
- `GET /api/public/finance` returns reviewed, published financial totals and itemized records.
- `GET /api/public/meeting-archive`, `/:id`, and `/:id/recording` return published public archive data and, if available/authorized, an expiring recording URL.
- `GET /api/public/certificate-keys` and `/api/public/certificates/:id` expose verification material and limited status, not certificate documents or personal information. Status requires its explicit enablement.

## Member routes

| Method | Path | Purpose |
|---|---|---|
| GET / POST | `/api/agreements` | Read / explicitly accept current version, eligibility, and risk acknowledgments |
| GET | `/api/me` | Authenticated identity and roles |
| GET / PUT | `/api/profile` | Profile, private contact, qualifying ledger total, active policy |
| GET / POST | `/api/profile/media` | Owner-only metadata / reserve upload grant with exact file type, size and optional consent |
| POST | `/api/profile/media/:id/verify` | Verify staged object metadata, KMS encryption, file signature and immutable storage version |
| POST | `/api/profile/media/:id/download` | Short-lived owner-only signed preview of the verified version |
| POST | `/api/profile/media/:id/revoke` or `/delete` | Withdraw promotional consent; delete pinned object and retain owner-scoped consent history |
| GET / POST | `/api/activities` | List and create draft activity records |
| POST | `/api/activities/:activityId/attest` | Submit the exact participant declaration |
| GET | `/api/membership/policy` | Active approved policy, qualifying balance, latest application |
| POST | `/api/membership/applications` | Submit only when the currently approved ledger threshold is met |
| GET | `/api/organizations` | Active organizations and the caller's own links |
| PUT | `/api/organizations/:id` | Add a private volunteer association idempotently |
| GET / POST | `/api/forum` | Search, filter and paginate authorized skill offers, volunteer and organizational needs, and discussions; governance/development remain member-only |
| PUT | `/api/forum/:postId` | Author-only title/body edits or close/reopen of their visible structured listing |
| GET / POST | `/api/forum/:postId/replies` | Read and create paginated replies; closed exchanges and locked categories reject new replies |
| GET | `/api/events` | Authenticated published/completed event feed |

## Reviewer and manager routes

The default API surface and public Nginx return 404 for administrative routes. Only the isolated admin host sets `API_SURFACE=private`; role checks and network restrictions still apply.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/activity-review` | Attested activities with no current verification or an unresolved latest result |
| POST | `/api/admin/activities/:activityId/verify` | Record independent review; self-verification is rejected |
| POST | `/api/admin/membership-ledger` | Append a reasoned qualifying-time adjustment; source-linked positive entries cannot exceed latest verified minutes |
| GET | `/api/admin/members` | Member and private-contact directory for director/manager/admin roles |
| GET | `/api/admin/membership/applications` | Read application queue |
| POST | `/api/admin/events` | Create an event |
| POST | `/api/admin/announcements` | Create a scheduled/published announcement |
| POST | `/api/admin/meeting-notes` | Create audience-scoped meeting notes |
| POST | `/api/admin/web-conferences` | Create a conference with an HTTPS URL restricted to supported providers |
| PATCH | `/api/admin/forum/:kind/:id` | Manager/admin moderation of posts or replies |
| GET / POST/PATCH | `/api/admin/meeting-archive` and item paths | Publish/retract public meeting records; private recording upload/complete/discard/retrieval |
| GET / POST/PATCH | `/api/admin/finance` and item paths | Draft, review, publish and retract financial entries |
| GET / PATCH | `/api/admin/tickets` and `/api/admin/tickets/:ticketId` | Read and triage issue/task records |
| POST | `/api/admin/certifications/:month/:participantId` | Issue one immutable monthly certification only when the authorized signature key and SHA-256 digest are configured |

## Certification accounting

Certification totals are calculated from the latest independent verification record per activity. A confirmed activity contributes its verified minutes (or its full reported duration only when the verifier left verified minutes null); a partially confirmed activity contributes only its explicit verified minutes; disputed, unable-to-verify, and unreviewed activities contribute zero. Participant attestations, third-party acknowledgements, reviewer decisions, and the organizational monthly certification remain separate records.

The signature asset is not in the repository. Certificate issuance therefore remains disabled until the actual authorized signature asset is uploaded to private encrypted storage, its digest is validated, and the PDF-generation/signature pipeline is implemented and tested. The source renders itemized HTML, embeds the approved PNG only on the production/private gated issuance path, and signs the exact document with ML-DSA. The issued proof can be printed or saved as PDF; the generated artifact itself is signed HTML, not digitally signed PDF. See [private certification](private-certification.md).

## Migration order

Follow the [Aurora bootstrap order and role requirements](../database/aurora/README.md), including both 005 scripts. Always verify against a fresh, disposable database before applying changes to an existing system.

## Known gaps

The private admin SPA implements multiple administrative workflows in addition to dashboard and ticket management. The [feature model](volunteer-and-admin-features.md) distinguishes implemented source from remaining launch gates. The regional preview has provisioned test infrastructure and an applied migration chain; do not infer production readiness or this revision's live deployment from the preview. Availability scheduling, complete membership voting/decision recording, passkeys, official signed PDF, production regional failover and restore exercises remain incomplete. Role and ownership authorization must be exercised on a disposable database and against isolated deployment resources before release.

Activity entry accepts optional `certificate_beneficiary` (160 characters) and `certificate_description` (280 characters) for non-sensitive certificate labels. The monthly report omits private location and contact fields, uses a linked organization or “Not supplied” for missing beneficiary, and distinguishes certified and excluded minutes.
