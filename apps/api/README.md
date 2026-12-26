# Aurora API service

This is the server-side boundary between Cognito, the React application, and Aurora PostgreSQL. Browser code must never receive database credentials or connect to the database directly.

## Implemented foundation

- Cognito access-token verification with user-pool ID and app-client ID pinned in configuration.
- Helmet, explicit CORS origin allowlist, request-size limit, and rate limiting.
- Readiness/liveness endpoints.
- IAM database authentication through the AWS RDS Signer.
- TLS with a required trusted RDS CA bundle.
- Transaction-scoped Cognito subject, internal user UUID, and database role context.
- Public announcements and events, authenticated member workspaces, and role-restricted operations. See the [route contract](../../docs/api-feature-contract.md).

## Required environment

- COGNITO_USER_POOL_ID
- COGNITO_APP_CLIENT_ID
- DATABASE_HOST (the writer endpoint, not a reader endpoint)
- DATABASE_TOPOLOGY=global (default; AURORA_GLOBAL_CLUSTER_ID required); regional-test is explicitly test-only and requires DEPLOYMENT_ENVIRONMENT=test and DATABASE_REGION
- AURORA_GLOBAL_CLUSTER_ID (global topology only)
- RDS_CONTROL_REGIONS (comma-separated Regions queried for the current writer; defaults to the three configured Regions)
- DATABASE_NAME (default commonwealth)
- DATABASE_USER (default cw_api)
- DATABASE_SSL_CA (path to the current AWS RDS CA bundle)
- APP_ORIGINS (comma-separated exact allowed browser origins)
- DATABASE_AUTH_MODE=iam (default)
- DATABASE_POOL_MAX (default 12)
- PORT (default 8080)
- API_SURFACE=private only on the isolated admin host; unset on public services (administrative routes return 404).

For local-only development, DATABASE_AUTH_MODE=password and DATABASE_PASSWORD may be used with a dedicated non-production database role. Do not use the cluster master user for the application.

## Trust and transaction rules

The API verifies the Cognito access token before mapping the subject. It sets app.cognito_sub within a transaction, resolves the application UUID, then sets app.user_id and database-derived app.roles. All settings use transaction-local semantics and the same checked-out database connection. The transaction is committed or rolled back before the connection returns to the pool.

Do not accept user IDs or roles from request bodies, query strings, or headers. Do not add a general-purpose endpoint that forwards arbitrary SQL. Keep each feature endpoint's SQL parameterized and its fields explicitly allowlisted. Director/manager permissions must be checked by database policy and application authorization, not by hiding buttons.

## Incomplete

Genuine issuance requires the private signature asset and key approval. Signed HTML is implemented; digitally signed PDF is not. Meeting recording storage is implemented with private S3 and short-lived authorized URLs; other media flows and live integration must be verified against the exact release. Run `npm ci && npm run test:coverage` in this directory for offline API, authorization and database checks.

For global topology, the API discovers the current writer Region from the Aurora Global Database control plane before generating each IAM token, while using the stable global writer endpoint as the token hostname. The ECS task role must have rds:DescribeGlobalClusters and rds-db:connect permissions for every regional cluster resource ID. This follows the current AWS-recommended pattern; discovery caching, cross-region network reachability, and a real failover still require integration testing.
