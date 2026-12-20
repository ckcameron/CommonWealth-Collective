# Credflare hosted ID verification

The server-side adapter implements the hosted verification request and case
retrieval contracts documented at https://developers.credflare.net/getting-started/
and https://developers.credflare.net/case-lifecycle/. The adapter alone is not
an enabled identity proofing service: the public account UI still reports
verification unavailable until the persistence, consent and runtime integration
are complete.

## Provisioning prerequisites

In the Credflare dashboard, select Sandbox, create a minimal personal identity
profile, and create a matching Sandbox client credential. Use the live
environment only after approval and end-to-end synthetic-data testing. Store
the secret in AWS Secrets Manager, never in GitHub, image layers, Vite variables,
application logs or chat. Profile ID and workspace/environment are separate
from the client secret. Production and test credentials must be distinct.

## Required runtime boundary

- Obtain the participant's explicitly agreed consent to transfer the verified
  Cognito email and direct them to Credflare. The public client must not
  supply an arbitrary email, external case ID, or decision.
- Resolve the email from the authenticated, verified Cognito identity on
  the server. The hosted form is operated by Credflare; no identity document,
  biometric material, or raw provider responses are stored by CommonWealth.
- Persist only the server-created case reference, normalized status and
  timestamps. Use a restricted verification-writer role, enforce ownership,
  serialize duplicate initial requests, and record consent and audit events.
- Poll the provider using the stored case reference. A reviewer-approved
  completed case is the only accepted completion status. A successful upload,
  applicant redirect or unverified webhook must not change verification state.
- Keep applicant links out of all logs; only the authenticated owner may
  receive their private link. Reject non-HTTPS/off-provider links.
- On provider failures or unknown state, fail closed. Do not certify hours or
  grant membership merely because an account is signed in or a case exists.

Tests validate request shape, explicit consent, sandbox/live isolation,
failure handling, safe link origin, case-reference integrity and status
normalization. No real case has been created, and no private data has been
transmitted to Credflare.
