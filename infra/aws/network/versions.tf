terraform {
  required_version = ">= 1.7.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

provider "aws" {
  allowed_account_ids = [var.aws_account_id]
  region              = var.primary_region
  default_tags { tags = local.tags }
}
provider "aws" {
  allowed_account_ids = [var.aws_account_id]
  alias               = "secondary"
  region              = var.secondary_region
  default_tags { tags = local.tags }
}
provider "aws" {
  allowed_account_ids = [var.aws_account_id]
  alias               = "tertiary"
  region              = var.tertiary_region
  default_tags { tags = local.tags }
}

# The production account hosts this marker in its primary region.
data "aws_ssm_parameter" "production_account" {
  count           = var.environment == "production" ? 1 : 0
  name            = "/commonwealth/production/terraform/account-id"
  with_decryption = false

  lifecycle {
    postcondition {
      condition     = self.value == var.aws_account_id
      error_message = "Production account marker does not match the allowed AWS account."
    }
  }
}
