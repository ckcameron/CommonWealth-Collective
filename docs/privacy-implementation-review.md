# Privacy implementation review (draft; 2026-12-26)

The Collective's proposed policy is a purpose limitation, not a claim that the website can operate without transmitting necessary network and account information. No independent disclosure unless a user specifically requests it; minimal legally compelled or imminent-harm disclosure separately permitted. Apply it to volunteer and membership records, contact details, publication workflows, certificates, forum posts, media, and operational logs. A user-selected sharing action is bounded by the intended audience and data; account acceptance does not authorize unrelated disclosure.

## Source checks and operational safeguards

- The public entry point and React client use no analytics SDK, advertising tags, tracking pixels, cross-site identifiers or automatic geolocation. The prior third-party font CDN, decorative external photos and founder avatar posed an avoidable ordinary network metadata disclosure; the public design assets must be same-origin. User-selected external links (e.g. resources or profiles) are outbound navigation, not embedded background requests.
- The public container's Content Security Policy restricts script, styles, and fonts to the site itself, and image/media/connect destinations to necessary same-origin content and the configured regional AWS S3/Cognito origins. The broader legacy public Nginx image allowance is tightened as well. Validate that each deployed origin/CDN serves the intended current policy.
- Authentication uses Cognito and an in-memory session adapter; authentication and account security necessarily involve identifiers and network communications. Direct S3-backed media access occurs only as part of the authorized feature. The public Nginx application access format drops IP addresses and paths (including record identifiers), retaining method, status and response size. The TLS health probe records protocol/cipher details. Infrastructure, API logs and security controls can still process IP addresses, paths, rate-limit counters, request metadata and incident records. They are operational records, not behavioral monitoring. API logging strips queries and fragments. The preview CloudWatch log group currently declares a 30-day retention period. Logs, audit records and backups remain subject to access controls and justified retention; confirm the settings independently in the live accounts.
- Profile and activity visibility defaults are private in application input validation. Choosing a particular visible audience or initiating a post/certificate publication is specific user direction, not blanket consent to future sharing. Distinguish member-only or public content, private contact data and moderated discussion.
- Service provider processing is required for the user's requested service (e.g. AWS hosting, authentication, storage, backups and email). Review processor terms, actual configurations, and legal exceptions before enabling production. Do not imply a processor receives no information, or certify their compliance based solely on this source review. No disclosure of personal data for independent marketing or profiling.
- Document data inventory, processor purpose/retention/access controls, operational log retention, incident-handling procedure, legal disclosure register, user data access/correction/deletion process, and private vs. shared defaults before adoption. Validate network requests with a real browser, CSP and live CloudFront/Nginx policies, account logging, S3 and email configurations, encryption and vendor/processor settings before production launch. Changes to operational data usage require updated privacy text and renewed consent where material.

## Sources

California Attorney General, [How to Read a Privacy Policy](https://www.oag.ca.gov/privacy/facts/online-privacy/privacy-policy), describes notice and disclosure practices. [Cal. Bus. & Prof. Code §22575](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=BPC&sectionNum=22575.) addresses operators of qualifying commercial websites and disclosure about online tracking. Applicability to the Collective's final form and activities must be reviewed with counsel; these are drafting references and not a claim of CCPA, CalOPPA or other legal compliance.

For service-provider responsibilities, see [AWS shared responsibility model](https://aws.amazon.com/compliance/shared-responsibility-model/) and [AWS data processing terms](https://aws.amazon.com/compliance/gdpr-center/). These references are not evidence of independently verified contractual coverage or deployment compliance.

## Locally mirrored design assets

Existing Barlow Condensed, DM Mono and DM Sans WOFF fonts are copied exactly from the repository's letterhead assets. Original SIL OFL 1.1 licenses accompany them in `src/assets/fonts/`. The three existing decorative images use the [Unsplash license](https://unsplash.com/license), with the original public CDN source URLs retained below for provenance (they are not automatically embedded):

- Hero: https://images.unsplash.com/photo-1527529482837-4698179dc6ce
- Stories: https://images.unsplash.com/photo-1511632765486-a01980e01a18
- Volunteer: https://images.unsplash.com/photo-1559027615-cd4628902d4a

No photographs are intended to identify someone as an actual Collective member. Verify rights for any replacement image prior to publication.
