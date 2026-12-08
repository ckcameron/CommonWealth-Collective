# Supabase authentication and Credflare identity verification

## Architecture
- Supabase Auth owns registration, email confirmation, sessions, and login.
- Supabase Postgres is the current application system of record.
- Row Level Security (RLS) enforces ownership and role-based access.
- An authenticated Supabase Edge Function validates the caller's access token and calls Credflare using server-side credentials.
- Credflare performs identity proofing only. It is not an authentication provider, MFA factor, or membership decision-maker.

Identity verification is not a membership decision. A Credflare `completed` case means its reviewer approved that case; it does not automatically confer membership or authorize privileged actions. Only server-retrieved provider state is trusted.

## Provisioning and deployment
1. Create a non-production Supabase project and record its project URL, publishable key, and project reference.
2. Configure email/password sign-in, email confirmation, site URL, and redirect URLs.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in local environment.
4. Link the CLI and apply ordered migrations with `npx supabase db push` after reviewing and testing SQL.
5. Configure Credflare Sandbox profile and server-side secrets; never put credentials in `VITE_*` variables.
6. Deploy `credflare-verification` and test case creation, status refresh, duplicate requests, rejected/expired states, and provider outage handling using test identities only.

## Credflare workflow
The current Edge Function creates a hosted Credflare case and retrieves its status server-to-server. The private hosted URL is returned to the authenticated browser and deliberately not persisted. If the user loses that URL, the current implementation can refresh status but cannot recreate the hosted link; a recovery endpoint/provider capability must be implemented before calling the flow complete. Status polling exists; webhook reconciliation does not. A duplicate-active-case check exists but is not a concurrency-safe rate limiter. Do not use production identity documents until retention, deletion, consent, incident response, and vendor terms are reviewed.

## MFA
Authenticator-app TOTP is the minimum deployable second factor for volunteer accounts. Production policy must require AAL2 for all volunteer-data and privileged API operations, not merely offer enrollment in the UI. Configure Supabase Auth MFA enrollment/verification and add an explicit post-password challenge/enrollment UX before release. Passkeys/WebAuthn are preferred for phishing resistance, but this repository does not yet implement a passkey credential flow; do not advertise passkey support until it is tested end to end. Admin additionally requires VPN and role validation.

## RLS and role model
- Users own their volunteer profile and may edit their own profile fields.
- Contact data is isolated in `volunteer_contact_private`; the owner, directors (read-only), and manager/admin can read it. Manager/admin can edit it.
- Directors are read-only for qualifying-hour records. Manager/admin may append qualifying-hour adjustments with reasons. The ledger should remain append-only; corrections are compensating entries, not edits.
- Member forums are restricted to members. Manager/admin moderate. Directors can read where policies allow but do not gain moderation rights merely by being directors.
- Public announcements require explicit publication. Public past-event media is limited to completed public events and consent-cleared media.
- Role assignment is a trusted process; users cannot grant themselves roles.

## Current limitations
No Supabase project has been linked, migrations have not been applied or tested, and Credflare credentials/profile are not provisioned. MFA UI and AAL2 enforcement, volunteer dashboard, forums UI, private admin app, media upload pipeline, meeting provider integration, and AWS infrastructure are not deployed. Production identity verification remains untested.
