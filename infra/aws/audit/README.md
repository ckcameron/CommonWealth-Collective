# Control-plane audit infrastructure

Deploy in **us-east-1** only, using the intended AWS account's temporary credentials,
after validating the change set and confirming there is no existing multi-region or
organization trail that already meets the requirement. The stack provisions a multi-region
management-event CloudTrail (read and write), including global events and digest file
validation, a customer-managed rotating KMS key, and a dedicated private versioned
S3 bucket. Logs transition to Glacier Flexible Retrieval after 30 days, including objects smaller than 128 KB, and expire after 1,827 days.
Small archived objects incur per-object transition and archive overhead. Logs and keys
are retained on stack deletion. This is not the application data backup system and
does not provide immutable WORM retention.

The DNS query log group is KMS encrypted and retains queries for 30 days to limit
retention of resolver information. Its resource policy scopes delivery to the
existing public zone. Route 53 query logging must be attached separately to that
zone after the stack completes; **do not create or replace the hosted zone in this
stack**. Do not enable application request/body logging indiscriminately.

```sh
cfn-lint --regions us-east-1 --template infra/aws/audit/template.json
cfn-guard validate --rules infra/aws/audit/security.guard --data infra/aws/audit/template.json
python -m unittest discover -s infra/aws/audit -v
```

Before rollout, verify the key and bucket policies, compare the change set and
review costs (KMS, S3, query log ingestion/storage, CloudTrail extra copies).
After rollout, confirm CloudTrail GetTrailStatus reports logging and successful
delivery, verify a real log object is encrypted, then attach the Route 53 query
logging configuration using the pre-created group. Verify delivery before relying
on the audit trail. Configure alerts and authorized security recipients separately.

References:
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/create-kms-key-policy-for-cloudtrail.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/create-s3-bucket-policy-for-cloudtrail.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/query-logs.html
