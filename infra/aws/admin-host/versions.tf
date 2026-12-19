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
  allowed_account_ids = [var.aws_account_id]
  region              = var.region
}

provider "aws" {
  allowed_account_ids = [var.aws_account_id]
  alias               = "secondary"
  region              = var.secondary_region
}

provider "aws" {
  allowed_account_ids = [var.aws_account_id]
  alias               = "tertiary"
  region              = var.tertiary_region
}
