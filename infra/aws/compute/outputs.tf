output "ecs_cluster_arns_by_region" {
  value = {
    primary   = aws_ecs_cluster.primary.arn
    secondary = aws_ecs_cluster.secondary.arn
    tertiary  = aws_ecs_cluster.tertiary.arn
  }
}
output "api_log_group_names_by_region" {
  value = {
    primary   = aws_cloudwatch_log_group.api_primary.name
    secondary = aws_cloudwatch_log_group.api_secondary.name
    tertiary  = aws_cloudwatch_log_group.api_tertiary.name
  }
}
output "api_ecr_repository_url_primary" {
  value = aws_ecr_repository.api.repository_url
}
output "api_ecr_repository_urls_by_region" {
  description = "The secondary URIs are created by ECR registry replication after the first matching image is pushed."
  value = {
    primary   = aws_ecr_repository.api.repository_url
    secondary = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.secondary_region}.amazonaws.com/${aws_ecr_repository.api.name}"
    tertiary  = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.tertiary_region}.amazonaws.com/${aws_ecr_repository.api.name}"
  }
}
output "ecs_execution_role_arn" {
  value = aws_iam_role.ecs_execution.arn
}
output "ecs_api_task_role_arn" {
  description = "Input task role passed from the Aurora stack; attach to API task definitions."
  value       = var.api_task_role_arn
}
