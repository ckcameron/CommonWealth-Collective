# Private administration EC2 host

This root provisions one dedicated EC2 instance in the primary region's private administration subnet. Nginx serves the separately built admin SPA and proxies /api/* to the existing Cognito-authenticated Fastify API on loopback. The API process on this same instance obtains short-lived Aurora IAM authentication tokens and connects to the Aurora Global Database writer endpoint. No database password is stored on the host.

## Trust boundaries

- One instance, no public IP, no SSH key, no inbound SSH, no internet-facing load balancer.
- TCP/443 ingress is limited to the explicitly supplied VPN client CIDRs. An empty list creates an SSM-only host with no inbound rules. Restrict board access to a port-forward-only Session Manager document (443), not an interactive shell or arbitrary remote-host forwarding; manager cloud IAM access is separately authorized. Nginx is the only network-facing process.
- API listens only on 127.0.0.1:8080. Admin static app and API run on the same host; API is a distinct unprivileged systemd service.
- Database access uses the non-owner cw_api IAM-authenticated database principal. Application role checks and PostgreSQL RLS remain mandatory; no superuser, master password, BYPASSRLS, or schema-owner credentials are used.
- The instance role has only SSM core, read access to one deployment bundle, read access to two TLS secrets, DescribeGlobalClusters, and rds-db:connect scoped to the three regional cw_api resource IDs.
- IMDSv2 is required with hop limit 1. EBS root volume is gp3 and KMS encrypted. Instance system-level status-check recovery is enabled.
- Nginx access logging records URI paths without query strings. Nginx access/error logs and API stdout/stderr are shipped to dedicated CloudWatch log groups with configurable retention (90 days by default); an optional customer-managed KMS key encrypts those log groups.
- Admin host subnet CIDR is admitted to PostgreSQL on each regional database security group so the Global Database writer endpoint remains reachable after a regional promotion through existing VPC peering routes.
- Cognito access tokens are held in page memory, not localStorage/sessionStorage. TOTP is required by the Cognito pool.

## AMI and release bundle contract

Supply a hardened AL2023 AMI with Nginx, Node.js 22, AWS CLI v2, SSM Agent, auditd, CloudWatch Agent, and the Amazon RDS global CA bundle at the configured path. The image must have SELinux enforcing, current security patches, no interactive SSH access, and a minimal package set.

Build the bundle with `VITE_COGNITO_USER_POOL_ID=<pool-id> VITE_COGNITO_CLIENT_ID=<client-id> bash scripts/package-admin-release.sh ./dist/releases`. The script builds the admin SPA and API in a temporary workspace, prunes API dev dependencies, excludes source maps and environment/private-key files, and writes a SHA-256 checksum. CI validates this package layout. The resulting gzip tar archive contains admin/index.html and Vite production assets, plus api/dist/server.js and production node_modules. It must contain no credentials, .env files, developer source maps, or private keys.

The package script does not upload to AWS. After reviewing the archive and checksum, set deployment_bundle_sha256 from the independently approved release digest. Bootstrap downloads into a root-only temporary directory and refuses extraction unless the expected SHA-256 matches. An operator must upload it to the versioned private S3 deployment bucket using a controlled AWS deployment role. No upload or deployment is performed by CI.

Build the admin SPA with VITE_COGNITO_USER_POOL_ID and VITE_COGNITO_CLIENT_ID matching the target user pool. These are public identifiers, not secrets. Upload the bundle to a versioned, private S3 bucket with SSE-KMS, Block Public Access, and a narrowly scoped bucket policy.

Store the TLS certificate chain and private key as separate Secrets Manager secrets. The certificate SAN must match private_admin_hostname; its private key is read at boot and written root-only. Restrict secret resource policies and KMS key policies to this instance role. Create a private DNS A record for private_admin_hostname pointing to the instance private IP, and ensure the VPN's DNS resolver can resolve the private zone.

## Inputs

Requires an existing primary-region VPC, private admin subnet, an already-deployed VPN and its routed client CIDRs or SSM-only access, VPC endpoint SG, Aurora database SGs and subnet CIDRs in all three regions, Aurora cluster resource IDs, global writer endpoint, Cognito IDs, deployment bundle location, TLS secrets, and EBS KMS key. This Terraform root does not create the VPN or private hosted zone.

The VPC endpoint SG must allow TCP/443 from the VPC; S3 access uses the existing gateway endpoint. SSM interface endpoints (ssm, ssmmessages, ec2messages) must exist in the VPC. Do not add NAT or unrestricted internet egress to the admin host.

## Availability limitation

A single EC2 instance is a single point of failure. The system-status recovery alarm can recover supported host failures but does not protect against AZ loss, application defects, or data-plane dependency failure. This single-instance design follows the requested deployment shape; production high availability requires a tested warm standby or an independently deployed second admin host with controlled failover.

Nginx syntax is checked in CI for both the public and private configurations. API and admin unit tests enforce line/function/branch coverage thresholds; the security workflow runs CodeQL, Gitleaks, and dependency review. No AWS resources are deployed by this module. Review the AMI, certificate secrets, VPN CIDRs, release artifact, KMS policies, and VPC routes before planning/applying.
