# Local development, verification and controlled releases

Canonical repository: [CommonWealth-Collective/CommonWealth-Collective](https://github.com/CommonWealth-Collective/CommonWealth-Collective). All commands here are intended for an isolated checkout with **synthetic data only**. They do not create or adopt bylaws, issue official volunteer letters, open public production enrollment, or deploy AWS infrastructure.

## Developer setup

Use Node 24, npm, modern Git with SHA-256 object support, and a local shell. The Git repository uses SHA-256 object identifiers. Do not truncate a source revision when comparing checkout identity.

```sh
git clone https://github.com/CommonWealth-Collective/CommonWealth-Collective.git
cd CommonWealth-Collective
git rev-parse HEAD
npm ci
npm test
npm run build
npm run dev
```

The root application is Vite/React/TypeScript. Without public Cognito pool/client identifiers it renders account services as unavailable; you can still inspect public/static pages. During development Vite proxies same-origin `/api/` to a loopback API on port 3001. Never add secrets to a Vite-prefixed variable or bundle; those are public build-time inputs.

Run the API tests and build from `apps/api` and admin tests/build from `apps/admin`:

```sh
npm --prefix apps/api ci
npm --prefix apps/api run test:coverage
npm --prefix apps/api run build
npm --prefix apps/admin ci
npm --prefix apps/admin run test:coverage
npm --prefix apps/admin run build
```

The API uses disposable embedded PostgreSQL in its integration fixtures; see [database bootstrap](../database/aurora/README.md). It exercises the real route handlers and transaction-scoped authorization without using live AWS. The admin UI is separate and must never be deployed into the public web bundle.

To run the actual API locally, configure the dedicated sandbox Cognito pool, database writer endpoint, TLS CA, role and exact allowed browser origin using [API configuration](../apps/api/README.md). Set `HOST=127.0.0.1 PORT=3001` for the local development proxy. Use a dedicated disposable least-privilege application database role, not a shared production secret. Do not disable certificate validation. For public test builds only, opt in to signup with the matching test deployment environment and test signup flag.

## Browser integration tests

The workflow builds two independent bundles and serves them on ports 4173 and 4174 under Playwright. Use matching synthetic public Cognito identifiers where the test harness expects them, not real volunteer accounts:

```sh
VITE_DEPLOYMENT_ENVIRONMENT=test VITE_TEST_SIGNUP_ENABLED=true VITE_COGNITO_USER_POOL_ID=us-west-2_example VITE_COGNITO_CLIENT_ID=exampleclientid npm run build
VITE_COGNITO_USER_POOL_ID=us-west-2_example VITE_COGNITO_CLIENT_ID=exampleclientid npm --prefix apps/admin run build
npx playwright install chromium
npm run test:browser
```

Run dependency audits and review the CI workflow/security results on the exact commit. Browser mocks and application fixtures do not prove live MFA, IAM authentication, cross-region routing, policy activation, or insurance/organizational status.

## Database migration workflow

The numbered SQL files are ordered migrations, not an idempotent install script for existing databases. Record the exact applied filenames and independently verified hashes in the deployment record; apply only reviewed outstanding migrations in filename order, using the intended migration identity. Use a disposable fixture for fresh-bootstrap and regression exercises; for existing environments inspect actual schema, role grants, ownership, RLS, dependencies and backup/restore readiness first. Do not recreate or reset the live schema to resolve drift. Take an approved recovery point, use stop-on-error, and verify RLS, migration integrity, application compatibility and rollback plans. See the [database guide](../database/aurora/README.md).

## AWS release stages

1. Confirm correct account, Region, approved test resource names and source commit.
2. Build a reviewed artifact with `scripts/package-preview-release.sh COMMIT OUTPUT_DIR`; it archives tracked files from the exact revision, not mutable working-tree changes. For private admin use the separate `scripts/package-admin-release.sh` from a clean exact checkout with the target public identifiers. Securely verify the source, checksums and artifact versions. Never package keys, PII, real certification assets or deployment credentials.
3. Upload the source using the approved private encrypted artifact bucket. Trigger CodeBuild against its pinned object version and immutable release tag. Check tests, dependency/security results and image scan findings; gate on approved image digests.
4. Inspect actual infrastructure and the CloudFormation change set before execution. Avoid replacing stateful resources or introducing public database/admin ingress. Preserve rollback artifacts and the previous verified release. Test authorization, anonymous published-only feeds and private route denial before exposing the preview.
5. Verify the deployment's real image digests, health, process isolation, negotiated TLS and HTTP behavior across apex, www and preview names. Check protected write agreement requirements and cross-account access prevention. See [isolated test foundation](../infra/aws/application-test/README.md).
6. Public production is a separate approved change, not implied by a successful test rollout. Keep genuine certificate issuance disabled, collect no actual volunteer data in preview, and retain the legal, privacy, operational, access review, backup and failover gates.

## Reporting security and correctness issues

Open non-sensitive issues in the canonical repository. Never post secrets, private contact data or real vulnerability exploit material publicly. Use [SECURITY.md](../SECURITY.md) for responsible reporting. Explain reproducer, affected version, expected behavior, observed behavior and regression evidence.
