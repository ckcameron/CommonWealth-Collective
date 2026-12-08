# Production architecture and operational security

## Deployment topology

The intended production topology is an AWS-hosted, containerized public application with a separately deployed private administration application. Public and private applications are distinct deployments, not merely routes hidden by frontend navigation.

- Public frontend/API: container images in ECR, ECS on Fargate (or EKS if Kubernetes operations are justified), behind an internet-facing Application Load Balancer and AWS WAF.
- Regional footprint: three AWS regions, each with at least two Availability Zones. Route 53 latency/health routing directs users to healthy regional public stacks. Images and immutable release artifacts are replicated to each region.
- Private administration: a separate internal ALB and separate admin service in private subnets. No public listener, public DNS record, or public route. Access only through AWS Client VPN / approved VPN or Systems Manager administrative access paths, with security groups restricting ingress to VPN address pools. Admin console is not bundled into or discoverable from the public application.
- Network: VPC private subnets for application tasks and data services; public subnets contain only ALBs/NAT as required. No direct internet route to database or internal service subnets. VPC endpoints for S3, ECR, Secrets Manager, CloudWatch, and Systems Manager where supported.
- Containers: immutable, signed images; non-root user, read-only root filesystem, dropped Linux capabilities, seccomp profile, resource requests/limits, health checks, vulnerability scanning, SBOM, and rolling/blue-green deployments. Autoscaling uses CPU, memory, request count, and queue depth with minimum regional capacity.
- Edge and transport: TLS 1.3 preferred, TLS 1.2 minimum where compatibility requires it, HSTS, modern cipher suites, and managed certificate rotation. ALB terminates public TLS; service-to-service traffic uses authenticated TLS/mTLS where supported.

## Database decision that must be resolved before production

The current application uses Supabase Auth and Supabase Postgres. A normal Supabase project is a managed service with its own region and replication/backup controls; it is not an Aurora cluster that this repository can place in three AWS regions or configure with an application-managed warm standby in a second AZ. The requested database topology therefore cannot honestly be claimed while retaining Supabase Postgres as the system of record.

Two valid paths exist:
1. Keep Supabase Auth/Postgres. Select a supported Supabase region, configure its available HA/PITR/backup features, and accept that multi-region database failover and standby topology are provider-managed and constrained by the selected plan.
2. Move the system of record to Amazon Aurora PostgreSQL with an Aurora Replica in a second AZ and Aurora Global Database secondary clusters in two additional regions. Replace or federate Supabase Auth with an AWS-compatible identity service, and migrate storage, RLS, migrations, and Edge Functions accordingly.

Do not run split-brain writes across independent regional databases. Use one writer, explicit failover promotion, tested RPO/RTO, and read-only regional replicas. This repository remains on path 1 until an explicit migration decision is approved.

## Identity, MFA, and authorization

- Supabase Auth remains the current identity provider.
- Require phishing-resistant WebAuthn/passkeys where supported; require TOTP authenticator MFA as the deployable baseline. AAL2 must be required by server-side policy for every volunteer session and all privileged actions. Enrollment must be enforced before access to volunteer data; do not treat a UI prompt as enforcement.
- Admin users must use hardware-backed passkeys or TOTP plus VPN and device controls. The private admin service must independently validate role and MFA assurance on every request.
- Credflare is the identity-proofing workflow only. It is not the login provider, MFA factor, or role-grant mechanism. Verification results are fetched server-to-server. A completed case does not automatically grant membership or administrative roles.
- Directors have read-only access to administrative records. The manager may perform operational changes. Role assignment is a separate audited process; never allow users to grant themselves roles.

## Data, encryption, retention, and backups

- Encrypt all EBS, RDS/Aurora, S3, EFS, and backup storage with customer-managed KMS keys where practical. Use TLS in transit. S3 Block Public Access, bucket-owner-enforced object ownership, versioning, and restrictive bucket policies are mandatory.
- Separate production, backup, evidence/media, and archive buckets/accounts. Backups must not share the same administrative blast radius as primary data. Use cross-account replication and Object Lock where legal and operationally appropriate.
- Run application-consistent backups at 00:00 and 12:00 UTC (twice daily), verify completion, and test restores. After 30 days, transition eligible backup objects to S3 Glacier storage classes; retain archive copies for five years, then expire only after legal-hold and records-policy checks. Lifecycle transitions do not replace backup integrity testing.
- Apply retention labels by data class. Five-year retention is a proposed default for backup archives, not blanket retention for identity documents, biometrics, volunteer contact data, or forum content. Do not store Credflare source documents or biometrics in this application. Adopt a data minimization, deletion, legal-hold, and consent policy before launch.
- Keep KMS keys, credentials, and signing material out of images, source control, and frontend bundles. Use Secrets Manager/Parameter Store and workload identity.

## Post-quantum cryptography

Use a crypto-agility design rather than claiming that all current AWS services are post-quantum end-to-end. Track current AWS support for hybrid post-quantum TLS at each ingress, service mesh, API, database, VPN, and client boundary. Enable standardized hybrid key establishment (for example, ML-KEM) only where the complete client-to-service path supports it and interoperability has been tested. Use ML-DSA for new application-level signatures only after library, key-management, and verification interoperability review. Do not invent custom cryptography or silently downgrade classical security. Record algorithm identifiers and key versions to support rotation.

## Operations

- Three-region synthetic checks, regional health alarms, autoscaling, centralized logs/metrics/traces, WAF/rate limits, DDoS protections, incident runbooks, and on-call ownership.
- Define and test recovery objectives, failover authority, database promotion, backup restoration, and regional evacuation.
- Require infrastructure-as-code review, least-privilege deployment roles, signed artifacts, dependency scanning, secret scanning, and staged rollouts.
- Conference links are private data. Store provider credentials in Secrets Manager; issue time-limited participant links where the provider supports them. Do not expose host credentials in calendar records.

## Explicitly not deployed by this repository change

This document is a target architecture, not proof of infrastructure. No AWS accounts, VPCs, ALBs, ECS clusters, VPNs, databases, KMS keys, S3 buckets, backup plans, lifecycle rules, or regional deployments have been provisioned. The existing Supabase project is not linked or deployed. A production launch requires the database-path decision, security design review, Terraform implementation, deployment, load/failover tests, and restore drills.
