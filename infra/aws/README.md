# AWS infrastructure

The approved topology is an Aurora PostgreSQL Global Database with a primary in us-west-2 and read-only secondary clusters in us-east-1 and us-east-2. See [production architecture](../../docs/production-architecture.md) and the [Aurora Terraform stack](aurora-global/README.md).

## Implemented infrastructure code

The aurora-global Terraform root provisions:
- Encrypted Aurora PostgreSQL Global Database.
- Primary writer and second-AZ warm standby.
- Two secondary regional clusters, each with two instances across AZs.
- Cognito user pool with mandatory TOTP MFA.
- IAM database authentication and a generated master-user secret.

## Prerequisites not yet provisioned

Terraform deliberately consumes network and key resources instead of guessing account-specific IDs. Create and review:
- AWS accounts/roles and state backend with encryption, locking, and restricted access.
- VPCs and at least two private DB subnets in each region.
- Database security groups allowing TCP/5432 only from private API task security groups.
- Region-local customer-managed KMS keys and key policies.
- AZ selections and a supported Aurora PostgreSQL engine version available in all regions.
- Backup account/vault, S3 archive bucket, and legal-hold/retention controls.
- Domain, certificates, VPN identity provider, and application deployment configuration.

No infrastructure has been applied. The Terraform files are code artifacts, not live AWS resources.
