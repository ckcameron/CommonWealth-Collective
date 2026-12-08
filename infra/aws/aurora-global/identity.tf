resource "aws_cognito_user_pool" "members" {
  name                     = "${local.name}-members"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "ON"

  software_token_mfa_configuration {
    enabled = true
  }

  password_policy {
    minimum_length                   = 14
    require_lowercase                = true
    require_numbers                  = true
    require_symbols                  = true
    require_uppercase                = true
    temporary_password_validity_days = 3
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  deletion_protection = "ACTIVE"
  tags                = local.tags
}

resource "aws_cognito_user_pool_client" "public_app" {
  name                                 = "${local.name}-public-web"
  user_pool_id                         = aws_cognito_user_pool.members.id
  generate_secret                      = false
  enable_token_revocation              = true
  prevent_user_existence_errors        = "ENABLED"
  explicit_auth_flows                  = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  access_token_validity                = 60
  id_token_validity                    = 60
  refresh_token_validity               = 30
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}

output "cognito_user_pool_id" {
  value = aws_cognito_user_pool.members.id
}
output "cognito_user_pool_client_id" {
  value = aws_cognito_user_pool_client.public_app.id
}
output "cognito_issuer" {
  value = "https://cognito-idp.${var.primary_region}.amazonaws.com/${aws_cognito_user_pool.members.id}"
}
