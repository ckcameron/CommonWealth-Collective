# CommonWealth Collective

![CommonWealth Collective wordmark](src/assets/commonwealth-logo.svg)

[Brand and printable vector artwork](docs/brand.md)

Responsive public-facing community site and volunteer/community data foundation. The canonical source repository is [CommonWealth-Collective/CommonWealth-Collective](https://github.com/CommonWealth-Collective/CommonWealth-Collective). The project is in a pre-launch, synthetic-data-only phase; source implementation, a built artifact, deployment and formal organizational adoption are distinct milestones.

**Synthetic data only.** [Open the preview](https://preview.commonwealthcollective.website/). The apex and www serve the same test environment. Do not submit real personal information or issue genuine certificates.

## Fundraising | first-year launch target: $5,000

Help the Collective establish its legal foundation, sustain a lean first-year website, and build accountable community operations. [See the startup fundraising roadmap](https://commonwealthcollective.website/fundraising) or **[pledge / ask how to donate](mailto:admin@commonwealthcollective.website?subject=CommonWealth%20Collective%20-%20fundraising%20pledge)**.

| Stage | Additional target | Cumulative target | Planned allocations |
|---|---:|---:|---|
| 1. Formation | $1,000 | $1,000 | California nonprofit articles $30; initial Statement of Information $20; charity CT-1 registration $50; federal Form 1023 $600; first-year registered agent $150; filing preparation/copies/reserve $150 |
| 2. First-year technology | $1,800 | $2,800 | Domain registration/renewal $50; hosting/core infrastructure $1,200; email hosting and archiving $300; data backups, monitoring and security $250 (all 12-month allowances) |
| 3. Operations and outreach | $1,200 | $4,000 | Organizational phone service (12 months) $240; basic bookkeeping setup and first-year support $600; initial promotional materials and distribution $360 |
| 4. Insurance, community reach and reserves | $1,000 | $5,000 | Organizational insurance (initial first-year allowance) $600; additional printing and distribution $200; bookkeeping/reporting reserve $100; infrastructure/renewals contingency $100 |
| **Total startup target** | **$5,000** | **$5,000** | Proposed first-year launch budget |

These are illustrative fundraising allowances, not funds received, actual incurred expenses, or vendor quotes. The insurance line is an initial contribution toward appropriate coverage, such as general liability, directors and officers liability, and volunteer accident coverage where applicable; actual premiums and terms require quotes and review. The $600 is a startup reserve, not the full annual premium budget; additional premiums belong to the broader operating plan. The technology budget is a lean first-year launch contribution, subject to cloud credits and usage, not a cost estimate for the proposed multi-region AWS production architecture. Formation and applicable fundraising registration and tax-exempt recognition are not established. No payment is collected through this repository or website and no tax deductibility is represented. Contact the organization about a nonbinding pledge and approved future donation arrangements.

Published filing-fee references checked December 2026: [California nonprofit articles ($30)](https://bpd.cdn.sos.ca.gov/corp/pdf/articles/arts-pb.pdf), [nonprofit Statement of Information ($20)](https://www.sos.ca.gov/business-programs/customer-alerts/misleading-statement-information-solicitations), [charity registration ($50)](https://oag.ca.gov/charities/forms), [IRS Form 1023 ($600) or eligible Form 1023-EZ ($275)](https://www.irs.gov/charities-non-profits/form-1023-and-1023-ez-amount-of-user-fee), and [California exemption application fee eliminated](https://www.ftb.ca.gov/forms/misc/3500-booklet.html). The plan reserves the full federal application fee rather than assuming Form 1023-EZ eligibility.

## System map

[![CommonWealth Collective system map: public ECS service, private admin host, Cognito, Aurora, CI/CD, audit, and three production outstations](docs/diagrams/system-map.svg)](docs/diagrams/system-map.svg)

**Teal** = provisioned shared/test infrastructure · **Violet** = implemented source / pending service integration · **Amber** = production target or incomplete launch gate. Dotted paths are not active production connections. This is an architecture map, not a live health dashboard.

**[Explore the full outstation, codebase and release maps →](docs/architecture-map.md)** · [Editable diagram source](docs/diagrams/system-map.dot)

## Front end
- React 19, TypeScript, Vite, Lucide icons.
- Public Home, About, People, Get Involved, Membership, Calendar, Fundraising, Financial Accountability, Meeting Archive, Account, Terms & Privacy, Volunteer Confirmation, Proposed Bylaws, and Safety Policies and Forms views; authenticated volunteer workspace and discussion forum.
- The Volunteer Confirmation page explains participant time attestations, organizational verification, certificate issuance, and verification contacts. General site contact: +1 (213) 875-1186, admin@commonwealthcollective.website; abuse reports: abuse@commonwealth.la; certification verification: CK Cameron, Founder and Executive Director, ck@commonwealthcollective.website.
- Four accessible navigation groups: About, Get Involved, Events, and Account. The organization directory, forms, archives, financial records and fundraising roadmap remain directly bookmarkable; see the [site navigation guide](docs/site-navigation.md).
- Punk/zine-inspired visual system with locally served fonts, photos and the approved founder portrait. The [privacy implementation review](docs/privacy-implementation-review.md) describes no-tracking safeguards, necessary operational processing, and outstanding production verification.
- Node 24 is the tested CI and release baseline. See [local development and release verification](docs/development-and-release.md) for the public UI, API and private admin workflows.

## Volunteer workspace and community exchange

The responsive volunteer workspace uses compact, keyboard-accessible sections for profile details, organizations, contribution records, certificates and private media. Long policies and forms use explicit disclosures, so the first view remains concise; deliberately expanded content can scroll normally and is never clipped. The profile overview summarizes the volunteer’s reported name, biography, skills and reviewed qualifying hours.

The [private media workflow](docs/profile-media.md) supports images and videos with per-file optional promotional consent, revocation, deletion and short-lived owner-only previews. The default is private, including for profiles with a public visibility preference; there is no automatic website publication. A separate isolated, encrypted test storage stack and migration must be deployed before uploads are available. Production requires a reviewed malware-screening and promotional publication process.

The [community exchange](docs/skill-exchange.md) supports authenticated skill offers, requests for volunteers, organizational needs, discussion threads, search, filters and author closing/reopening. Affiliations are self-reported; no contact details are pulled from profiles. [Forum author profiles](docs/forum-profiles.md) require a separate, explicit sharing choice; managers modifying shared fields withdraw the prior consent, not grant new consent. Governance topics remain membership-restricted. Existing disclosure, attestation and moderation controls remain in force.

## Public meeting archive

The [meeting archive](https://commonwealthcollective.website/meeting-archive) supports public agendas, reviewed transcripts and minutes, and checked recording links from separately prepared, consent-cleared manager-published records. The existing private meeting notes remain private. Local recording uploads to private versioned S3 storage and short-lived download links are implemented and require the dedicated recording bucket and scoped IAM configuration; pre-uploaded links are an optional alternative. See [meeting archive workflow and deployment requirements](docs/public-meeting-archive.md).

## Public financial accountability

Our [financial accountability page](https://commonwealthcollective.website/financial-accountability) provides monthly funding and expense totals, source/category descriptions, and itemized settled USD amounts. Only reviewed and expressly published entries appear; fictional preview entries are visibly labeled. No published records is not a claim that no funds or expenses exist. See [financial reporting workflow](docs/financial-accountability.md) for privacy, review and reconciliation requirements.

## Backend direction
**Amazon Aurora PostgreSQL Global Database is the approved system of record.** Terraform under infra/aws/aurora-global provisions a proposed primary in us-west-2, regional secondaries in us-east-1 and us-east-2, cross-AZ Aurora instances, encryption, and Cognito authenticator MFA. The database-native schema and initial authorization policies are under database/aurora/.

Amazon Cognito handles account login. See [authentication setup and self-reported names](docs/identity.md). We know volunteers by the names they supply and attest to their identities as reported; we do not independently verify legal identity or require government-issued ID.

## Private administration
- Separate Cognito-authenticated admin SPA under `apps/admin`, served by Nginx on a dedicated private EC2 host.
- The same host runs the API process on loopback only; Nginx proxies `/api/` to it. The API uses IAM database authentication. The isolated test uses the regional test writer; the proposed production topology uses the Aurora Global Database writer endpoint.
- Admin host has no public IP, no SSH ingress, IMDSv2 required, KMS-encrypted EBS, Systems Manager management, TLS-only ingress via approved VPN connectivity or Systems Manager loopback tunnel, and scoped IAM permissions.
- Directors are read-only; managers/admins can triage tickets. The dashboard reports monthly/all-time volunteer leaders, totals, collective-building subset, and members eligible to apply under the current approved membership policy.
- The single-instance admin host is not AZ-resilient. A warm standby is required for high availability.

## Security and architecture
- Browser clients must never connect directly to Aurora. A private API validates Cognito tokens and sets transaction-local database identity context.
- Contact details are stored separately from discoverable profile data. Profile and contact visibility are independently controlled.
- Directors are read-only for private contacts and qualifying-hours records. Manager/admin actions are privileged and audited.
- Qualifying membership time is a separate append-only ledger with actor and reason; it is not a participant-editable total and must not be inferred from unreviewed activity.
- Forum access is authenticated: operational/community categories support volunteers; governance and collective-development categories require formal membership. Manager/admin moderation and row-level authorization remain distinct from ordinary participation.
- Admin must be a separately deployed private-network application accessible only through AWS Systems Manager or approved VPN connectivity. It must not be a hidden public route or bundled into the public frontend.
- Target AWS topology, encryption, retention, backup, regional failover, and post-quantum crypto-agility are documented in [production architecture](docs/production-architecture.md).
- Feature boundaries are documented in [volunteer and admin features](docs/volunteer-and-admin-features.md).
- Public-facing [website terms and privacy policy](docs/website-terms-and-privacy.md) are a draft and require formal organizational adoption and California counsel review before launch.
- Monthly certification signer is designated as CK Cameron, Founder and Executive Director. The source implements itemized HTML certificates and ML-DSA proofs. Genuine issuance is disabled on test/public surfaces and must remain off until the exact approved signature asset is privately installed, the pinned digest and signing key are verified, and production gates are met.

## Deployment status

A prior regional preview passed HTTPS smoke checks on December 24, 2026; that does not attest this checkout or a future release. The source is the release candidate, not a declaration that every feature below is live. CloudFront connects over HTTPS to a private load balancer. ECS scales from two to six Fargate tasks in Oregon. The isolated administration host serves HTTPS on loopback over an SSM tunnel. The API connects to Aurora using IAM and certificate-validated TLS.

The [cryptography guide](docs/cryptography.md) explains how to verify the negotiated groups. We observed X25519MLKEM768 on sampled viewer and load-balancer-to-task connections. Aurora negotiated P-256. The preview publishes an ML-DSA-87 [test verification key](https://commonwealthcollective.website/api/public/certificate-keys). Genuine issuance is disabled.

## Launch gates
Before public launch: verify the precise source commit and deployed artifacts; repeat authenticated flows on isolated Aurora and Cognito; validate RLS for every role and ownership boundary; review media authorization, consent, object lifecycle and retention; complete scoped private administration, monitoring, WAF, VPN and backups; exercise failover and restores; and complete legal, privacy and security reviews. Track open issues in the [canonical repository](https://github.com/CommonWealth-Collective/CommonWealth-Collective/issues).

## Governance decisions still required
Legal entity and filings; approved board/manager identities; membership qualifying-hour threshold and policy; dues; meeting cadence; privacy/retention/media-consent policies; public contact details and meeting links. The draft bylaws propose 20 qualifying hours and name the current proposed founder and executive director; the actual membership application threshold is controlled by an adopted, effective database policy, not by draft copy.

## Proposed founding governance

The [volunteer user agreement](docs/website-terms-and-privacy.md) requires volunteers to self-attest that they are at least 18 and live in greater Los Angeles or elsewhere in Southern California. The public [proposed founding bylaws](docs/proposed-founding-bylaws.md) describe proposed membership eligibility (21 or older, regional residency, and after initial formation 20 membership-qualifying hours), member-led governance, board and manager duties, access safeguards and community safety. People elsewhere are encouraged to use public resources as inspiration for independent local projects. They are **not adopted**. See [California legal review and adoption steps](docs/governance-legal-review.md). Existing membership application eligibility remains dependent on a formally approved, effective policy version.

## Operational safety, insurance and forms

The [proposed insurance and risk-management policy](docs/insurance-risk-management-policy.md) and [blank form library](docs/risk-forms/README.md) cover volunteer risk and optional media consent, task boundaries, driver authorization, partner placements, event participants, incident reporting and equipment inventory. The public [Safety Policies and Forms page](https://commonwealthcollective.website/policies-and-forms) presents printable and downloadable drafts. Every form is directly linked from the public About page and footer. The authenticated private admin dashboard includes the same canonical policy and all blank forms for managers and read-only directors, with printable and editable downloads; no sensitive completed forms are collected by these libraries. Board adoption, legal and broker review, and written insurance confirmation are required before official use; completed forms and any sensitive records must remain private. No actual insurance coverage, tax-exempt status or premium quote is represented.
