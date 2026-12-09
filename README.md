# CommonWealth Collective

Responsive public-facing community site and volunteer/community data foundation.

## Front end
- React 18, TypeScript, Vite, Lucide icons.
- Public Home, About, Get Involved, Membership, Calendar, Account, Volunteer Profile, member Forum, Terms & Privacy, and Volunteer Confirmation views.
- The Volunteer Confirmation page explains participant time attestations, organizational verification, certificate issuance, and verification contacts. General site contact: admin@commonwealthcollective.la; abuse reports: abuse@commonwealth.la; certification verification: CK Cameron, Founder and Executive Director, ck@commonwealthcollective.la.
- Punk/zine-inspired visual system.
- Local development: npm install && npm run dev; production build: npm run build.

## Backend direction
**Amazon Aurora PostgreSQL Global Database is the approved system of record.** Terraform under infra/aws/aurora-global provisions a proposed primary in us-west-2, regional secondaries in us-east-1 and us-east-2, cross-AZ Aurora instances, encryption, and Cognito authenticator MFA. The database-native schema and initial authorization policies are under database/aurora/.

Amazon Cognito replaces Supabase Auth. Credflare remains identity proofing only. See [identity transition and Credflare verification](docs/supabase-and-identity.md).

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
- Admin must be a separately deployed private-network application behind VPN/internal ALB. It must not be a hidden public route or bundled into the public frontend.
- Target AWS topology, encryption, retention, backup, regional failover, and post-quantum crypto-agility are documented in [production architecture](docs/production-architecture.md).
- Feature boundaries are documented in [volunteer and admin features](docs/volunteer-and-admin-features.md).
- Public-facing [website terms and privacy policy](docs/website-terms-and-privacy.md) are a draft and require formal organizational adoption and California counsel review before launch.
- Monthly certification signer is configured as CK Cameron, Founder and Executive Director. Certificate issuance remains disabled until the authorized actual signature asset is uploaded to encrypted private storage.

## Deployment status
Not deployed. The React frontend still uses Supabase Auth and direct Supabase queries. A Cognito-authenticated Fastify API now includes profile/contact management, activity submission and attestation, reviewer verification, manager-only qualifying-ledger entries, membership policy/application workflows, member forum replies, moderation, events, announcements, meeting notes, conference scheduling, ticket tracking, member/review queues, and certification issuance gated on a configured signature asset. The React frontend still needs to be migrated from Supabase to Cognito and these API routes. The Aurora Terraform stack consumes pre-existing VPC subnets, security groups, and KMS keys and has not been planned/applied against an AWS account. Aurora SQL has not been applied or tested. No ECS services, ALBs, VPN, S3 buckets, backup vault, Glacier archive, or regional app deployments exist. Credflare Sandbox is untested. No production data should be collected.

## Launch gates
Provision and test Aurora/Cognito; implement the Cognito JWT-verifying API; migrate all frontend data access off Supabase; test RLS for every role and ownership boundary; port and test Credflare; build the isolated admin portal and media pipeline; provision app networking, containers, WAF/load balancing, VPN, encrypted object storage, twice-daily backups and five-year archive; test AZ and regional failover plus backup restores; complete privacy/security review.

## Governance decisions still required
Legal entity and filings; approved board/manager identities; membership qualifying-hour threshold and policy; dues; meeting cadence; privacy/retention/media-consent policies; public contact details and meeting links. No threshold or leadership identity is hard-coded.
