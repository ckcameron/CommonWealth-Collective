# Monthly volunteer attestations and certifications

## Participant legal declaration

Before an activity can be submitted, the volunteer must affirm the following (with the activity dates, times, description, and claimed duration displayed immediately above the checkbox):

> I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.

The server records the authenticated participant, timestamp, activity snapshot, and attestation text. Do not accept a client-supplied participant ID as proof of identity. IP addresses should not be retained in raw form; if abuse prevention requires correlation, use a keyed hash with documented retention.

## Organizational monthly certification

The issued monthly certificate uses this organization statement, with computed values inserted:

> CommonWealth Collective affirms that **[participant display name]** volunteered with the organization for **[X hours and Y minutes]** during **[month and year]**, as reflected in the volunteer activity records submitted by the participant and maintained by the organization. The total represents the sum of the activity periods recorded for that month. Participant attestations and any separate third-party verifications are maintained as distinct records.

This is an affirmation about the organization's records, not a guarantee that a government agency will accept the certificate or that every activity was independently verified. Never describe participant-attested time as independently verified. Show verified and participant-attested totals separately in administrative reporting.

Signer block:
- CK Cameron
- Founder and Executive Director
- CK Cameron's user-authorized actual signature image, to be stored as a private encrypted object-storage asset

CK Cameron has explicitly authorized use of the signature image supplied as signature(2).pdf. The PDF was discussed in the prior conversation, but its binary attachment is not currently available to the repository integration in this session. The asset must be extracted from the supplied PDF, uploaded through a manager-only, audited workflow to encrypted private object storage, and its object key and SHA-256 digest stored in the certification snapshot. Never generate, trace, or simulate the handwritten signature. Do not issue a signed certificate while the actual asset is absent. The certificate records the signer name/title, signature object key/digest, issue timestamp, reporting month, computed totals, and immutable activity snapshot.

## Admin reporting

The manager dashboard should show:
- Total participant-attested volunteer hours overall and for the selected month.
- Monthly leaders and all-time leaders, ranked by submitted activity time.
- Separate collective-building subset (not added again to overall hours).
- People whose qualifying-hour ledger balance meets the currently effective approved membership policy threshold, marked "eligible to apply" rather than "member".
- Counts of submitted, verified, partially verified, disputed, and unverified activity.
- Site administrator email from runtime configuration; never hard-code or expose it publicly.
- Bug/task ticket queue with priority, status, assignee, timestamps, and internal notes.

Director access is read-only. Manager/admin access may manage tickets and issue/void certifications. Every privileged action must be audited. The admin portal itself remains a separately deployed private-network service; a hidden route in the public app is not an access control.

## Important distinctions

- Participant declaration is a legal affirmation by the volunteer, not by CommonWealth Collective.
- Organization certification states what the organization's records show; it does not falsely claim independent verification.
- Verification by an external organization is a separate record with its own verifier identity and evidence.
- Do not double-count collective-building minutes.
- The qualifying-hours threshold comes from the effective, formally approved policy version; no default threshold is presumed.
- Certification issuance must fail closed until the actual signature asset and required signer configuration are present.
