# Regional private administration test host

This isolated AL2023 instance is a **test** deployment, not production HA. No ingress, public IP, SSH key, Internet gateway or NAT route. SSM Session Manager provides a fixed local port tunnel. The instance connects only to the regional test Aurora writer with the existing restricted `cw_api` IAM DB identity, AWS service endpoints and a restricted S3 gateway. Cognito private DNS applies VPC-wide, so public test tasks can also reach the Cognito endpoint; they cannot reach the other interface endpoints.

The browser app and API are separate from the public ECS tasks. Application authorization is still mandatory: directors read; managers/admins edit. The stack does not assign anyone AWS or application roles. The test host cannot issue official certificates. In production use a dedicated admin DB identity, separate account/network where feasible, a private CA or trusted TLS certificate, and HA private connectivity.

## Reproduce and validate

```sh
cd infra/aws/admin-test
python render.py
python -m unittest -v test_host
cfn-lint --regions us-west-2 --template host.json
cfn-guard validate --rules host.guard --data host.json
```

Use the existing test VPC, DB security group, public task security group and Cognito test pool/client. Select an AL2023 x86_64 AMI in us-west-2 and an unused isolated subnet CIDR. Pin the immutable S3 object version IDs and independently calculated SHA-256 digests of the admin release and official RDS CA bundle. The artifact role is limited to those two keys and their S3 KMS encryption context. Since the source bucket archives after 30 days, restore the required versions or stage a fresh verified release before replacing the host. Inspect CloudFormation changes before execution; after creation, check SSM online, cloud-init, listener addresses, strict TLS and API readiness. Stack completion alone is not proof of a running service.

## Access and verify

Only explicitly authorized manager/director AWS principals should receive `ssm:StartSession` for this instance and the stack's fixed port-forwarding session document; restrict their own session termination/resume permissions. Do not grant general shell/remote-forwarding documents to directors. AWS IAM and application RBAC are independent, and neither substitutes for the other.

With an authorized AWS session and the Session Manager plugin:

```sh
aws ssm start-session --region us-west-2 --target INSTANCE_ID --document-name SESSION_DOCUMENT
```

A manager must retrieve the **public** test certificate and its SHA-256 fingerprint through an authenticated administrative SSM operation, then verify the fingerprint and trust that cert for this test. Never disable TLS verification. Browse `https://localhost:8443`. This is a 90-day locally generated test certificate, not a production CA certificate. TLS is classical in this test; post-quantum deployment remains a separate audited production requirement.

Logs have five-year CloudWatch retention and are retained on stack deletion. The encrypted root disk is disposable, not the authoritative data store. No volunteer media or backups are stored there. Interface endpoints and EC2 incur recurring charges; remove this test stack when no longer needed (retained logs remain).
