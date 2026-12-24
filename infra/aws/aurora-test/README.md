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
while the cluster is idle. Remove the stack when the test is complete;
inventory retained snapshots and keys separately and only remove them after
confirming all recovery/retention obligations are met.

## Verify failover readiness

1. Wait for CloudFormation to finish. Confirm two available, private, encrypted instances in different zones using the cluster KMS key. Check that both cluster parameter groups are in sync and that exactly one DBClusterMember has IsClusterWriter set.
2. Use a privileged SSM session on the isolated test host for the following read-only probe. Replace the two arguments with the individual instance endpoints returned by RDS in writer, reader order. Keep the application on the cluster endpoint. Run the probe as the service user from the installed API directory.
3. Expect the writer to return readonly off and the standby to return readonly on. Both should report the certificate schema, TLS and a successful read. This checks reachability and database roles. It cannot establish a recovery time or prove automatic promotion.
4. Before a disruptive exercise, arrange a maintenance window, record a recoverable snapshot and confirm that no volunteer operations are in flight. Monitor API errors, replica lag and connection recovery. After promotion, rediscover the writer and run the same probes and the public smoke suite. Do not retry ambiguous writes without checking their transaction outcomes.

```sh
cd /opt/commonwealth/api
runuser -u commonwealth -- /usr/bin/node-24 --input-type=module - WRITER_HOST READER_HOST <<'NODE'
import pg from 'pg'
import {Signer} from '@aws-sdk/rds-signer'
import {readFileSync} from 'node:fs'
import {databaseTLS} from './dist/transport.js'

const hosts = process.argv.slice(2)
if (hosts.length !== 2 || new Set(hosts).size !== 2 ||
    hosts.some(host => !/^[a-z0-9-]+\.[a-z0-9]+\.us-west-2\.rds\.amazonaws\.com$/.test(host))) {
  throw Error('Supply two distinct regional instance endpoints')
}
for (const [index,host] of hosts.entries()) {
  const signer = new Signer({hostname:host, port:5432, username:'cw_api', region:'us-west-2'})
  const client = new pg.Client({
    host, user:'cw_api', database:'commonwealth', port:5432,
    password:()=>signer.getAuthToken(), connectionTimeoutMillis:7000, statement_timeout:5000,
    ssl:databaseTLS(readFileSync('/etc/commonwealth/rds-global-bundle.pem','utf8'),false)
  })
  try {
    await client.connect()
    const {rows:[row]} = await client.query("select current_setting('transaction_read_only') as readonly, to_regclass('public.certificate_proofs') is not null as migrated, 1 as probe")
    const socket = client.connection.stream
    console.log({...row, tls:socket.getProtocol(), group:socket.getEphemeralKeyInfo()?.name})
    if (row.readonly !== ['off','on'][index] || !row.migrated || row.probe !== 1) process.exitCode = 1
  } catch (error) {
    console.error('Probe failed',error.code || error.name)
    process.exitCode = 1
  } finally {
    await client.end()
  }
}
NODE
```
