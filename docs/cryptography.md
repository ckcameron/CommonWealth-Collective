# Cryptography and release checks

The preview is for synthetic data. Do not treat TLS 1.3, a PQ-capable policy, DNSSEC, a screenshot of a signature or a successful readiness probe as evidence of end-to-end post-quantum protection.

## Transport

Inspect the viewer key exchange from CloudFront-Viewer-TLS-Details on /healthz. Nginx logs only the sample, negotiated backend group and protocol there. The viewer is the peer connecting to CloudFront, possibly a proxy. Never use this header for authorization. Keep the ordinary authenticated request policy separate. Review database_tls events separately. Unknown groups do not count as hybrid. Enable DATABASE_REQUIRE_HYBRID=true only after the writer and every failover candidate pass a connection and read test. This requires TLS 1.3 and X25519MLKEM768. Use Node 24 with OpenSSL 3.5 or newer. Never disable RDS certificate validation to pass a test.

The regional ALB offers a hybrid-compatible policy. The private CloudFront origin uses HTTPS with TLS 1.2 compatibility. The ALB does not validate target certificates. Keep task security group ingress restricted to the ALB. DNSSEC, DKIM, ACM authentication, Cognito, SSM, provider APIs and clients are independent dependencies. Reassess each at release and after provider updates.

### Evidence from the preview

At 04:49:08 UTC on 25 December 2026, three cache misses on /healthz across the apex, www and preview produced three full viewer handshakes, three successful ALB connection records and three backend samples. Each hop showed TLS 1.3 with X25519MLKEM768. Viewer authentication used RSA-2048 with RSA-PSS. This sample establishes capability for those requests. Other clients and fallback paths may negotiate differently.

To repeat the origin check, use a private regional bucket for temporary ALB connection logs. Compare the probe timestamps with successful records and inspect field 13 (tls_keyexchange). Match the same time window in the backend tls_sample events. Record aggregate outcomes, then revert temporary logging. See [AWS connection log fields](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-connection-logs.html).

### KMS release check

The contact and signing clients require TLS 1.3 with X25519MLKEM768. Use Node 24 with OpenSSL 3.5 or later. Before rollout in each region, test the writer using a synthetic UUID and a non-deliverable address. Decrypt a fresh copy of the encrypted row on the private reader through its VPC endpoint. openContact mutates its input. Use a new copy for each negative test. Check the request IDs against CloudTrail tlsDetails.keyExchange for GenerateDataKey and Decrypt. Keep the private contact reader decrypt-only. A failed handshake blocks the operation. Roll back the affected release if necessary and keep certificate validation enabled.

## Private contacts

Provision a symmetric KMS key per environment with annual rotation. Grant GenerateDataKey and Decrypt to the contact writer and only Decrypt to the private reader for encryption context purpose=volunteer-contact-v1, with the user UUID bound as owner. Provide a private KMS endpoint for isolated readers. Set CONTACT_KEY_ARN to an immutable ARN on every reader before switching writers. The versioned envelope occupies the email text column with the two other columns null. Each write uses a fresh data key and IV. No external consumer should interpret the column as a deliverable email address.

Use CONTACT_MIGRATION_READ=true only during legacy migration. Read and re-save existing rows under a reviewed migration role, verify row counts and decryptability, then turn this flag off. The test-only plaintext path requires DEPLOYMENT_ENVIRONMENT=test. For key replacement, put the old ARN in CONTACT_PREVIOUS_KEY_ARNS on every reader before switching the current ARN. Retain old keys for snapshots. This layer covers volunteer contact fields only. Account email, narratives and logs require separate classification.

## Certificate rollout

Apply database/aurora/009_certificate_proofs.sql with the schema owner. Set CERTIFICATE_STATUS_ENABLED=true after migration on the public API. The private API requires an immutable ML_DSA_87 KMS key ARN in CERTIFICATION_KEY_ARN and GetPublicKey, Sign and Verify on that key only. Never grant signing access to the public API. Keep production authentication, self-reported name matching, required artwork and hour-approval gates intact. For rotation create a new key and publish both public keys before changing the signer. Pin the trusted SPKI through an independent channel. Publish CERTIFICATION_PUBLIC_KEYS_JSON as an array of objects with id (key ARN) and spki (base64 DER) at /api/public/certificate-keys. Never publish a private key.

Use Node 24.8+ with OpenSSL 3.5. Verify the exact downloaded HTML offline before opening. Do not use a reserialized or printed copy.

    node scripts/verify-certificate.mjs record.html trusted-ml-dsa-87.pem

Compare the reported SHA-384 digest and key ID to /api/public/certificates/UUID. Only an issued response with matching fields establishes current status. The QR is a locator. A missing response gives no assurance. Revoke using an authenticated manager POST to /api/admin/certificates/UUID/revoke. The proof and revocation tables are append-only for the runtime. Preserve copies in independent immutable storage for protection against a compromised database owner.

For archival countersigning, use an independently provisioned encrypted SLH-DSA-SHA2-256s private PEM on an offline machine. Supply the exact passphrase bytes via descriptor 3. Keep the detached signature, document and both trusted public keys together.

    node scripts/verify-certificate.mjs record.html trusted.pem seal private.pem record.sig 3<passphrase
    node scripts/verify-certificate.mjs record.html trusted.pem check archive-public.pem record.sig

Test recovery and verification after key rotation. Do not destroy any historical verification key. The offline command verifies integrity and authenticity only. It does not consult revocation records.

## Regional test templates

For a fresh deployment supply the same ContactKeyArn to both stacks. Supply CertificatePublicKeysJson to the runtime using only public verification material. Leave CertificateStatusEnabled false until migration 009 and the cw_api lookup privilege have been checked. Neither test role has signing rights. The private host uses the regional DNS entry of its own KMS endpoint so it does not redirect public container traffic.

Existing installations that cut over via parallel HTTPS resources use HttpsTask and HttpsService. Preserve their physical resource mappings and distribution aliases when applying these settings. Review the change set before execution to avoid replacing a live distribution or load balancer.
