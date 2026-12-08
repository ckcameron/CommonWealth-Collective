# Identity provider transition and Credflare verification

## Approved direction

Supabase Auth and Supabase Postgres are legacy components being retired. Amazon Cognito is the target login provider, and Amazon Aurora PostgreSQL Global Database is the target system of record. The new database baseline lives in database/aurora/. The old Supabase migrations and Edge Function remain as migration references only; do not apply them to Aurora.

The Terraform stack provisions a Cognito user pool with verified email and mandatory authenticator-app TOTP MFA. Passkey/WebAuthn support is not implemented yet. A Fastify API foundation now verifies Cognito access tokens, authenticates to Aurora using IAM, maps Cognito subjects, establishes transaction-local RLS context, and exposes health/readiness plus /api/me. The frontend has not yet been migrated: it still imports the Supabase client, and feature API routes remain to be built. Do not deploy the current frontend against Aurora directly.

## Cognito-to-database trust boundary

1. The browser authenticates with Cognito and obtains tokens.
2. A server-side API validates token signature, issuer, app-client audience/client ID, token use, expiry, and MFA assurance.
3. The API maps the Cognito subject (sub) to the internal app_users UUID.
4. The API starts a database transaction and sets app.cognito_sub, app.user_id, and app.roles with transaction-local settings derived from the validated identity and database role records.
5. Aurora RLS policies use this context. The cw_api database role is not a table owner and must not have BYPASSRLS. No browser client receives database credentials or a direct database endpoint.
6. Privileged operations are audited. Role grants are not self-service.

## Credflare identity proofing

Credflare remains a separate identity-proofing workflow, not login, MFA, or membership authorization. The existing Supabase Edge Function is legacy code and must be ported to a private API service before production. The API must call Credflare server-to-server, store only provider case ID/status metadata, and never persist identity documents, biometrics, or hosted verification URLs.

The current hosted-link flow has no lost-link recovery mechanism and has not been tested end-to-end in Credflare Sandbox. Do not call identity verification complete until case creation, status refresh, retry/rate limiting, recovery, webhook reconciliation, rejection/expiry handling, and vendor data-retention terms are tested.

## Migration order

1. Provision and test the Aurora global database stack in a non-production AWS account.
2. Apply database/aurora/000_roles.sql, then 001_schema.sql, 002_authorization.sql, and 003_cognito_identity_mapping.sql using a separate schema-owner/bootstrap principal.
3. Implement the Cognito JWT-verifying API. Use TLS, private networking, IAM DB authentication, transaction-local identity context, bounded connection pools, and strict server-side field allowlists.
4. Migrate the React app from Supabase Auth/data queries to Cognito and the API. Remove Supabase client dependencies only after every feature is served through the API.
5. Port Credflare integration to the API and test in Sandbox.
6. Test every RLS policy with member, reviewer, manager, director, unauthenticated, and cross-user cases. Verify director read-only behavior and manager write controls.
7. Only then migrate any real data and retire the Supabase project/function.

No Supabase data has been migrated; no AWS resources or Cognito pool have been provisioned. This repository currently has no production identity or database endpoint.
