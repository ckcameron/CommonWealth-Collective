# AWS infrastructure

The approved target topology and explicit Supabase/Aurora decision are documented in [production-architecture.md](../../docs/production-architecture.md).

This directory is reserved for Terraform modules. No deployable infrastructure is committed yet: creating partially configured public networking, identity, storage, or database resources without AWS account/region, domain, and database-path decisions would be unsafe.

Required inputs before Terraform implementation:
- AWS organization/account IDs and deployment role ARN.
- Primary and secondary region choices (minimum three).
- Public domain and certificate validation ownership.
- Decision to retain Supabase Postgres or migrate to Aurora PostgreSQL.
- VPN identity provider and CIDR plan.
- KMS key ownership, backup account, archive bucket, and retention/legal-hold policy.
