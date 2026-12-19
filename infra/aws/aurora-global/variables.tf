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
variable "engine_version" {
  description = "Pin to an Aurora PostgreSQL engine version supported in all three selected Regions."
  type        = string
  default     = "16.6"
}
variable "instance_class" {
  type    = string
  default = "db.r6g.large"
}
variable "database_name" {
  type    = string
  default = "commonwealth"
}
variable "master_username" {
  type    = string
  default = "cw_admin"
}
variable "backup_retention_days" {
  type    = number
  default = 35
}
variable "subnet_ids_by_region" {
  description = "Private DB subnet IDs; at least two AZs in each Region."
  type = object({
    primary   = list(string)
    secondary = list(string)
    tertiary  = list(string)
  })
}
variable "vpc_security_group_ids_by_region" {
  description = "Database security groups. Ingress must be limited to application/API security groups."
  type = object({
    primary   = list(string)
    secondary = list(string)
    tertiary  = list(string)
  })
}
variable "kms_key_arns_by_region" {
  description = "Region-local customer-managed KMS key ARNs for Aurora storage encryption."
  type = object({
    primary   = string
    secondary = string
    tertiary  = string
  })
}
variable "availability_zones_by_region" {
  description = "Two distinct AZ names in each selected Region."
  type = object({
    primary   = list(string)
    secondary = list(string)
    tertiary  = list(string)
  })
  validation {
    condition = alltrue([
      length(var.availability_zones_by_region.primary) >= 2,
      length(var.availability_zones_by_region.secondary) >= 2,
      length(var.availability_zones_by_region.tertiary) >= 2
    ])
    error_message = "Aurora requires at least two Availability Zones per regional cluster."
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

variable "cognito_domain_prefix" {
  description = "Unique managed-login domain prefix for this AWS account and environment."
  type        = string
}
variable "cognito_callback_urls" {
  description = "Exact HTTPS public-site root URLs; used for OAuth callback and logout."
  type        = list(string)
  validation {
    condition     = length(var.cognito_callback_urls) > 0 && alltrue([for url in var.cognito_callback_urls : can(regex("^https://[a-zA-Z0-9.-]+(:[0-9]+)?/$", url))])
    error_message = "Specify at least one HTTPS origin with a trailing slash and no query or fragment."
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
