# API feature contract and database migration order

The Fastify service validates Cognito access tokens before all routes except health and explicitly allowlisted anonymous public reads. Each request is mapped to an internal user and runs in a transaction with transaction-local `app.cognito_sub`, `app.user_id`, and role context. Aurora RLS remains an independent authorization boundary.

## Member routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/me` | Authenticated identity and roles |
| GET / PUT | `/api/profile` | Profile, private contact, qualifying ledger total, active policy |
| GET / POST | `/api/activities` | List and create drafts, or atomically create an affirmed completed activity |
| POST | `/api/activities/:activityId/attest` | Submit the exact participant declaration |
| GET | `/api/membership/policy` | Active approved policy, qualifying balance, latest application |
| POST | `/api/membership/applications` | Submit only when the currently approved ledger threshold is met |
| GET | `/api/identity/status` | Current account’s stored identity verification status |
| GET / POST | `/api/organizations` | Active organization directory and private volunteer affiliations |
| GET / POST | `/api/forum` | Read authorized categories/discussions and create posts |
| GET / POST | `/api/forum/:postId/replies` | Read and create member replies |
| GET | `/api/events` | Authenticated published/completed event feed |

## Anonymous public reads
Only GET/HEAD on `/api/public/announcements`, `/api/public/events` and `/api/public/organizations` bypass authentication. They run in anonymous read-only transactions with explicit published/active filters. Member records, contacts and forums are not exposed.

## Reviewer and manager routes
The public Nginx edge and the default API surface reject these routes with 404. Only the private admin host sets `API_SURFACE=private`. This is defense in depth, not a substitute for security groups, VPN, and role checks.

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

Apply with the dedicated migration principal, not the runtime API role:

1. `000_roles.sql`
2. `001_schema.sql`
3. `002_authorization.sql`
4. `003_cognito_identity_mapping.sql`
5. `004_policy_and_audit_hardening.sql`
6. `005_operations_and_certification.sql`
7. `006_collaboration_authorization.sql`
8. `007_operational_audit_coverage.sql`
9. `008_public_client_integrity.sql`

Use the canonical sequence above; the conflicting alternative 005 was removed from the active tree. Verify the actual migration inventory before applying to any database; do not assume the numbered list above substitutes for a production migration ledger. Run migrations against an empty disposable Aurora-compatible PostgreSQL environment first, then run RLS role/ownership tests before any production application.

## Known gaps

These routes are a backend implementation foundation, not a production-ready complete system. The public React app now uses Cognito and the same-origin API; end-to-end identity and Aurora tests remain outstanding. The private admin SPA currently exposes only the dashboard and ticket workflow, not every endpoint above. Media upload/download and private object storage, availability scheduling, complete application voting/decision recording, PDF rendering, Credflare API port, passkeys, production ALB/WAF/Route 53, VPN deployment, ECS services, independent twice-daily backup/archive, and AZ/regional failover exercises remain incomplete. No AWS resources have been deployed and no Aurora migration has been applied or integration-tested.
