# Isolated application-test foundation (us-west-2)

The foundation provisions a private, encrypted and versioned source bucket;
two immutable, KMS-encrypted, scan-on-push ECR repositories; an on-demand
CodeBuild project with repository-specific push permissions; and a separate
Cognito pool with required software-token MFA (invitations only by default). It does not
provision a public endpoint, modify the database security group, or grant the
build role any database/runtime/deployment rights.

Validate the template locally:

    cfn-lint --regions us-west-2 --template infra/aws/application-test/foundation.json
    cfn-guard validate --rules infra/aws/application-test/foundation.guard --data infra/aws/application-test/foundation.json

Check the actual AWS account and region before applying. Use CloudFormation
pre-deployment validation and inspect operation events. Stateful resources
are retained on deletion; the pool also has deletion protection.

For each release, run `bash scripts/package-preview-release.sh COMMIT OUTPUT_DIR` from a verified checkout. It packages the exact tracked revision, checks archive integrity and rejects missing SQL regression fixtures, keys, environment files, symlinks and dependency trees. Do not assemble source ZIPs manually. Package an audited snapshot of tracked application source
(exclude .git, node_modules, dist, .env, credentials, private signing assets and
volunteer information). Include both lockfiles and the buildspec. Upload it
under source/<release>.zip to the private source bucket and start the project
with a matching S3 source location override and immutable RELEASE_TAG
(test-<12-or-more-hex-digits>). The build runs tests, coverage and dependency
audits and pushes only if compilation and nginx config validation succeed.
Inspect ECR findings and use image digests for the subsequent ECS deployment;
do not deploy vulnerable or unscanned images.

The public container serves the web client on 8081 and forwards /api/ to an API
sidecar on 127.0.0.1:8080. Both processes run without root. The API accepts
DATABASE_TOPOLOGY=regional-test only with DEPLOYMENT_ENVIRONMENT=test and
a matching canonical Aurora writer endpoint. Global topology remains the
default. The runtime must supply its own least-privileged rds-db:connect role
and the test database SG must allow only that runtime SG on 5432.

No real volunteer data, founder signature, valid certification,
or production credentials are permitted in this test environment. The public
API denies /api/admin, independently of nginx. Production deployment requires
a separately secured private administrative host, full TLS, global Aurora,
secondary regional services, approved DNS, audit logging, and volunteer profile workflows
integration.

## Runtime preview (not production)
`runtime.json` is a separate change set that incurs recurring NAT, ALB and
Fargate charges. It consumes test database networking parameters, the two
scanned image digests, and the foundation's Cognito IDs. It creates a separate
NAT subnet and two private runtime subnets, never modifies the existing DB
route tables, and allows PostgreSQL from the task security group only.
The regional template starts two tasks with AZ rebalancing. CPU (60%) and
memory (70%) target tracking scale the service between two and six tasks.
One NAT gateway remains a regional test dependency.

Delegate `commonwealthcollective.website` at the registrar first. Pass the same public zone ID as `OriginZoneId` and `PreviewHostedZoneId` when using a custom preview. Use
`origin.commonwealthcollective.website` for OriginHostname. The stack
requests a regional DNS-validated ACM certificate for the internal ALB and
creates the matching alias. The public DNS alias resolves to private addresses.
Keep the us-east-1 viewer certificate separate. CloudFront requires HTTPS to
the ALB. The ALB uses HTTPS for both health checks and web requests. Each
new task generates its own local key. ALB does not validate target certificates,
so the target SG must remain restricted to the ALB. Only the in-task API
connection uses loopback HTTP.

Do not switch the live target protocol against old HTTP-only containers.
Use the new web image and a parallel HTTPS target group and listener during
migration. Verify the new targets in distinct AZs before switching CloudFront,
then retire the old listener after edge propagation. Review replacements and
keep the old service available for rollback. This file describes the final
regional configuration, not a zero-downtime in-place migration.

