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
variable "vpc_cidrs" {
  description = "Non-overlapping IPv4 ranges. Confirm these do not overlap any connected corporate, VPN, or member networks."
  type = object({
    primary   = string
    secondary = string
    tertiary  = string
  })
  default = {
    primary   = "10.20.0.0/16"
    secondary = "10.21.0.0/16"
    tertiary  = "10.22.0.0/16"
  }
  validation {
    condition = length(distinct([
      var.vpc_cidrs.primary,
      var.vpc_cidrs.secondary,
      var.vpc_cidrs.tertiary
    ])) == 3
    error_message = "Each regional VPC must have a distinct CIDR."
  }
}
variable "availability_zones_by_region" {
  description = "Supply two AZ names per region. AZ names are account-specific; do not assume they map to the same physical AZ across accounts."
  type = object({
    primary   = list(string)
    secondary = list(string)
    tertiary  = list(string)
  })
  validation {
    condition = alltrue([
      length(var.availability_zones_by_region.primary) >= 2,
      length(var.availability_zones_by_region.secondary) >= 2,
      length(var.availability_zones_by_region.tertiary) >= 2,
      length(distinct(var.availability_zones_by_region.primary)) == length(var.availability_zones_by_region.primary),
      length(distinct(var.availability_zones_by_region.secondary)) == length(var.availability_zones_by_region.secondary),
      length(distinct(var.availability_zones_by_region.tertiary)) == length(var.availability_zones_by_region.tertiary)
    ])
    error_message = "Provide at least two distinct Availability Zones in each region."
  }
}
variable "enable_nat_gateways" {
  description = "Creates one NAT Gateway per configured AZ in each region. Required for private tasks that call external services such as Credflare."
  type        = bool
  default     = true
}
variable "enable_vpc_endpoints" {
  description = "Creates regional interface endpoints for ECR, CloudWatch, Secrets Manager, STS, KMS, RDS APIs, and an S3 gateway endpoint."
  type        = bool
  default     = true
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
