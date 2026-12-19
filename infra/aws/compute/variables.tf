variable "project_name" {
  type    = string
  default = "commonwealth"
}
variable "environment" {
  type    = string
  default = "production"
}
variable "primary_region" {
  type    = string
  default = "us-west-2"
}
variable "secondary_region" {
  type    = string
  default = "us-east-1"
}
variable "tertiary_region" {
  type    = string
  default = "us-east-2"
}
variable "api_task_role_arn" {
  description = "IAM task role ARN exported by the Aurora Global Database stack."
  type        = string
}
variable "primary_ecr_kms_key_arn" {
  description = "Customer-managed KMS key ARN in the primary region for ECR repository encryption."
  type        = string
}
variable "log_retention_days" {
  type    = number
  default = 90
  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653], var.log_retention_days)
    error_message = "Choose a CloudWatch Logs supported retention period."
  }
}
locals {
  name = "${var.project_name}-${var.environment}"
  tags = {
    Project     = "CommonWealthCollective"
    Environment = var.environment
    ManagedBy   = "Terraform"
    DataClass   = "Sensitive"
  }
}

variable "aws_account_id" {
  description = "Explicitly verified target AWS account ID. All regional providers reject other accounts."
  type        = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Supply the 12-digit target AWS account ID."
  }
}
