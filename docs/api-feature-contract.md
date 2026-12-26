# API feature contract and database migration order

The API verifies Cognito access tokens on protected routes. Authenticated operations use transaction-local identity and database-derived roles. Only health checks and the three read-only public feeds below are anonymous.

- `GET /api/public/announcements` returns the five most recent published notices inside their publication windows.
- `GET /api/public/events` returns upcoming or ongoing published public events and a separate completed public archive.

- `GET /api/public/organizations` returns active directory entries without volunteer links or contact records.

## Member routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/me` | Authenticated identity and roles |
| GET / PUT | `/api/profile` | Profile, private contact, qualifying ledger total, active policy |
| GET / POST | `/api/activities` | List and create draft activity records |
| POST | `/api/activities/:activityId/attest` | Submit the exact participant declaration |
| GET | `/api/membership/policy` | Active approved policy, qualifying balance, latest application |
| POST | `/api/membership/applications` | Submit only when the currently approved ledger threshold is met |
| GET | `/api/organizations` | Active organizations and the caller's own links |
| PUT | `/api/organizations/:id` | Add a private volunteer association idempotently |
| GET / POST | `/api/forum` | Authenticated volunteers can discuss events, help needed, and skills offered; formal membership is required for governance/development categories |
| GET / POST | `/api/forum/:postId/replies` | Read and create replies to visible threads; locked categories reject new replies |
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
| GET / PATCH | `/api/admin/tickets` and `/api/admin/tickets/:ticketId` | Read and triage issue/task records |
| POST | `/api/admin/certifications/:month/:participantId` | Issue one immutable monthly certification only when the authorized signature key and SHA-256 digest are configured |

## Certification accounting

Certification totals are calculated from the latest independent verification record per activity. A confirmed activity contributes its verified minutes (or its full reported duration only when the verifier left verified minutes null); a partially confirmed activity contributes only its explicit verified minutes; disputed, unable-to-verify, and unreviewed activities contribute zero. Participant attestations, third-party acknowledgements, reviewer decisions, and the organizational monthly certification remain separate records.

The signature asset is not in the repository. Certificate issuance therefore remains disabled until the actual authorized signature asset is uploaded to private encrypted storage, its digest is validated, and the PDF-generation/signature pipeline is implemented and tested. The current issuance endpoint persists certification metadata; it does not yet render a signed PDF.

## Migration order

Follow the [Aurora bootstrap order and role requirements](../database/aurora/README.md), including both 005 scripts. Always verify against a fresh, disposable database before applying changes to an existing system.

## Known gaps

The private admin SPA currently exposes only the dashboard and ticket workflow, not every endpoint above. Media upload/download and private object storage, availability scheduling, complete application voting/decision recording, PDF rendering, passkeys, production ALB/WAF/Route 53, VPN deployment, ECS services, independent twice-daily backup/archive, and AZ/regional failover exercises remain incomplete. No AWS resources have been deployed and no Aurora migration has been applied or integration-tested.

Activity entry accepts optional `certificate_beneficiary` (160 characters) and `certificate_description` (280 characters) for non-sensitive certificate labels. The monthly report omits private location and contact fields, uses a linked organization or “Not supplied” for missing beneficiary, and distinguishes certified and excluded minutes.
