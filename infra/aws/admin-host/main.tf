data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}

locals {
  name           = "${var.project_name}-${var.environment}-admin"
  tags           = { Project = "CommonWealthCollective", Environment = var.environment, ManagedBy = "Terraform", DataClass = "Sensitive" }
  database_cidrs = concat(var.database_subnet_cidrs_by_region.primary, var.database_subnet_cidrs_by_region.secondary, var.database_subnet_cidrs_by_region.tertiary)
  user_data = templatefile("${path.module}/bootstrap.sh.tftpl", {
    deployment_bundle_bucket   = var.deployment_bundle_bucket
    deployment_bundle_key      = var.deployment_bundle_key
    deployment_bundle_sha256   = var.deployment_bundle_sha256
    tls_certificate_secret_arn = var.tls_certificate_secret_arn
    tls_private_key_secret_arn = var.tls_private_key_secret_arn
    nginx_main_b64             = base64encode(file("${path.module}/../../nginx/nginx.conf"))
    nginx_admin_b64            = base64encode(file("${path.module}/../../nginx/conf.d/admin.conf"))
    private_admin_hostname     = var.private_admin_hostname
    database_host              = var.global_writer_endpoint
    database_name              = var.database_name
    database_user              = var.database_user
    global_cluster_identifier  = var.global_cluster_identifier
    cognito_user_pool_id       = var.cognito_user_pool_id
    cognito_app_client_id      = var.cognito_app_client_id
    rds_ca_bundle_path         = var.rds_ca_bundle_path
    control_regions            = "${var.region},${var.secondary_region},${var.tertiary_region}"
  })
}

resource "aws_security_group" "admin_host" {
  name        = local.name
  description = "Private administration host; optional TLS ingress from approved VPN clients only."
  vpc_id      = var.vpc_id

  # Explicit [] revokes all previously configured ingress in SSM-only mode.
  ingress = length(var.vpn_client_cidrs) == 0 ? [] : [{
    description      = "HTTPS from approved VPN clients"
    protocol         = "tcp"
    from_port        = 443
    to_port          = 443
    cidr_blocks      = var.vpn_client_cidrs
    ipv6_cidr_blocks = []
    prefix_list_ids  = []
    security_groups  = []
    self             = false
  }]

  egress {
    description     = "HTTPS to private AWS interface endpoints only"
    protocol        = "tcp"
    from_port       = 443
    to_port         = 443
    security_groups = [var.vpc_endpoint_security_group_id]
  }

  egress {
    description = "PostgreSQL to Aurora regional subnet ranges for global writer failover"
    protocol    = "tcp"
    from_port   = 5432
    to_port     = 5432
    cidr_blocks = local.database_cidrs
  }

  tags = merge(local.tags, { Name = local.name })
}

resource "aws_security_group_rule" "database_admin_primary" {
  type                     = "ingress"
  security_group_id        = var.database_security_group_ids_by_region.primary
  description              = "Private admin host PostgreSQL access"
  protocol                 = "tcp"
  from_port                = 5432
  to_port                  = 5432
  source_security_group_id = aws_security_group.admin_host.id
}

resource "aws_security_group_rule" "database_admin_secondary" {
  provider          = aws.secondary
  type              = "ingress"
  security_group_id = var.database_security_group_ids_by_region.secondary
  description       = "Private admin host PostgreSQL access through regional peering"
  protocol          = "tcp"
  from_port         = 5432
  to_port           = 5432
  cidr_blocks       = [var.private_admin_subnet_cidr]
}

resource "aws_security_group_rule" "database_admin_tertiary" {
  provider          = aws.tertiary
  type              = "ingress"
  security_group_id = var.database_security_group_ids_by_region.tertiary
  description       = "Private admin host PostgreSQL access through regional peering"
  protocol          = "tcp"
  from_port         = 5432
  to_port           = 5432
  cidr_blocks       = [var.private_admin_subnet_cidr]
}

resource "aws_iam_role" "admin_host" {
  name = local.name
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.admin_host.name
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_cloudwatch_log_group" "admin_access" {
  name              = "/commonwealth/admin/nginx-access"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.logs_kms_key_arn
  tags              = local.tags
}

