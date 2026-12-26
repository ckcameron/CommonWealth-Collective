# Cognito and Aurora identity boundary

## Public application

Use the email-based pool and secretless app client in `infra/aws/aurora-global/identity.tf`. The pool must require software-token MFA and verified email. Keep the app client on SRP. The UI rejects a password-only success. The API trusts this pool's MFA configuration and checks the access token signature, issuer, client ID, token use and expiry. It does not independently prove the second factor.

Copy `.env.example` to `.env.local` and set the two public identifiers from the pool and client outputs. Rebuild after changing them. If either is missing, account features stay disabled. The Nginx policies allow the us-west-2 Cognito endpoint. Adjust both policies if the pool is in another region.

1. Register with email, display name and password. Confirm the email code.
2. Sign in and enter the private setup key into a time-based authenticator. Confirm a six-digit code. Later logins request just the current authenticator code after the password.
3. The app holds the session in memory. A reload or token expiry requires another sign-in. Explicit sign-out also requests refresh-token revocation. A previously issued access token can remain valid until expiry.
4. Authenticated requests use the Cognito access token in a bearer header to the same-origin API. The API maps the verified subject to an internal UUID. It sets transaction-local identity and roles on one connection. New accounts have no membership role.
5. Only explicitly allowlisted public read routes are anonymous, including announcements, events, directory, published financial and meeting records, limited certificate verification/status, and health checks. The default API surface rejects administrative routes with 404; only the private host enables those routes. See the [API contract](api-feature-contract.md) and [database bootstrap](../database/aurora/README.md).

## Verification before launch

Run `npm ci && npm test && npm run build` in the repository root. Run `npm ci && npm run test:coverage && npm run build` in each of `apps/api` and `apps/admin`. The root tests use scripted Cognito responses. API tests run the migration chain in disposable embedded PostgreSQL with synthetic identities.

Before collecting data, repeat registration, MFA enrollment and challenge, expiry, sign-out, membership checks, cross-user isolation and failover against a dedicated test pool and Aurora cluster. Configure API environment variables as described in [apps/api](../apps/api/README.md). For Vite development, run the API on loopback port 3001 and include the exact Vite origin in APP_ORIGINS. The dev server proxies /api/ to that port.

## Self-reported volunteer identity

The Collective knows volunteers by the names they supply and attests to their identities as they report them, not to independently verified legal identities. No identity documents or external identity-proofing provider are required. Sign-in, email confirmation and TOTP MFA authenticate access to an account, not legal identity. Membership and independent volunteer activity review remain separate.

Volunteers enter or correct their self-reported name in their profile. Manager-issued certificates must match the volunteer’s non-placeholder profile name and include only independently reviewed, personally attested positive hours. No new identity-proofing records are collected; the migration 010 revokes application access to legacy proofing metadata without deleting records. Existing records are subject to the adopted privacy and retention policy.

At registration, the public UI requires explicit acceptance of Terms of Use, Privacy Policy and Site Login / User Agreement. After Cognito email confirmation and mandatory TOTP sign-in, the application requires an authenticated copy of that acceptance recorded by `POST /api/agreements`, keyed to the internal account and current policy version. Public application writes return 428 until the current version is accepted. Private administrative operations are not blocked by this volunteer consent gate; their role checks remain mandatory. Cognito's direct registration API does not implement this app-specific policy; the application server enforces consent at its mutation boundary. Migration 011 must be applied before deploying this API.
