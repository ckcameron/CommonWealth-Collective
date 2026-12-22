# CommonWealth Collective

Responsive public-facing community site and volunteer/community data foundation.

The production domain is `commonwealthcollective.website`. Reserve `www.commonwealthcollective.website` for production and `preview.commonwealthcollective.website` for synthetic test data. Verify DNS, TLS and mail delivery before launch.

## System map

[![CommonWealth Collective system map: public ECS service, private admin host, Cognito, Credflare, Aurora, CI/CD, audit, and three production outstations](docs/diagrams/system-map.svg)](docs/diagrams/system-map.svg)

**Teal** = provisioned shared/test infrastructure · **Violet** = implemented source / pending service integration · **Amber** = production target or incomplete launch gate. Dotted paths are not active production connections. This is an architecture map, not a live health dashboard.

**[Explore the full outstation, codebase and release maps →](docs/architecture-map.md)** · [Editable diagram source](docs/diagrams/system-map.dot)

## Front end
- React 19, TypeScript, Vite, Lucide icons.
- Public Home, About, Get Involved, Membership, Calendar, Account, Volunteer Profile, member Forum, Terms & Privacy, and Volunteer Confirmation views.
- The Volunteer Confirmation page explains participant time attestations, organizational verification, certificate issuance, and verification contacts. General site contact: admin@commonwealthcollective.website; abuse reports: abuse@commonwealth.la; certification verification: CK Cameron, Founder and Executive Director, ck@commonwealthcollective.website.
- Punk/zine-inspired visual system.
- Local development with Node 22.18+ or 24: `npm ci && npm run dev`. Run `npm test` and `npm run build` before review.

## Backend direction
**Amazon Aurora PostgreSQL Global Database is the approved system of record.** Terraform under infra/aws/aurora-global provisions a proposed primary in us-west-2, regional secondaries in us-east-1 and us-east-2, cross-AZ Aurora instances, encryption, and Cognito authenticator MFA. The database-native schema and initial authorization policies are under database/aurora/.

Amazon Cognito handles account login. See [authentication setup and verification](docs/identity.md). A hosted Credflare adapter is implemented but identity proofing remains disabled until secure case persistence, consent, provider credentials, and live integration are verified.

## Private administration
- Separate Cognito-authenticated admin SPA under `apps/admin`, served by Nginx on a dedicated private EC2 host.
- The same host runs the API process on loopback only; Nginx proxies `/api/` to it. The API uses IAM database authentication and the Aurora Global Database writer endpoint.
- Admin host has no public IP, no SSH ingress, IMDSv2 required, KMS-encrypted EBS, Systems Manager management, TLS-only ingress from configured VPN CIDRs, and scoped IAM permissions.
- Directors are read-only; managers/admins can triage tickets. The dashboard reports monthly/all-time volunteer leaders, totals, collective-building subset, and members eligible to apply under the current approved membership policy.
- The single-instance admin host is not AZ-resilient. A warm standby is required for high availability.

## Security and architecture
- Browser clients must never connect directly to Aurora. A private API validates Cognito tokens and sets transaction-local database identity context.
- Contact details are stored separately from discoverable profile data. Profile and contact visibility are independently controlled.
- Directors are read-only for private contacts and qualifying-hours records. Manager/admin actions are privileged and audited.
- Qualifying membership time is a separate append-only ledger with actor and reason; it is not a participant-editable total and must not be inferred from unreviewed activity.
- Forum access is member-only; moderator controls are manager/admin.
- Admin must be a separately deployed private-network application accessible only through AWS Systems Manager or approved VPN connectivity. It must not be a hidden public route or bundled into the public frontend.
- Target AWS topology, encryption, retention, backup, regional failover, and post-quantum crypto-agility are documented in [production architecture](docs/production-architecture.md).
- Feature boundaries are documented in [volunteer and admin features](docs/volunteer-and-admin-features.md).
- Public-facing [website terms and privacy policy](docs/website-terms-and-privacy.md) are a draft and require formal organizational adoption and California counsel review before launch.
- Monthly certification signer is configured as CK Cameron, Founder and Executive Director. Certificate issuance remains disabled until the authorized actual signature asset is uploaded to encrypted private storage.

## Deployment status
The public and private frontends use Cognito and the Fastify API. The public site reads public feeds through anonymous read-only endpoints. Profile, contribution, organization and member-forum operations require authentication. The API maps verified subjects to internal users in Aurora PostgreSQL. Local tests cover simulated Cognito, fresh PostgreSQL bootstrap and selected ownership boundaries. The isolated Aurora PostgreSQL test database and Cognito/ECR/build foundation have been provisioned in us-west-2; database governance tests were exercised against the isolated Aurora instance. Shared Route 53 DNS, multi-region CloudTrail and encrypted audit storage are provisioned. The corrected isolated CloudFront VPC-origin / private ALB / ECS preview stack is deployed in us-west-2: CloudFormation completed, ECS reached steady state, the ALB target was healthy, and all 15 credential-free HTTPS smoke checks passed (December 19, 2026 America/Los_Angeles). The new Route 53 zone is provisioned. Registrar delegation and certificate issuance remain unverified. The browser-only Cognito compatibility fix is deployed; both replacement ECR image scans reported no high or critical findings. On December 20, 2026 (America/Los_Angeles), CloudFormation completed, ECS reached steady state, the ALB target was healthy, all 15 HTTPS smoke checks passed, and Chromium rendered the homepage, About and Volunteer Confirmation pages, including direct navigation and history. [Open the isolated HTTPS preview](https://d1udd913iqaj9q.cloudfront.net/). The preview uses synthetic data only, one Fargate task, and a private HTTP origin hop. It is not the high-availability production deployment. Do not collect real volunteer data.

## Launch gates
Test the complete stack on isolated Aurora and Cognito resources. Validate RLS for every role and ownership boundary, port and test Credflare, complete private administration and media storage, provision networking, WAF, VPN and backups, exercise failover and restores, and complete privacy and security reviews.

## Governance decisions still required
Legal entity and filings; approved board/manager identities; membership qualifying-hour threshold and policy; dues; meeting cadence; privacy/retention/media-consent policies; public contact details and meeting links. No threshold or leadership identity is hard-coded.
