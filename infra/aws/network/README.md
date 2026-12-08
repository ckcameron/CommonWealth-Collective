# Three-region application network

Creates one VPC in each Aurora region: `us-west-2`, `us-east-1`, and `us-east-2`.

Each VPC has, in every configured AZ:
- Public edge subnet for internet-facing load balancers and NAT.
- Private application subnet for ECS tasks.
- Isolated database subnet with no default internet route.
- Private administration subnet, separate route table, and no public ingress path.

The primary VPC peers independently with each secondary VPC. Private route tables receive routes across each peering connection. Peering is non-transitive: the two secondary VPCs do not route to one another. Peering does not itself authorize traffic; security groups and network ACLs must still restrict access. The application API in a secondary region can reach the primary database over the peering connection. Regional failover to a secondary database keeps local application-to-database traffic within that VPC.

## CIDR and AZ requirements

Defaults are 10.20.0.0/16, 10.21.0.0/16, and 10.22.0.0/16. These are examples, not a claim that the ranges are unused. Check all VPN, office, peered, transit-gateway, and partner networks before apply. The subnet allocator reserves a /24 for each tier in each AZ; use no more than 64 AZ/tier slots per VPC. Supply two or more AZ names per region. AZ names are account-specific.

## Egress and endpoints

By default, one NAT Gateway and EIP are created per AZ in all three regions. This allows private application/admin subnets to reach external HTTPS services while avoiding cross-AZ NAT dependencies. NAT Gateways have hourly and data-processing charges. Database subnets have no NAT route. Set `enable_nat_gateways=false` only after every private workload dependency is reachable through VPC endpoints or an approved egress proxy; Credflare and other external integrations otherwise will fail.

When `enable_vpc_endpoints=true` (default), each region receives interface endpoints for ECR API, ECR Docker, CloudWatch Logs, Secrets Manager, STS, KMS, CloudWatch Monitoring, and the RDS control-plane API, Cognito User Pools (for private JWKS/JWT verification; keep the pool domainless for PrivateLink), and Systems Manager (ssm, ssmmessages, ec2messages) for private instance management. An S3 gateway endpoint is associated with app and admin route tables. Interface endpoints are placed in app subnets, one subnet per AZ; private admin workloads use the VPC's private DNS and local routing to those endpoint ENIs. Endpoint security groups accept TCP/443 only from the local VPC CIDR. Endpoint policies are not yet narrowed to specific repositories, buckets, or secrets; IAM policies remain the authorization boundary.

The endpoint set incurs per-AZ hourly and data-processing charges. NAT and endpoint costs multiply across three regions. Use a cost estimate before deployment.

## Security groups and database integration

The stack creates:
- API task security groups with no ingress rules.
- Admin service security groups with no ingress rules; a future private ALB must be the only ingress source.
- Database security groups permitting TCP/5432 from the app-subnet CIDRs in all three regions. This is necessary for application continuity after Global Database promotion, because cross-region security-group references are not used.
- Interface endpoint security groups accepting TCP/443 from the local VPC CIDR.

The API/admin security groups currently retain broad outbound rules to support AWS endpoints, database access, and external integrations. Tighten outbound rules after the service dependency matrix and private ALB/VPN topology are finalized. The database rule is subnet-CIDR scoped, not task-SG scoped; use dedicated task subnets or prefix-list/managed security-group rules if stricter isolation is required.

## Deployment order and database integration

1. Review CIDR overlap and AZ mappings.
2. Apply this stack in the intended AWS account.
3. Use `subnet_ids_by_region_and_tier.*.db` for Aurora private DB subnet groups.
4. Supply `database_security_group_ids_by_region` to the Aurora stack's `vpc_security_group_ids_by_region` input.
5. Deploy API services into app subnets and attach the matching regional API task security group. Do not place databases, API tasks, or admin services in public subnets.
6. Add the private ALB, VPN/client access, and admin ingress rules as separate reviewed changes.

The Systems Manager endpoints are required for private EC2 administration hosts; no inbound SSH or public IP should be introduced as a workaround. No AWS resources are created by committing these files. Review CIDR overlap, AZ mappings, NAT/endpoint cost, account boundaries, and database ingress before any plan/apply.
