variable "project_name" {
  type    = string
  default = "commonwealth"
}
variable "environment" {
  type    = string
  default = "production"
}
variable "region" {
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
variable "vpc_id" {
  type = string
}
variable "private_admin_subnet_id" {
  type = string
}
variable "private_admin_subnet_cidr" {
  type = string
  validation {
    condition     = can(cidrnetmask(var.private_admin_subnet_cidr))
    error_message = "The private admin subnet CIDR must be a valid IPv4 CIDR."
  }
}
variable "vpn_client_cidrs" {
  description = "Approved VPN client CIDRs; leave empty for SSM-only access with no ingress."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for cidr in var.vpn_client_cidrs : try(cidrnetmask(cidr) != "0.0.0.0", false)])
    error_message = "Supply valid IPv4 VPN CIDRs; a default route or unrestricted ingress is prohibited."
  }
}
variable "vpc_endpoint_security_group_id" {
  type = string
}
variable "database_security_group_ids_by_region" {
  type = object({
    primary   = string
    secondary = string
    tertiary  = string
  })
}
variable "database_subnet_cidrs_by_region" {
  type = object({
    primary   = list(string)
    secondary = list(string)
    tertiary  = list(string)
  })
}
variable "cluster_resource_ids_by_region" {
  type = object({
    primary   = string
    secondary = string
    tertiary  = string
  })
}
variable "global_cluster_identifier" {
  type = string
}
variable "global_writer_endpoint" {
  type = string
}
variable "cognito_user_pool_id" {
  type = string
}
variable "cognito_app_client_id" {
  type = string
}
variable "private_admin_hostname" {
  type = string
}
variable "ami_id" {
  description = "Hardened AL2023 AMI with Nginx, Node.js 22, AWS CLI v2, SSM Agent, auditd, and RDS CA bundle."
  type        = string
}
variable "deployment_bundle_bucket" {
  type = string
}
variable "deployment_bundle_key" {
  type = string
}
variable "deployment_bundle_sha256" {
  description = "SHA-256 of the independently approved release archive, verified at bootstrap before extraction."
  type        = string
  validation {
    condition     = can(regex("^[a-f0-9]{64}$", var.deployment_bundle_sha256))
    error_message = "Supply the lowercase 64-character SHA-256 digest of the approved archive."
  }
}
variable "tls_certificate_secret_arn" {
  type = string
}
variable "tls_private_key_secret_arn" {
  type = string
}
variable "artifact_kms_key_arn" {
  type    = string
  default = null
}
variable "tls_kms_key_arn" {
  type    = string
  default = null
}
variable "ebs_kms_key_arn" {
  type = string
}
variable "instance_type" {
  type    = string
  default = "t3.small"
}
variable "database_name" {
  type    = string
  default = "commonwealth"
}
variable "database_user" {
  type    = string
  default = "cw_api"
}
variable "rds_ca_bundle_path" {
  type    = string
  default = "/etc/pki/tls/certs/global-bundle.pem"
}

variable "log_retention_days" {
  type    = number
  default = 90
}
variable "logs_kms_key_arn" {
  type    = string
  default = null
}

variable "aws_account_id" {
  description = "Explicitly verified target AWS account ID. All regional providers reject other accounts."
  type        = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Supply the 12-digit target AWS account ID."
  }
}
