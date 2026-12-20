# Independent application recovery (production launch gate)

The CloudTrail audit bucket is **not** a database backup. Use two independent
recovery mechanisms; neither is enabled on the isolated public preview.

| Mechanism | Schedule | Retention / restore purpose |
|---|---|---|
| `recovery-plan.json` | 00:00 and 12:00 UTC | Native Aurora recovery points with an independent backup-vault copy; 35-day retention for fast instance recovery |
| `logical-schedule.json` + `logical_backup.py` | 00:00 and 12:00 UTC | PostgreSQL custom-format logical dumps, copied to two distinct encrypted S3 archives |
| `archive-bucket.json` | Lifecycle | Deploy once per approved destination account/region; Glacier Flexible Retrieval after 30 days, five-year lifecycle (1,827 days) |

AWS Backup snapshots are not S3 objects. An RDS snapshot export to Parquet
would not be a native Aurora restore point. The custom-format logical backup
instead uses `pg_dump` and can be restored with `pg_restore`. Native recovery
points preserve the faster cluster recovery path. Both workflows require
isolated restore rehearsals before launch.

## Deployment boundaries

- Deploy the native plan in the current Aurora writer region. Select the exact
  production cluster ARN and an existing narrowly scoped AWS Backup service
  role. Review the source and independently administered destination
  vault/account, KMS grants, Organizations cross-account backup configuration,
  and destination vault policy. Never assume cross-account copies work until
  the real recovery point reaches a completed state in the destination vault.
- Provision the two archive buckets separately in approved backup accounts or
  regions. The producer role needs only PutObject / multipart operations on
  logical-backups/* in those exact buckets, and KMS data-key/decrypt operations
  constrained to the target S3 service and encryption context. It has no
  permission to delete, read, list, or change archive objects or bucket policies.
  The archive key policy permits multipart KMS operations through S3; the
  producer's IAM policy must not grant GetObject, even in its own account.
- Enable S3 version-specific CloudTrail data events and encrypted access-log
  delivery for the two archive buckets, with independent monitoring. Do not
  enable object-body logging. Review Vault Lock / Object Lock retention against
  the organization's legal-hold and deletion policies before locking.
- Build and scan a dedicated non-root backup container containing a compatible
  PostgreSQL client, Python 3, AWS CLI v2, the trusted RDS CA bundle and
  `logical_backup.py`. Use an immutable image digest. The data scratch volume
  must be encrypted; never use a public subnet, public IP, shared application
  filesystem or unencrypted local volume.
- Create a dedicated IAM-authenticated `cw_backup` database login with read-only
  catalog/data permissions and the **explicitly reviewed** ability to dump every
  RLS-protected table. The default pg_dump row_security=off mode deliberately
  errors if the role would silently omit protected rows. Never grant this role
  to the web, private-admin or Credflare service. Use the regional Aurora
  **writer** endpoint; after authorized regional promotion, reconcile the
  scheduled task, endpoint, IAM rds-db:connect resource and native plan.
- Configure the exact task definition revision and Scheduler role. Scope its
  ecs:RunTask permission to that task and cluster, iam:PassRole to the specific
  backup/execution roles, and trust policy to Scheduler with source-account and
  source-ARN conditions. The logical schedule defaults to DISABLED.
- Wire EventBridge ECS task state changes and AWS Backup job notifications into
  encrypted alarms and verify that missing/failed backups alert the manager.
  Scheduler successful invocation only means RunTask was accepted, not that
  a backup completed. Require two successful copies and manifests. Monitor
  overlapping runs, timeouts and age of last verified recovery point.

## Backup task environment

Set these values from verified production resources, not user data:

- BACKUP_DATABASE_HOST (canonical regional writer endpoint)
- BACKUP_DATABASE_REGION, BACKUP_DATABASE_NAME, BACKUP_DATABASE_USER=cw_backup
- BACKUP_RDS_CA (path to trusted RDS global CA bundle)
- BACKUP_ENCRYPTED_SCRATCH (encrypted task-volume mount)
- BACKUP_BUCKET_A, BACKUP_REGION_A, BACKUP_KMS_KEY_A
- BACKUP_BUCKET_B, BACKUP_REGION_B, BACKUP_KMS_KEY_B

The two destinations must be distinct; the design requires independent
administrative control, not merely different names. The worker creates a
unique immutable object prefix, verifies the dump catalog, computes SHA-256,
uploads both encrypted files, and only then uploads completion manifests.
Incomplete or failed jobs must not count toward the 12-hour objective.
Recovery operators verify the checksum, restore to an isolated Aurora cluster
with necessary roles and extensions, exercise RLS/authentication and compare
record counts. Glacier objects must be rehydrated before use. No actual
volunteer records are transmitted by unit tests.

## Validation

```sh
for template in recovery-plan archive-bucket logical-schedule; do
  cfn-lint --regions us-west-2 --template "infra/aws/backup/${template}.json"
  cfn-guard validate --rules infra/aws/backup/security.guard --data "infra/aws/backup/${template}.json"
done
python -m unittest discover -s infra/aws/backup -v
```

This is deployment source, not proof of live backup completion. The role,
vaults, isolated archive accounts, task image, alerts, restore tests and
cost authorization are prerequisites. Charges include AWS Backup recovery
points/copy/restore, Fargate runtime, KMS requests, S3 storage and Glacier
transition/retrieval per-object charges, and inter-region/account transfer
where applicable. Review actual workload volumes and current pricing:
https://aws.amazon.com/backup/pricing/ and https://aws.amazon.com/s3/pricing/.

References:
- https://docs.aws.amazon.com/aws-backup/latest/devguide/whatisbackup.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/security-considerations.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/USER_ExportSnapshot.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html
- https://www.postgresql.org/docs/current/app-pgdump.html
