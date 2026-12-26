# Application data model

Amazon Cognito authenticates accounts. Aurora PostgreSQL assigns internal UUIDs and stores the unique Cognito subject separately. Media uses opaque storage keys.

## Core records

| Record | Purpose | Important boundary |
| --- | --- | --- |
| `app_users` | Internal UUID mapped to a unique Cognito subject | Only the API maps verified subjects. |
| `activities` | Participant-reported contribution | The participant is the source of the attestation; a submitted record is not automatically verified. |
| `activity_media` | Metadata for supporting files | Files are private by default; `storage_key` is never a public URL. |
| `activity_verifications` | Separate organizational review | A verification is a separate record, not an edit to the participant's statement. |
| `monthly_attestations` | Immutable monthly participant statement and point-in-time summary | Snapshot preserves what the participant submitted at that time. |
| `membership_policy_versions` | Versioned, formally adopted membership criteria | No eligibility threshold is hard-coded into application behavior. |
| `membership_applications` | Membership application and decision lifecycle | Decisions must follow adopted governance procedures. |
| `events` | Public/member event schedule | Draft events are not exposed on public pages. |
| `activity_audit_log` | Record of consequential activity edits | Application writes the audit row in the same transaction as the edit. |

## Contribution semantics

- `collective_building` identifies contributions that directly build or maintain CommonWealth Collective.
- Those minutes are a subset of total contributed minutes, not an additional amount. Monthly totals must never double-count them.
- All other activity categories remain distinct and itemized.
- Participant attestation and organizational verification must be displayed separately.
- `unable_to_verify` is not equivalent to false or fraudulent; it means the organization cannot confirm the report from available information.
- Do not infer government-program eligibility or promise acceptance by DPSS, DHCS, an employer, or another third party.

## Authorization requirements and production controls

The [Aurora schema](../database/aurora/README.md) includes row-level security. Before production use:

1. Verify the Cognito access token for member-specific routes and map its subject to `app_users.cognito_sub`.
2. Enforce participant ownership on activity reads, edits, submissions, and media access. Never rely on client-side filtering.
3. Restrict verification creation to specifically authorized reviewers; prevent participants from verifying their own records.
4. Restrict public/member media access through short-lived signed URLs issued only after authorization.
5. Make monthly attestations and verification history append-only. Corrections should be represented by new records or a documented amendment, not silent overwrites.
6. Test row-level security on every application table as the non-owner API role. Keep database credentials out of the browser.
7. Validate uploads by content signature, MIME type, size, and malware scanning; strip image metadata where appropriate.
8. Define retention, deletion, legal hold, consent, accessibility, incident response, and data-export policies before collecting real member data.
9. Avoid collecting precise home addresses, government identifiers, benefits case numbers, or unrelated sensitive details.

## Reporting rules

For a reporting month, calculate from submitted activities whose start timestamp falls within the month in the organization's explicitly adopted reporting timezone. Preserve the original UTC timestamps. Store the reporting timezone and calculation version in the attestation snapshot when the report service is implemented.

A certificate should identify its issuer, reporting period, itemized activities, participant statement, and the exact scope of organizational verification. It should not claim independent proof of activity where the organization only received a participant's attestation.

## Current implementation state

The [identity guide](identity.md) describes local testing and remaining deployment checks. Volunteer names are self-reported; no external proofing integration is used. Legacy identity-proofing metadata remains inaccessible to application roles.
