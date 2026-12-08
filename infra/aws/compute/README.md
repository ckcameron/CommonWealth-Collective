# Regional ECS and container registry foundation

Creates an ECS Fargate cluster, API CloudWatch log group, and baseline task-execution role in each application region. The primary region owns the KMS-encrypted, immutable ECR repository; ECR registry replication copies matching images to the two secondary regions.

## Resources

- ECS clusters in us-west-2, us-east-1, and us-east-2 with Container Insights enabled.
- Regional API log groups with configurable retention (90 days by default).
- Primary-region ECR repository with immutable tags, scan-on-push, KMS encryption, and lifecycle cleanup.
- ECR registry replication for the API repository to both secondary regions.
- ECS task execution role with the AWS-managed ECR pull and CloudWatch Logs permissions.
- Input/output wiring for the API task role created by the Aurora stack. The task role and execution role are intentionally distinct.

## Inputs

- `api_task_role_arn`: output `api_task_role_arn` from `infra/aws/aurora-global`.
- `primary_ecr_kms_key_arn`: customer-managed key in us-west-2. Its key policy must permit ECR to use it.
- Region selection and log retention.

## Build and deployment boundary

This stack does not create task definitions, ECS services, load balancers, autoscaling, or public/private ingress. No image is built or pushed by Terraform. Push an immutable image tag to the primary repository; ECR replication creates the matching repository in the secondary registries when the image is replicated. Verify replication status before deploying secondary-region services.

The ECS task execution role is for image pulls and log delivery. The separate API task role is for application runtime AWS permissions, including Aurora IAM authentication. Do not attach the execution role as the task role or grant database access to the execution role.

No AWS resources have been applied. Review KMS key policy, ECR replication behavior, task-role permissions, and log retention before deployment.
