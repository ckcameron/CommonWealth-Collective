# Isolated Aurora test stack

This CloudFormation root is **non-production only**, independent of the three-region
Terraform roots. It uses Aurora PostgreSQL 16.16 Serverless v2, one writer
and one tier-0 reader across two availability zones. Each instance scales
between 0.5 and 2 ACUs. The cluster incurs compute charges even when idle.
The logical names Writer and Standby describe initial placement only.
After promotion check DBClusterMembers.IsClusterWriter before maintenance.
The application must use the cluster writer endpoint. The production
global database remains separately managed by Terraform.

The test stack creates a rotating customer-managed KMS key for database storage
and the RDS-managed master secret. It enforces TLS for direct PostgreSQL
connections, enables IAM database authentication, and enables the IAM-authorized
RDS Data API for administration and test migrations without opening port 5432.
Data API access is governed separately by IAM privileges to the cluster,
the Secrets Manager secret and its KMS key. Use a separately scoped migration
role; never expose the master secret to the public application or a client.

This stack uses seven-day Aurora automated backup retention for disposable test
data and retains an encrypted DB snapshot on deletion/replacement. The KMS key
is retained so snapshots stay decryptable. Deletion protection is disabled
intentionally for this test environment only. No live volunteer data, production
backup/archive policy, public web application, VPN, or production standby
should be installed in this test stack.

## Validate

From the repository root:

```sh
cfn-lint --format json --regions us-west-2 --template infra/aws/aurora-test/template.json
cfn-guard validate --rules infra/aws/aurora-test/security.guard --data infra/aws/aurora-test/template.json --output-format json
python infra/aws/aurora-test/test_security.py -v
```

The pinned cfn-lint 1.64.0 registry omits Aurora PostgreSQL 16.16 although
the live RDS DescribeDBEngineVersions response includes it with minimum 0 ACU.
A resource-scoped E3690 suppression documents the discrepancy; do not
suppress other rules or deploy if the live API does not confirm the version.
Re-evaluate and remove the suppression when the registry is updated.
The Guard policy is a targeted test-stack policy, not a general security audit.
For expanded policy coverage see the
[AWS Guard rules registry](https://github.com/aws-cloudformation/aws-guard-rules-registry).

## Deployment and verification

Use the intended AWS account's short-lived authorized role. Verify with
`aws sts get-caller-identity --region us-west-2` and explicitly compare to the
approved account prior to every deployment operation. Do not copy Terraform state
or secrets from another account.

Create a CloudFormation change set for the stack `commonwealth-test-aurora` in
`us-west-2` with template.json, inspect the complete change set and validation
events, then execute only the reviewed change set. See
[CloudFormation pre-deployment validation](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/validate-stack-deployments.html).
Use the AWS console or authorized CLI profile to monitor resource creation.
Once available, verify the engine and serverless scaling settings,
KMS encryption, IAM authentication, private writer, no public network route,
seven-day backup retention, and RDS-managed secret status. Smoke-test using
a tightly scoped IAM principal through the Data API with `SELECT 1`.
Do not print credential values or store credentials in repository files.

Storage, backups, KMS, Secrets Manager, and active database usage can be billed
even though the writer can pause. Remove the stack when the test is complete;
inventory retained snapshots and keys separately and only remove them after
confirming all recovery/retention obligations are met.
