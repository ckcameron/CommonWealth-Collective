# Cognito and Aurora identity boundary

## Public application

Use the email-based pool and secretless app client in `infra/aws/aurora-global/identity.tf`. The pool must require software-token MFA and verified email. Keep the app client on SRP. The UI rejects a password-only success. The API trusts this pool's MFA configuration and checks the access token signature, issuer, client ID, token use and expiry. It does not independently prove the second factor.

Copy `.env.example` to `.env.local` and set the two public identifiers from the pool and client outputs. Rebuild after changing them. If either is missing, account features stay disabled. The Nginx policies allow the us-west-2 Cognito endpoint. Adjust both policies if the pool is in another region.

1. Register with email, display name and password. Confirm the email code.
2. Sign in and enter the private setup key into a time-based authenticator. Confirm a six-digit code. Later logins request just the current authenticator code after the password.
3. The app holds the session in memory. A reload or token expiry requires another sign-in. Explicit sign-out also requests refresh-token revocation. A previously issued access token can remain valid until expiry.
4. Authenticated requests use the Cognito access token in a bearer header to the same-origin API. The API maps the verified subject to an internal UUID. It sets transaction-local identity and roles on one connection. New accounts have no membership role.
5. Only public announcements, public events, and active organizations are anonymous data feeds. The default API surface rejects administrative routes with 404; only the private host enables those routes. See the [API contract](api-feature-contract.md) and [database bootstrap](../database/aurora/README.md).

## Verification before launch

Run `npm ci && npm test && npm run build` in the repository root. Run `npm ci && npm run test:coverage && npm run build` in each of `apps/api` and `apps/admin`. The root tests use scripted Cognito responses. API tests run the migration chain in disposable embedded PostgreSQL with synthetic identities.

Before collecting data, repeat registration, MFA enrollment and challenge, expiry, sign-out, membership checks, cross-user isolation and failover against a dedicated test pool and Aurora cluster. Configure API environment variables as described in [apps/api](../apps/api/README.md). For Vite development, run the API on loopback port 3001 and include the exact Vite origin in APP_ORIGINS. The dev server proxies /api/ to that port.

## Credflare

Identity proofing is unavailable pending a server-side integration. It must remain separate from authentication, MFA and membership. Retain only case IDs and status metadata. Never persist documents, biometric data or hosted links. Test sandbox creation, status refresh, lost-link recovery, rejection, expiration, retries, rate limits and reconciliation before enabling it. Review vendor retention terms.

This change only replaces application code and setup files. It does not copy or delete hosted records, provision AWS resources, or enable signed certification.