Before executing any runtime change set run the release gate:
    python infra/aws/application-test/check_release.py --account ACCOUNT_ID --tag test-RELEASE_HASH

The gate rejects incomplete and high/critical image scans. Deploy immutable
digests, not mutable base tags. The first build with nginx:1.28-alpine and
node:22-alpine failed ECR's security gate; never deploy those images. Replace
the base images, rebuild and rescan, and assess any remaining findings.
After launch check HTTPS, the public announcements, events and directory
responses, readiness, 404 on administrative routes (even authenticated),
401 on other protected routes, and database network isolation. Narrow the
ALB ingress from the AWS CloudFront prefix list to the CloudFront-managed
private-origin security group after creation. Do not expose admin endpoints.

## Temporary DNS preview

The optional `PreviewHostname` can only be the approved delegated
`preview.commonwealthcollective.website` hostname. Use the existing public zone for
`commonwealthcollective.website` and validate a non-exportable ACM certificate in us-east-1. Supply the **issued**
certificate ARN and delegated hosted-zone ID along with the exact hostname
on a reviewed update change set. Do not point the hostname at the
distribution before the certificate is deployed. The conditional A and AAAA
aliases track the distribution; CloudFront requires TLS 1.3 for this custom
hostname. The default initial preview uses CloudFront's default certificate.
The preview remains synthetic-data-only and no-index, including when registration is open.
The apex and `www` presently point to the explicitly labeled test environment by design. Do not assume a particular distribution or routing remains current: confirm the actual aliases and deployed revision before making changes. A production cutover is a distinct, authorized and reviewed release.

After CloudFront reports the VPC origin deployed, use the exact
`CloudFront-VPCOrigins-Service-SG` ID from the runtime VPC as the
`CloudFrontOriginServiceGroup` parameter. This replaces the bootstrap
regional CloudFront prefix-list ingress with the service-managed SG.
Verify origin reachability after the change and roll back if necessary.

## Volunteer signup test modes

For open synthetic testing, explicitly set `OpenTestSignup=true` on the
foundation and leave `TestSignupMailbox` blank. Cognito accepts registrations
from any email address, continues to require email confirmation and TOTP, and
does not invoke the controlled signup gate. The gate log group is retained for audit history. There is no real volunteer
enrollment or permission elevation; the operator is responsible for test user
management.

For controlled testing, set `OpenTestSignup=false` and the foundation's optional
`TestSignupMailbox` parameter to an authorized
Gmail mailbox (do not commit the address). The pre-signup trigger permits only
that mailbox's `+cwtest-<identifier>` aliases, with a 1–32 character lowercase
alphanumeric/hyphen identifier. Existing administrator invitations remain
supported. The trigger never auto-confirms an account or verifies email.
Cognito requires its normal email code, password policy and TOTP enrollment.
When open signup is false, a blank mailbox disables self-registration and removes the test-only trigger.
The public site must be built with `TEST_SIGNUP_ENABLED=true` in CodeBuild
only when the authorized signup mode is enabled; this flag exposes the signup link
but does not authorize registration. New subjects remain ordinary volunteers
without membership/admin roles. Use fictional names and activities only.

## Private volunteer profile media (optional test stack)

After reviewing and applying migration 016, provision `profile-media.json` with the exact approved HTTPS preview origins (comma-separated in `PreviewOrigins`) and the existing public API task role name. Its dedicated S3 bucket blocks public access, enforces TLS and its own KMS key, enables versioning, and scopes storage grants to the test prefix only. The runtime requires both `ProfileMediaBucket` and `ProfileMediaKmsKeyArn`; blank parameters disable uploads. Do not reuse meeting-archive storage or grant admins broad storage permissions. Migration 017 enables the structured exchange. Check both migrations on a disposable database, check CloudFormation lint/guard and change sets, and test with fictional media only. See [profile media](../../../docs/profile-media.md) and [skill exchange](../../../docs/skill-exchange.md).
