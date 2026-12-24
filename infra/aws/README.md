# AWS infrastructure

The database topology is an Aurora PostgreSQL Global Database with a primary in us-west-2 and read-only secondary clusters in us-east-1 and us-east-2. See [production architecture](../../docs/production-architecture.md), the [Aurora Terraform stack](aurora-global/README.md), and the [three-region network stack](network/README.md).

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
- Direct peering between all three regions, with the eastern link restricted to application and database subnet routes.
- Regional API/admin/database security groups, with no direct API or admin ingress and PostgreSQL ingress restricted to the three regional app subnet ranges.
- Interface VPC endpoints for ECR, CloudWatch, Secrets Manager, STS, KMS, RDS control-plane APIs, and Systems Manager, plus S3 gateway endpoints.

The `admin-host` Terraform root provisions a dedicated, private EC2 administration server in the primary region. Nginx serves the admin SPA and proxies the local Cognito-authenticated API, which uses IAM database authentication to connect to Aurora. The instance has no public IP or SSH ingress; TCP/443 is limited to configured VPN CIDRs, IMDSv2 is mandatory, the root EBS volume is KMS-encrypted, and the host is managed through Systems Manager. It is a single-instance design and therefore remains a single point of failure.

The `compute` Terraform root provisions:
- Regional ECS clusters with Container Insights and API CloudWatch log groups.
- An immutable, scan-on-push, KMS-encrypted ECR repository in the primary region with replication to both secondary regions.
- A distinct ECS task execution role and wiring for the API runtime task role from the Aurora stack.

## Remaining infrastructure

- ECS/Fargate task definitions and services, public ALBs/WAF, Route 53, certificates, and service autoscaling.
- Hardened AMI and versioned private S3 release bundle for the admin host; private DNS and VPN client CIDRs; certificate provisioning/rotation.
- Media buckets, isolated backup account/vault, twice-daily independent backup workflow, archive export, 30-day Glacier transition, and five-year retention.
- Remote Terraform state backend with encryption, locking, and restricted access.
- Narrowed egress rules and endpoint policies, based on the final service dependency matrix.

## Deployment status

The production Terraform roots remain unapplied. Separately deployed CloudFormation test and shared infrastructure include the isolated Aurora test cluster, Cognito/ECR/build foundation, CloudFront private VPC origin, ALB, ECS test service, the public `commonwealthcollective.website` Route 53 zone, and encrypted CloudTrail/DNS audit foundation. The isolated test stack passed 15/15 anonymous HTTPS smoke checks. Custom hostname delegation, certificate issuance, production deployment, independent backups and restore verification remain pending. Review CIDR overlap, AZ mappings, NAT/endpoint cost, account/role boundaries, KMS keys, database ingress rules, and disaster-recovery procedures before any plan/apply.


## Account isolation
All four Terraform roots require the verified 12-digit `aws_account_id` input; every regional AWS provider is configured with `allowed_account_ids`. Verify the actual execution identity with `aws sts get-caller-identity` before initialization/plan and use isolated, account-specific state locations. Do not reuse another account's Terraform state. Examples deliberately contain an invalid placeholder. Always verify the intended AWS account before applying; do not reuse another account's state or deploy production without its approved cost and launch gates.
