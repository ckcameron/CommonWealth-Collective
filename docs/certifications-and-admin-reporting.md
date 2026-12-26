# Monthly volunteer attestations and certifications

## Participant legal declaration

Before an activity can be submitted, the volunteer must affirm the following (with the activity dates, times, description, and claimed duration displayed immediately above the checkbox):

> I declare that the activity described in this entry is an accurate account of volunteer service I personally performed, and that the dates, periods of time, activities, and duration claimed are true and complete to the best of my knowledge. I understand that this is my own statement and that submitting it constitutes my personal affirmation of the facts stated.

The server records the authenticated participant, timestamp, activity snapshot, and attestation text. Do not accept a client-supplied participant ID as proof of identity. IP addresses should not be retained in raw form; if abuse prevention requires correlation, use a keyed hash with documented retention.

## Organizational monthly certification

The issued monthly certificate uses this organization statement, with computed values inserted:

> CommonWealth Collective affirms that **[participant display name]** volunteered with the organization for **[X hours and Y minutes]** during **[month and year]**, as reflected in the volunteer activity records submitted by the participant and maintained by the organization. The total represents positively verified, participant-attested time for that month, excluding unreviewed and disputed hours. Participant attestations and any separate third-party verifications are maintained as distinct records.

This is an affirmation about the organization's records, not a guarantee that a government agency will accept the certificate or that every activity was independently verified. The organization’s identity policy remains in the user agreement. The letter itself attests to reviewed hours only, without a statement concerning identity verification. Never describe participant-attested time as independently verified. Show verified and participant-attested totals separately in administrative reporting.

Signer block:
- CK Cameron
- Founder and Executive Director
- CK Cameron's user-authorized actual signature image, to be stored as a private encrypted object-storage asset

CK Cameron has explicitly authorized use of the actual signature image. A usable standalone signature asset has not yet been verified; the image must be supplied directly, uploaded through a manager-only, audited workflow to encrypted private object storage, and its object key and SHA-256 digest stored in the certification snapshot. Never generate, trace, or simulate the handwritten signature. Do not issue a signed certificate while the actual asset is absent. The certificate records the signer name/title, signature object key/digest, issue timestamp, reporting month, computed totals, actual latest participant-attestation timestamp, and immutable activity snapshot including each exact participant declaration. The name must be the volunteer’s self-reported profile name, not an independently verified legal identity. Do not produce a zero-hour certification.

The private API fails closed unless DEPLOYMENT_ENVIRONMENT is production, API_SURFACE is private, CERTIFICATION_ISSUANCE_ENABLED is explicitly true and CERTIFICATION_APPROVED_SIGNATURE_SHA256 pins the approved digest independently from the mutable signer setting. The signer setting must mark the asset verified and match the pinned digest. These are additional release guards, not a replacement for fetching and verifying the private S3 object bytes and generating a signed PDF; keep issuance disabled until that pipeline is implemented and tested.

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

## Volunteer profile

The monthly certification card downloads only the authenticated volunteer’s own non-revoked, manager-issued production document. Test deployment generates unsigned letters from that account’s reviewed, attested minutes without issuing any certificate. A fictional sample remains available regardless of hours; both test and sample omit signature, certificate number, verification QR, and signed proof.

New certificates include an immutable itemized monthly activity list (UTC start/end, safe brief summary, beneficiary or linked organization if supplied, reported and positively reviewed minutes, review state). Unreviewed, unattested, disputed and withdrawn entries appear separately and do not alter certified totals. Activities are grouped by UTC start month. No location, contact, verifier notes, or credentials are included; volunteers must supply shareable non-sensitive labels. Recognizable sensitive strings are redacted. All displayed text is HTML escaped, and the signed proof covers the full document. Previously signed letters are not regenerated or mutated.
