# Application data model

This repository uses PostgreSQL as the intended system of record. The first migration is deliberately provider-neutral: identity is represented by an external `auth_subject`, while media is represented by opaque storage keys. No authentication vendor, cloud bucket, or public file URL is assumed.

## Core records

| Record | Purpose | Important boundary |
| --- | --- | --- |
| `app_users` | Local profile linked to an external identity | Store only the minimum profile data needed by the service. |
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

## Authorization requirements before connecting a database

The migration is a schema foundation, not a production-ready security configuration. Before deploying an API:

1. Require authenticated identity for all member-specific routes; map the trusted identity-provider subject to `app_users.auth_subject`.
2. Enforce participant ownership on activity reads, edits, submissions, and media access. Never rely on client-side filtering.
3. Restrict verification creation to specifically authorized reviewers; prevent participants from verifying their own records.
4. Restrict public/member media access through short-lived signed URLs issued only after authorization.
5. Make monthly attestations and verification history append-only. Corrections should be represented by new records or a documented amendment, not silent overwrites.
6. Add database row-level security or equivalent transaction-scoped authorization. The app database role must not bypass those controls.
7. Validate uploads by content signature, MIME type, size, and malware scanning; strip image metadata where appropriate.
8. Define retention, deletion, legal hold, consent, accessibility, incident response, and data-export policies before collecting real member data.
9. Avoid collecting precise home addresses, government identifiers, benefits case numbers, or unrelated sensitive details.

## Reporting rules

For a reporting month, calculate from submitted activities whose start timestamp falls within the month in the organization's explicitly adopted reporting timezone. Preserve the original UTC timestamps. Store the reporting timezone and calculation version in the attestation snapshot when the report service is implemented.

A certificate should identify its issuer, reporting period, itemized activities, participant statement, and the exact scope of organizational verification. It should not claim independent proof of activity where the organization only received a participant's attestation.

## Current implementation state

This migration is not yet wired to a running database or API. No member data is collected or stored by this schema until a database is provisioned and a reviewed backend is deployed. The public website remains a static front end.
