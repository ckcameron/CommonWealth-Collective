# Aurora PostgreSQL Global Database

This Terraform stack defines:
- One writable Aurora PostgreSQL primary in us-west-2.
- An in-Region Aurora Replica in a second AZ as the warm standby.
- Two encrypted Aurora Global Database secondary clusters in us-east-1 and us-east-2.
- Two instances per secondary cluster for local AZ resilience.
- Region-local customer-managed KMS keys, private DB subnet groups, non-public instances, IAM database authentication, deletion protection, PostgreSQL logs, and 35-day automated backup retention.
- One global writer endpoint. Secondary clusters are read-only until an authorized managed regional failover promotes one.

The region choices are an initial proposal based on the Los Angeles focus, not a data-residency decision. Change them before apply if governance, member consent, or data-residency requirements call for different locations.

## Prerequisites

This stack intentionally consumes pre-existing network and key resources. Before planning/applying, provision in each region:
- A VPC with at least two private database subnets in distinct AZs.
- A DB security group allowing TCP/5432 only from private application/API security group(s).
- A customer-managed KMS key with RDS use permissions.
- A deployment role allowed to create RDS global clusters, cluster instances, subnet groups, and pass relevant service roles.

The example tfvars file is a template only. Confirm the Aurora PostgreSQL engine version is available in all three regions before planning.

## Operations and recovery

- Discover the stable Global Database writer endpoint after apply with `aws rds describe-global-clusters --global-cluster-identifier <global-cluster-id> --query 'GlobalClusters[0].Endpoint' --output text`. Configure this as DATABASE_HOST. Use region-local reader endpoints for read-only workloads.
- Configure application-side connection pooling and retry/reconnect logic. Existing connections are dropped during global failover/switchover.
- A regional outage requires an authorized managed failover. Cross-region replication is asynchronous; failover RPO is usually non-zero. Planned switchover synchronizes replicas before promotion.
- Keep the primary in-Region reader instance in a different AZ from the writer. Aurora storage is shared across AZs; the reader instance provides compute failover capacity.
- Monitor AuroraGlobalDBReplicationLag, instance health, freeable memory, connections, and failover events. Run scheduled regional failover and restore exercises.
- Do not enable writes on multiple independent regional clusters. Global write forwarding is deliberately not enabled by this baseline; retain one authoritative writer.

## Backups

Aurora automated backups are configured for 35-day point-in-time recovery. This is not the requested twice-daily five-year archive. A separate AWS Backup/S3 archive stack must be implemented with a backup vault in a separate account, two scheduled recovery points per day, restore testing, and an S3 export/archive process. Glacier transitions apply to exported backup objects, not native Aurora snapshots; an exported object in Glacier is not directly restorable as an Aurora snapshot.

## Apply

No resources are deployed by committing this Terraform. Run terraform fmt, init, validate, and inspect a plan with a reviewed AWS account and role. Do not apply until region availability, engine version, KMS keys, VPC networking, costs, and restore/failover runbooks are approved.

## Bootstrap credentials

Use Terraform 1.11 or newer. [Aurora-managed passwords are unavailable for global clusters](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/rds-secrets-manager.html). Before the initial plan, provision a dedicated Secrets Manager secret under a customer-managed key in the primary region. Store a JSON object with a password field containing a newly generated Aurora-compatible password. Supply only the ARN in configuration. The deployment role needs scoped GetSecretValue and KMS Decrypt. Runtime roles continue to use IAM authentication.

Terraform reads AWSCURRENT ephemerally and supplies the password through the write-only cluster argument. Keep the secret version stable between plan and apply. For a coordinated rotation retain the previous version, update the secret, increment master_password_revision, apply, and verify access before retiring the prior credential. A secret change alone does not change the database password. Ensure break-glass access in recovery regions before failover. Reconcile the promoted writer and Terraform state before any post-failover apply.
