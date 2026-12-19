# Aurora database bootstrap

Apply these scripts to a new Aurora PostgreSQL cluster using a dedicated schema-owner/bootstrap principal. Do not connect as cw_api to run DDL.

1. 000_roles.sql — create the IAM-authenticated API role. Run with RDS IAM database authentication available; the principal must be allowed to grant rds_iam.
2. 001_schema.sql — create the application tables, helper functions, baseline RLS, and table grants.
3. 002_authorization.sql — add the remaining ownership, member, director, manager, and admin policies.
4. 003_cognito_identity_mapping.sql — allow first-login mapping from a validated Cognito subject and narrow app_users updates.
5. 004_policy_and_audit_hardening.sql — enforce consent-aware event media visibility and audit activity verification.
6. 005_operations_and_certification.sql — operational tables and certification metadata.
7. 006_collaboration_authorization.sql — collaboration policies.
8. 007_operational_audit_coverage.sql — audit triggers.
9. 008_public_client_integrity.sql — volunteer forum access and mandatory completed-activity affirmation.

The superseded duplicate 005_certifications_reporting_tickets.sql was removed from the active tree; it is not compatible with the canonical 005 migration. Do not apply both. Existing databases must be inspected before upgrading and any historical submitted records lacking a valid affirmation must be reconciled without fabricating one.

The API must validate Cognito JWTs before beginning a database transaction. It then sets transaction-local context values, never session-global values:

- app.cognito_sub: verified Cognito sub claim.
- app.user_id: UUID looked up by cognito_sub.
- app.roles: server-derived role names (for observability/other helpers; role authorization is checked against member_roles).

Use SET LOCAL or set_config(..., true) inside the transaction, then run all statements on that same connection and transaction. Clear context automatically by committing/rolling back before returning the connection to the pool. Never accept these values from browser input.

The API login must not own tables, be a superuser, or have BYPASSRLS. The schema owner and migration principal must not be used by the API. The app_user bootstrap path should only create a record for the verified Cognito subject currently in app.cognito_sub. Role assignment remains a separate trusted administrative process; no self-service role grants are provided.

## Required tests before production

- Anonymous requests cannot read member records, private contact information, identity verification metadata, or forums.
- Member A cannot read or modify Member B's private profile, contacts, activity, or qualifying-hours ledger.
- Members can read published member forums and create posts/replies as themselves.
- Participants cannot create verification records for their own activity.
- Directors can read all board-visible records and contacts but cannot insert, update, or delete any of them.
- Manager can edit profiles/contact data, verify activity, add attributed qualifying-hour ledger entries, moderate forums, manage events/announcements, and publish meeting notes.
- No API route permits a client to supply another user's app.user_id or app.roles.
- RLS remains effective with the cw_api role and a pool connection reused after commit/rollback.
- Failover to either regional secondary preserves transaction consistency; API reconnects through the global writer endpoint.
