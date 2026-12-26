# Aurora database bootstrap

## Fresh database

Apply all numbered scripts in filename order to a new Aurora PostgreSQL database. Use the cluster bootstrap principal for `000_roles.sql` and a dedicated schema owner for all subsequent files. The owner needs permission to install `pgcrypto`. Stop on the first error. Existing databases need a separate migration review: never replay the complete bootstrap against an existing database. Inventory applied filenames and checksums, inspect actual ownership, grants, RLS and dependencies, test pending migrations in a synthetic disposable environment, obtain a reviewed backup/restore path, and apply only the missing files in order with stop-on-error. A migration file being present in Git is not proof it has run. Record the exact source revision, migration filenames, verified hashes, execution outcome and post-migration checks.

1. `000_roles.sql` creates the `cw_api` login and grants the RDS IAM role.
2. `001_schema.sql` creates application tables, helper functions, baseline row-level security (RLS), and grants.
3. `002_authorization.sql` adds ownership and role policies and checks that `cw_api` is subject to RLS.
4. `003_cognito_identity_mapping.sql` permits first-login mapping for the verified subject.
5. `004_policy_and_audit_hardening.sql` enforces media consent and audits activity verification.
6. `005_certifications_reporting_tickets.sql` establishes the attestation constraint, settings, certificates, tickets, and reporting view.
7. `005_operations_and_certification.sql` makes certificates immutable and updates monthly reporting to use the latest verification. Both files numbered 005 are required, in this order.
8. `006_collaboration_authorization.sql` adds collaboration and moderation policies.
9. `007_operational_audit_coverage.sql` extends operational audit coverage.
10. `008_public_client_integrity.sql` allows volunteer community discussions while preserving membership-only governance and enforces completed-activity affirmation.
11. `009_certificate_proofs.sql` adds immutable certificate proofs, revocations and a minimal public status lookup.
12. `010_self_reported_names.sql` permits a volunteer to update their own reported name and retires application access to legacy identity-proofing metadata without deleting records.
13. `010_volunteer_certificate_reads.sql` grants row-level access for owners to download only issued, non-revoked proofs.
14. `011_user_agreements.sql` records immutable agreement acceptance per authenticated volunteer subject.

15. `012_public_meeting_archive.sql` adds an explicitly published public archive with manager-only writes and separate test/production records.
16. `013_activity_certificate_beneficiary.sql` adds optional participant-reported, public-safe beneficiary and summary labels for new certificate ledgers.
17. `014_meeting_recording_uploads.sql` adds version-pinned private media associations and role-limited access without storing signed URLs. See [public meeting archive](../../docs/public-meeting-archive.md).
18. `015_financial_accountability.sql` adds exact-cent funding and expenditure records with manager review, public publication, and audit history. See [financial accountability](../../docs/financial-accountability.md).
19. `016_profile_media.sql` adds owner-only version-pinned private profile media, explicit consent receipts and revocation. See [profile media](../../docs/profile-media.md).
20. `017_skill_exchange.sql` extends existing forum posts with structured opportunities and closes replies on closed exchanges while preserving category RLS. See [skill exchange](../../docs/skill-exchange.md).
21. `018_forum_profiles.sql` adds explicit opt-in sharing for forum author cards. See [forum profiles](../../docs/forum-profiles.md).

## Request identity

The public events and announcements endpoints use the API login with no subject or role context. RLS limits these reads to published or completed public events and published announcements within their publication window.

For authenticated routes, the API verifies a Cognito access token before starting a transaction. It sets these values on that transaction only.

- `app.cognito_sub` comes from the verified subject claim.
- `app.user_id` is the internal UUID mapped to that subject.
- `app.roles` contains server-derived role names. Authorization checks use `member_roles` directly.

Use SET LOCAL or set_config(..., true) inside the transaction, then run all statements on that same connection and transaction. Clear context automatically by committing/rolling back before returning the connection to the pool. Never accept these values from browser input.

The API login must not own tables, be a superuser, or have BYPASSRLS. The schema owner and migration principal must not be used by the API. The `app_users` bootstrap path should only create a record for the verified Cognito subject currently in app.cognito_sub. Role assignment remains a separate trusted administrative process; no self-service role grants are provided.

## Local smoke test

Use a fresh, disposable PostgreSQL 16 instance with `pgcrypto` available. Run from this directory with the connection set to the empty test database as a local test superuser. The no-login placeholder below simulates only the existence of the RDS role. Never create it on Aurora.

```sh
set -e
export LC_ALL=C
psql -X -v ON_ERROR_STOP=1 -c 'CREATE ROLE rds_iam NOLOGIN'
for file in [0-9]*.sql; do
  psql -X -v ON_ERROR_STOP=1 -f "$file"
done
psql -X -v ON_ERROR_STOP=1 -f tests/workspace.sql
psql -X -v ON_ERROR_STOP=1 -f tests/governance.sql
```

Both tests switch to `cw_api` for application queries and roll back their fixtures. The workspace test covers anonymous reads, subject mapping, profile and contact isolation, organization links, activity attestation, verified totals, forum access, and identity cleanup after rollback. The governance test adds member isolation, director read-only access to other volunteers' records, manager profile/contact changes, independent verification, qualifying-hours ledger entries and audit coverage. Both are also executed against PGlite in the API integration test. They do not exercise live AWS IAM authentication, Cognito, or regional failover.

## Required tests before production

- Anonymous requests cannot read member records, private contact information, or forums. Migration 010 removes application privileges for all legacy external identity-proofing metadata, preserving the historical records for authorized retention review.
- Member A cannot read or modify Member B's private profile, contacts, activity, or qualifying-hours ledger.
- Members can read published member forums and create posts/replies as themselves.
- Participants cannot create verification records for their own activity.
- Directors can read all board-visible records and contacts but cannot insert, update, or delete any of them.
- Manager can edit profiles/contact data, verify activity, add attributed qualifying-hour ledger entries, moderate forums, manage events/announcements, and publish meeting notes.
- No API route permits a client to supply another user's app.user_id or app.roles.
- RLS remains effective with the cw_api role and a pool connection reused after commit/rollback.
- Failover to either regional secondary preserves transaction consistency; API reconnects through the global writer endpoint.
