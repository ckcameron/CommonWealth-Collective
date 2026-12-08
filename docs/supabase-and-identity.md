# Supabase authentication and Credflare identity verification

## Architecture

- Supabase Auth owns registration, email confirmation, sessions, and login.
- Supabase Postgres is the application system of record.
- Row Level Security (RLS) enforces ownership and role-based access in the database.
- A Supabase Edge Function validates the caller's Supabase access token and calls Credflare with server-side client credentials.
- Credflare performs the configured identity-verification workflow. It does not authenticate CommonWealth Collective sessions.
- Supabase Storage is the intended location for private activity evidence. Storage buckets and upload policies are not enabled by this change.

Identity verification is not a membership decision. A Credflare `completed` case means Credflare's reviewer approved that case; it does not automatically confer membership or authorize privileged application actions. Membership remains governed by formally adopted organizational policy.

## Supabase project setup

1. Create a Supabase project and record its project URL, publishable key, and project reference.
2. In Authentication settings, enable email/password sign-in, configure the email-confirmation behavior, set the public site URL, and add the local and production redirect URLs.
3. Copy `.env.example` to `.env.local`. Set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
4. Link the repository to the project:
   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```
5. Apply the ordered migrations:
   ```sh
   npx supabase db push
   ```
   This creates the application schema, profile-on-signup trigger, RLS policies, and identity-verification case table. Review the SQL and test policies in a non-production project before applying it to a live project.
6. Deploy the Edge Function:
   ```sh
   npx supabase functions deploy credflare-verification
   ```
7. Configure the Edge Function secrets in the Supabase Dashboard or CLI. Do not commit these values:
   ```sh
   npx supabase secrets set \
     CREDFLARE_CLIENT_ID=YOUR_SANDBOX_CLIENT_ID \
     CREDFLARE_CLIENT_SECRET=YOUR_SANDBOX_CLIENT_SECRET \
     CREDFLARE_PROFILE_ID=YOUR_SANDBOX_PROFILE_ID \
     APP_ORIGIN=http://localhost:5173,https://YOUR_PUBLIC_SITE
   ```
   Supabase injects its project URL and secret-key environment values into Edge Functions. The function accepts the current `SUPABASE_SECRET_KEYS` default key and the legacy `SUPABASE_SERVICE_ROLE_KEY` variable. Never put either secret in a `VITE_*` variable or browser bundle.
8. Start the frontend:
   ```sh
   npm install
   npm run dev
   ```

## Credflare setup

1. Create or select a Credflare Sandbox workspace.
2. Configure a compliance profile appropriate to the organization's actual identity-verification policy. Do not select document, facial, or location checks by default without adopting a necessity and retention policy.
3. Create Sandbox client credentials and obtain that profile's numeric ID. The profile and credentials must belong to the same workspace and environment.
4. Set the four Edge Function secrets above. Keep Sandbox credentials separate from Live credentials.
5. Sign up to the CommonWealth Collective application and confirm the account email.
6. From Account, start verification. The Edge Function creates a Credflare case tied to the authenticated user's confirmed email and returns the private hosted verification URL.
7. Complete the Credflare flow. Use Refresh Status to retrieve the authoritative case state from Credflare.

The integration intentionally uses status polling. Credflare documents the hosted request endpoint and case retrieval endpoint. The applicant URL is private and is not persisted in the application database. Keep the link available until the hosted process is complete.

## Case status semantics

| Credflare status | Meaning in this application |
| --- | --- |
| `pending` | Waiting for the applicant |
| `in_progress` | Collection or review is underway |
| `completed` | Credflare reviewer approved the case |
| `rejected` | Credflare reviewer rejected the case |
| `expired` | Request expired |
| `unknown` | Provider returned an unrecognized status; do not treat as approved |

A submitted document or completed upload is not approval. The integration only trusts the status retrieved server-to-server from Credflare. No webhook endpoint is implemented.

## RLS and authorization notes

- The local `app_users.id` is the Supabase Auth UUID and references `auth.users(id)`.
- A database trigger creates a minimal application profile after signup.
- A user can read their own profile and update only their display name.
- Participants can create and manage their own activity records; reviewer roles can read records for review.
- Only reviewer/manager/admin roles can create activity-verification records, and they cannot verify their own activities.
- Monthly attestations, verification records, and audit history are append-only.
- `member_roles` has no browser-side write policy. Role grants must be made by a trusted administrator through a controlled server-side operation or a reviewed administrative SQL session.
- The initial schema does not grant membership automatically based on identity verification.
- No storage bucket or evidence-upload endpoint is enabled yet.

The first administrator must be assigned deliberately after the first account is created. In a trusted Supabase SQL session, use the verified account UUID:

```sql
insert into public.member_roles (user_id, role)
values ('AUTH_USER_UUID', 'admin');
```

Do not expose the SQL editor or service-role credentials to ordinary members.

## Current limitations

- This repository change does not create or configure the Supabase project.
- Database migrations have not been applied to a live project.
- Credflare credentials, profile, and environment have not been provisioned.
- The Edge Function has not been deployed or exercised against Sandbox.
- Storage buckets, secure evidence uploads, administrative role-management UI, password recovery UI, MFA policy, and automated verification reconciliation are not yet implemented.
- No identity verification requirement is imposed on ordinary volunteering or membership by this integration alone.
