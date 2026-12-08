# AWS infrastructure

The approved database topology is an Aurora PostgreSQL Global Database with a primary in us-west-2 and read-only secondary clusters in us-east-1 and us-east-2. See [production architecture](../../docs/production-architecture.md), the [Aurora Terraform stack](aurora-global/README.md), and the [three-region network stack](network/README.md).

## Implemented infrastructure code

The `aurora-global` Terraform root provisions:
- Encrypted Aurora PostgreSQL Global Database.
- Primary writer and second-AZ warm standby.
- Two secondary regional clusters, each with two instances across AZs.
- Cognito user pool with mandatory TOTP MFA.
- IAM database authentication and a generated master-user secret.

The `network` Terraform root provisions:
- One VPC in each of the three database regions.
- Public, private application, isolated database, and private administration subnets in at least two AZs per region.
- AZ-local NAT gateways for application and administration subnets (enabled by default).
- Hub-and-spoke cross-region VPC peering from the primary region to each secondary region.
- Private route-table entries across each peering connection; no east-to-east transitive route.

## Remaining infrastructure

- VPC interface/gateway endpoints and endpoint security groups.
- Private admin VPN/client access, internal-only admin ALB and separate admin service.
- ECS/Fargate clusters, ECR, public ALBs/WAF, Route 53, certificates, service autoscaling.
- Application and database security groups, including narrowly scoped cross-region DB access.
- Media buckets, isolated backup account/vault, twice-daily backup workflow, archive export and five-year retention.
- Remote Terraform state backend with encryption, locking, and restricted access.

## Deployment status

No AWS resources have been applied. The Terraform is an infrastructure definition only. Review CIDR overlap, AZ mappings, NAT cost, account/role boundaries, KMS keys, database ingress rules, and disaster-recovery procedures before any plan/apply.
