# Production architecture and operational security

## Approved database direction: Amazon Aurora PostgreSQL

The database decision is made: **Aurora PostgreSQL is the system of record; Supabase Postgres is being retired.** The migration is staged. The Terraform database tier and an Aurora-native schema/authz baseline are committed, but the frontend still uses the former Supabase client until the Cognito/API cutover is completed. Do not deploy this branch as production or collect member data during the transition.

### Database topology

- Primary writer: Aurora PostgreSQL Global Database in **us-west-2**.
- In-region warm standby: Aurora Replica in a different Availability Zone in us-west-2, with promotion priority configured.
- Regional disaster-recovery/read replicas: secondary Aurora Global Database clusters in **us-east-1** and **us-east-2**, each with two DB instances across AZs.
- All clusters are encrypted with region-local customer-managed KMS keys, use private DB subnet groups, disable public accessibility, enable IAM database authentication, deletion protection, and PostgreSQL log exports.
- Writes go only to the Aurora Global Database writer endpoint. Secondary clusters are read-only unless deliberately promoted during an authorized failover. Global write forwarding is not enabled in the baseline.
- Region choices keep member records in US AWS regions as an initial data-residency posture. Governance must approve the final region and data-transfer policy before deployment.

Aurora Global Database has one primary writer region and up to ten read-only secondary regions. Replication to secondary regions is asynchronous; regional failover can therefore have a non-zero RPO. A planned switchover synchronizes secondary clusters before promotion. Applications must reconnect after endpoint changes and tolerate dropped database connections. See the [AWS Aurora Global Database guide](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html) and [failover documentation](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html).

### Identity and API boundary

- Amazon Cognito replaces Supabase Auth. The Terraform stack provisions a Cognito user pool with mandatory software-token MFA (authenticator app), verified email, and a public web app client.
- Passkeys/WebAuthn are a follow-on enhancement; do not claim they are active in this build.
- Credflare remains the identity-proofing workflow only. It is not the login provider, MFA factor, or role-grant mechanism.
- Browser code must not connect directly to Aurora. A private application API validates Cognito JWT issuer, signature, audience, expiry, MFA context, and role before database access.
- The API foundation maps Cognito subject to an internal app_users UUID and sets transaction-local database context. It discovers the current Aurora writer Region dynamically, signs IAM database tokens for that Region, and connects through the stable global writer endpoint. The ECS task role policy covers rds-db:connect for all three regional cluster resource IDs and rds:DescribeGlobalClusters. Aurora RLS is defense in depth; the cw_api database role is not a table owner and must not have BYPASSRLS.
- Role assignment is privileged and audited. Members cannot grant roles to themselves. Directors are read-only; the manager receives operational administration.
- The current React frontend still calls the Supabase client. The Cognito-backed Fastify API now includes member profile/contact, activity submission/attestation, reviewer verification, qualifying-ledger, membership policy/application, forum reply/moderation, event/announcement, meeting-note/conference, ticket, admin review/directory, and certification-metadata routes. The Cognito frontend migration and full private-admin UI integration must precede production cutover.

## Application deployment topology

- Public frontend/API: signed container images in ECR, ECS on Fargate behind an internet-facing Application Load Balancer and AWS WAF.
- Regional footprint: three AWS regions, each with at least two Availability Zones. Route 53 health/latency routing directs users to healthy regional stacks. Images and immutable release artifacts are replicated to each region.
- Private administration: a separate deployment and internal ALB, in private subnets, with no public listener, public DNS record, or public route. Access only through AWS Client VPN or approved VPN connectivity. Admin application is not bundled into the public frontend.
- Network: VPC private subnets for application tasks and data services; public subnets contain only load balancers and required egress. No direct internet route to database or internal service subnets. Use VPC endpoints for S3, ECR, Secrets Manager, CloudWatch, and Systems Manager where supported.
- Containers: non-root user, read-only root filesystem, dropped Linux capabilities, health checks, resource limits, image scanning, SBOM, and rolling/blue-green deployments. Autoscaling uses CPU, memory, request count, and queue depth with minimum regional capacity.
- Edge and transport: TLS 1.3 preferred, TLS 1.2 minimum where compatibility requires it, HSTS, modern cipher suites, and managed certificate rotation. ALB terminates public TLS; service-to-service traffic uses authenticated TLS/mTLS where supported.

