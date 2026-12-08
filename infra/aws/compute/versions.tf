terraform {
  required_version = ">= 1.7.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
}
provider "aws" {
  region       = var.primary_region
  default_tags { tags = local.tags }
}
provider "aws" {
  alias        = "secondary"
  region       = var.secondary_region
  default_tags { tags = local.tags }
}
provider "aws" {
  alias        = "tertiary"
  region       = var.tertiary_region
  default_tags { tags = local.tags }
}
