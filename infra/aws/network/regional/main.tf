# Regional security boundaries. Task and admin service groups have no ingress
# rules; ingress is added only when the corresponding load balancer is deployed.
resource "aws_security_group" "api_tasks" {
  name        = "${var.name}-api-tasks"
  description = "ECS API tasks; no direct inbound access"
  vpc_id      = var.vpc_id
  egress {
    description = "Outbound to AWS endpoints, the database, and approved external APIs"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = merge(var.tags, { Name = "${var.name}-api-tasks" })
}
resource "aws_security_group" "admin_services" {
  name        = "${var.name}-admin-services"
  description = "Private admin services; ingress is restricted to a future private ALB"
  vpc_id      = var.vpc_id
  egress {
    description = "Outbound to private dependencies and approved AWS endpoints"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = merge(var.tags, { Name = "${var.name}-admin-services" })
}
resource "aws_security_group" "database" {
  name        = "${var.name}-database"
  description = "Aurora PostgreSQL ingress from application subnet ranges only"
  vpc_id      = var.vpc_id
  ingress {
    description = "PostgreSQL from regional and failover API task subnet ranges"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = var.app_subnet_cidrs_all_regions
  }
  egress {
    description = "Database-initiated egress; return traffic is statefully permitted"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = merge(var.tags, { Name = "${var.name}-database" })
}
resource "aws_security_group" "vpc_endpoints" {
  count       = var.enable_vpc_endpoints ? 1 : 0
  name        = "${var.name}-vpc-endpoints"
  description = "HTTPS access to interface endpoints from inside this VPC"
  vpc_id      = var.vpc_id
  ingress {
    description = "TLS from this VPC only"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = merge(var.tags, { Name = "${var.name}-vpc-endpoints" })
}

locals {
  interface_endpoint_services = toset([
    "ecr.api",
    "ecr.dkr",
    "logs",
    "secretsmanager",
    "sts",
    "kms",
    "monitoring",
    "rds",
    "cognito-idp",
    "ssm",
    "ssmmessages",
    "ec2messages"
  ])
}
data "aws_region" "current" {}

resource "aws_vpc_endpoint" "interface" {
  for_each          = var.enable_vpc_endpoints ? local.interface_endpoint_services : toset([])
  vpc_id            = var.vpc_id
  service_name      = "com.amazonaws.${data.aws_region.current.name}.${each.value}"
  vpc_endpoint_type = "Interface"
  # One endpoint subnet per AZ: use app subnets; admin ENIs can reach them
  # through the VPC-local network without creating duplicate AZ attachments.
  subnet_ids          = var.app_subnet_ids
  security_group_ids  = [aws_security_group.vpc_endpoints[0].id]
  private_dns_enabled = true
  tags                = merge(var.tags, { Name = "${var.name}-${replace(each.value, ".", "-")}" })
}
resource "aws_vpc_endpoint" "s3" {
  count             = var.enable_vpc_endpoints ? 1 : 0
  vpc_id            = var.vpc_id
  service_name      = "com.amazonaws.${data.aws_region.current.name}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = distinct(concat(var.app_route_table_ids, var.admin_route_table_ids))
  tags              = merge(var.tags, { Name = "${var.name}-s3-gateway" })
}