## Data, encryption, retention, and backups

- Encrypt all EBS, Aurora, S3, EFS, and backup storage with customer-managed KMS keys where practical. Use TLS in transit. S3 Block Public Access, bucket-owner-enforced object ownership, versioning, and restrictive bucket policies are mandatory.
- Separate production, backup, evidence/media, and archive buckets/accounts. Backups must not share the primary account's administrative blast radius. Use cross-account replication and Object Lock where legal and operationally appropriate.
- Required backup objective: two recovery points per day, verified, with restore testing. Retain operational recovery points for at least 30 days; export eligible backup artifacts to a separate S3 archive and transition those objects to S3 Glacier after 30 days. Retain archive copies for five years, then expire only after legal-hold and records-policy checks.
- Aurora automated backups currently have 35-day point-in-time retention in Terraform. The twice-daily independent backup-vault schedule and S3 export/archive lifecycle are not yet implemented. An exported object in Glacier is not directly restorable as an Aurora snapshot; test the full export, rehydration, and restore procedure.
- Five-year retention is a proposed default for backup archives, not blanket retention for identity documents, biometrics, volunteer contact data, or forum content. Do not store Credflare source documents or biometrics in this application. Adopt data minimization, deletion, legal-hold, and consent policies before launch.
- Keep KMS keys, credentials, and signing material out of images, source control, and frontend bundles. Use Secrets Manager and workload identity.

## Post-quantum cryptography

Use a crypto-agility design rather than claiming that all current AWS services are post-quantum end-to-end. Track current AWS support for hybrid post-quantum TLS at each ingress, service mesh, API, database, VPN, and client boundary. Enable standardized hybrid key establishment (for example, ML-KEM) only where the complete client-to-service path supports it and interoperability has been tested. Use ML-DSA for new application-level signatures only after library, key-management, and verification interoperability review. Do not invent custom cryptography or silently downgrade classical security. Record algorithm identifiers and key versions to support rotation.

## Operations

- Three-region synthetic checks, regional health alarms, autoscaling, centralized logs/metrics/traces, WAF/rate limits, DDoS protections, incident runbooks, and on-call ownership.
- Define and test recovery objectives, failover authority, database promotion, backup restoration, and regional evacuation.
- Require infrastructure-as-code review, least-privilege deployment roles, signed artifacts, dependency scanning, secret scanning, and staged rollouts.
- Conference links are private data. Store provider credentials in Secrets Manager; issue time-limited participant links where the provider supports them. Do not expose host credentials in calendar records.

## Current implementation status

Committed:
- Terraform for an encrypted Aurora PostgreSQL Global Database across us-west-2, us-east-1, and us-east-2, including a second-AZ warm standby in each region.
- Cognito user pool with mandatory authenticator-app MFA.
- Aurora-native schema baseline, Cognito subject mapping, application DB role using IAM authentication, initial RLS policies, and an ECS task role scoped to all regional database clusters.
- Fastify API with Cognito JWT verification, IAM database authentication, dynamic global-writer region discovery, transaction-local RLS context, and initial member/admin feature routes. API/database integration and role/ownership RLS tests have not yet been run against Aurora.

Not yet implemented or deployed:
- No AWS account resources have been provisioned. Terraform consumes pre-existing VPC subnets, security groups, and KMS keys; it does not create them.
- No ECS services, public ALB/WAF, private admin service/VPN, S3 media buckets, backup vault, twice-daily backup orchestration, or five-year Glacier archive lifecycle has been deployed.
- The API feature routes are implemented as a code foundation but are not yet integration-tested against Aurora. ECS task deployment, Cognito frontend integration, replacement of direct Supabase data access, media pipeline, and full private-admin UI coverage remain incomplete.
- SQL migrations and RLS policies have not been applied or tested against Aurora.
- Credflare Sandbox has not been tested end-to-end.
- No post-quantum end-to-end path is currently deployed.

Do not apply the Terraform until account access, network resources, KMS keys, regional engine-version availability, costs, and the operational recovery plan are reviewed. Do not cut over production data until API authorization, RLS, Cognito MFA, Credflare, failover, and backup restore tests pass.
