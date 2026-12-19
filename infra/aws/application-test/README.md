# Isolated application-test foundation (us-west-2)

The foundation provisions a private, encrypted and versioned source bucket;
two immutable, KMS-encrypted, scan-on-push ECR repositories; an on-demand
CodeBuild project with repository-specific push permissions; and a separate
invitation-only Cognito pool with required software-token MFA. It does not
provision a public endpoint, modify the database security group, or grant the
build role any database/runtime/deployment rights.

Validate the template locally:

    cfn-lint --regions us-west-2 --template infra/aws/application-test/foundation.json
    cfn-guard validate --rules infra/aws/application-test/foundation.guard --data infra/aws/application-test/foundation.json

Check the actual AWS account and region before applying. Use CloudFormation
pre-deployment validation and inspect operation events. Stateful resources
are retained on deletion; the pool also has deletion protection.

For each release, package an audited snapshot of tracked application source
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

No public signup, real volunteer data, founder signature, valid certification,
or production credentials are permitted in this test environment. The public
API denies /api/admin, independently of nginx. Production deployment requires
a separately secured private administrative host, full TLS, global Aurora,
secondary regional services, approved DNS, audit logging, and Credflare
integration.
