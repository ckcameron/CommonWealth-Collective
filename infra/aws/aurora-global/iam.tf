data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}

resource "aws_iam_role" "api_task" {
  name = "${local.name}-api-task"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action = "sts:AssumeRole"
    }]
  })
  tags = local.tags
}

resource "aws_iam_role_policy" "api_aurora_iam_auth" {
  name = "${local.name}-aurora-iam-auth"
  role = aws_iam_role.api_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ConnectToAnyPromotableRegionalCluster"
        Effect   = "Allow"
        Action   = ["rds-db:connect"]
        Resource = [
          "arn:${data.aws_partition.current.partition}:rds-db:${var.primary_region}:${data.aws_caller_identity.current.account_id}:dbuser:${aws_rds_cluster.primary.cluster_resource_id}/cw_api",
          "arn:${data.aws_partition.current.partition}:rds-db:${var.secondary_region}:${data.aws_caller_identity.current.account_id}:dbuser:${aws_rds_cluster.secondary.cluster_resource_id}/cw_api",
          "arn:${data.aws_partition.current.partition}:rds-db:${var.tertiary_region}:${data.aws_caller_identity.current.account_id}:dbuser:${aws_rds_cluster.tertiary.cluster_resource_id}/cw_api"
        ]
      },
      {
        Sid      = "DiscoverCurrentGlobalWriter"
        Effect   = "Allow"
        Action   = ["rds:DescribeGlobalClusters"]
        Resource = "*"
      }
    ]
  })
  depends_on = [
    aws_rds_cluster.primary,
    aws_rds_cluster.secondary,
    aws_rds_cluster.tertiary
  ]
}

output "api_task_role_arn" {
  description = "Attach this role to the ECS API task definition; do not use it as the ECS execution role."
  value       = aws_iam_role.api_task.arn
}
