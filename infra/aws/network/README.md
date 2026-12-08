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

## Egress and cost

By default, one NAT Gateway and EIP are created per AZ in all three regions. This allows private application/admin subnets to reach external HTTPS services while avoiding cross-AZ NAT dependencies. NAT Gateways have hourly and data-processing charges. Database subnets have no NAT route. Set `enable_nat_gateways=false` only after every private workload dependency is reachable through VPC endpoints or an approved egress proxy; Credflare and other external integrations otherwise will fail.

This stack does not yet create VPC endpoints, VPN, ALBs, ECS, or application security groups. The admin subnet is private network placement, not a complete admin access control. A separate private ALB and VPN/client identity policy remain mandatory.

## Deployment order and database integration

1. Review CIDR overlap and AZ mappings.
2. Apply this stack in the intended AWS account.
3. Use `subnet_ids_by_region_and_tier.*.db` for the Aurora stack's private DB subnet groups.
4. Create database security groups that permit TCP/5432 only from approved API task security groups (including the primary-region API CIDR/security-group path over peering).
5. Deploy API services into app subnets. Do not place databases, API tasks, or admin services in public subnets.

No AWS resources are created by committing these files. Review the plan and NAT cost before applying.