resource "aws_cloudwatch_log_group" "admin_error" {
  name              = "/commonwealth/admin/nginx-error"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.logs_kms_key_arn
  tags              = local.tags
}

resource "aws_cloudwatch_log_group" "admin_api" {
  name              = "/commonwealth/admin/api"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.logs_kms_key_arn
  tags              = local.tags
}

resource "aws_iam_role_policy" "admin_runtime" {
  name = "${local.name}-runtime"
  role = aws_iam_role.admin_host.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      { Effect = "Allow", Action = ["s3:GetObject"], Resource = "arn:${data.aws_partition.current.partition}:s3:::${var.deployment_bundle_bucket}/${var.deployment_bundle_key}" },
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = [var.tls_certificate_secret_arn, var.tls_private_key_secret_arn] },
      { Effect = "Allow", Action = ["rds:DescribeGlobalClusters"], Resource = "*" },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = [
        "${aws_cloudwatch_log_group.admin_access.arn}:*",
        "${aws_cloudwatch_log_group.admin_error.arn}:*",
        "${aws_cloudwatch_log_group.admin_api.arn}:*"
      ] },
      { Effect = "Allow", Action = ["logs:DescribeLogStreams"], Resource = [
        aws_cloudwatch_log_group.admin_access.arn,
        aws_cloudwatch_log_group.admin_error.arn,
        aws_cloudwatch_log_group.admin_api.arn
      ] },
      {
        Effect = "Allow"
        Action = ["rds-db:connect"]
        Resource = [
          "arn:${data.aws_partition.current.partition}:rds-db:${var.region}:${data.aws_caller_identity.current.account_id}:dbuser:${var.cluster_resource_ids_by_region.primary}/${var.database_user}",
          "arn:${data.aws_partition.current.partition}:rds-db:${var.secondary_region}:${data.aws_caller_identity.current.account_id}:dbuser:${var.cluster_resource_ids_by_region.secondary}/${var.database_user}",
          "arn:${data.aws_partition.current.partition}:rds-db:${var.tertiary_region}:${data.aws_caller_identity.current.account_id}:dbuser:${var.cluster_resource_ids_by_region.tertiary}/${var.database_user}"
        ]
      }
    ], var.artifact_kms_key_arn == null ? [] : [{ Effect = "Allow", Action = ["kms:Decrypt"], Resource = var.artifact_kms_key_arn }], var.tls_kms_key_arn == null ? [] : [{ Effect = "Allow", Action = ["kms:Decrypt"], Resource = var.tls_kms_key_arn }])
  })
}

resource "aws_iam_instance_profile" "admin_host" {
  name = local.name
  role = aws_iam_role.admin_host.name
}

resource "aws_instance" "admin_host" {
  ami                         = var.ami_id
  instance_type               = var.instance_type
  subnet_id                   = var.private_admin_subnet_id
  vpc_security_group_ids      = [aws_security_group.admin_host.id]
  iam_instance_profile        = aws_iam_instance_profile.admin_host.name
  associate_public_ip_address = false
  ebs_optimized               = true
  monitoring                  = true
  user_data                   = local.user_data
  user_data_replace_on_change = true

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "disabled"
  }

  root_block_device {
    encrypted             = true
    kms_key_id            = var.ebs_kms_key_arn
    volume_type           = "gp3"
    volume_size           = 30
    delete_on_termination = true
  }

  lifecycle { create_before_destroy = true }
  tags       = merge(local.tags, { Name = local.name, aws-control-tower-backupdaily = "true" })
  depends_on = [aws_iam_role_policy_attachment.ssm, aws_iam_role_policy.admin_runtime]
}

resource "aws_cloudwatch_metric_alarm" "system_recovery" {
  alarm_name          = "${local.name}-system-status-recovery"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "StatusCheckFailed_System"
  namespace           = "AWS/EC2"
  period              = 60
  statistic           = "Maximum"
  threshold           = 0
  alarm_description   = "Attempt automatic EC2 recovery for a system-level status check failure."
  dimensions          = { InstanceId = aws_instance.admin_host.id }
  alarm_actions       = ["arn:${data.aws_partition.current.partition}:automate:${var.region}:ec2:recover"]
  tags                = local.tags
}
