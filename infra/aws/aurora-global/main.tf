resource "aws_db_subnet_group" "primary" {
  name       = "${local.name}-db"
  subnet_ids = var.subnet_ids_by_region.primary
  tags       = local.tags
}
resource "aws_db_subnet_group" "secondary" {
  provider   = aws.secondary
  name       = "${local.name}-db"
  subnet_ids = var.subnet_ids_by_region.secondary
  tags       = local.tags
}
resource "aws_db_subnet_group" "tertiary" {
  provider   = aws.tertiary
  name       = "${local.name}-db"
  subnet_ids = var.subnet_ids_by_region.tertiary
  tags       = local.tags
}
resource "aws_rds_global_cluster" "this" {
  global_cluster_identifier = "${local.name}-global"
  engine                    = "aurora-postgresql"
  engine_version            = var.engine_version
  database_name             = var.database_name
  storage_encrypted         = true
  deletion_protection       = true
  force_destroy             = false
}
# Global Database does not support Aurora-managed master credentials.
ephemeral "aws_secretsmanager_secret_version" "bootstrap" {
  secret_id     = var.master_secret_arn
  version_stage = "AWSCURRENT"
}

resource "aws_rds_cluster" "primary" {
  cluster_identifier                  = "${local.name}-primary"
  global_cluster_identifier           = aws_rds_global_cluster.this.id
  engine                              = "aurora-postgresql"
  engine_version                      = var.engine_version
  database_name                       = var.database_name
  master_username                     = var.master_username
  master_password_wo                  = jsondecode(ephemeral.aws_secretsmanager_secret_version.bootstrap.secret_string).password
  master_password_wo_version          = var.master_password_revision
  storage_encrypted                   = true
  kms_key_id                          = var.kms_key_arns_by_region.primary
  db_subnet_group_name                = aws_db_subnet_group.primary.name
  vpc_security_group_ids              = var.vpc_security_group_ids_by_region.primary
  backup_retention_period             = var.backup_retention_days
  preferred_backup_window             = "01:00-02:00"
  preferred_maintenance_window        = "sun:03:00-sun:04:00"
  copy_tags_to_snapshot               = true
  deletion_protection                 = true
  iam_database_authentication_enabled = true
  enabled_cloudwatch_logs_exports     = ["postgresql"]
  apply_immediately                   = false
  skip_final_snapshot                 = false
  final_snapshot_identifier           = "${local.name}-final-primary"
  tags                                = merge(local.tags, { aws-control-tower-backupdaily = "true" })
}
resource "aws_rds_cluster_instance" "primary_writer" {
  identifier          = "${local.name}-primary-writer"
  cluster_identifier  = aws_rds_cluster.primary.id
  instance_class      = var.instance_class
  engine              = aws_rds_cluster.primary.engine
  engine_version      = aws_rds_cluster.primary.engine_version
  availability_zone   = var.availability_zones_by_region.primary[0]
  publicly_accessible = false
  promotion_tier      = 0
  tags                = local.tags
}
resource "aws_rds_cluster_instance" "primary_warm_standby" {
  identifier          = "${local.name}-primary-az-standby"
  cluster_identifier  = aws_rds_cluster.primary.id
  instance_class      = var.instance_class
  engine              = aws_rds_cluster.primary.engine
  engine_version      = aws_rds_cluster.primary.engine_version
  availability_zone   = var.availability_zones_by_region.primary[1]
  publicly_accessible = false
  promotion_tier      = 1
  tags                = local.tags
}
resource "aws_rds_cluster" "secondary" {
  depends_on                          = [aws_rds_cluster_instance.primary_writer]
  provider                            = aws.secondary
  cluster_identifier                  = "${local.name}-secondary"
  global_cluster_identifier           = aws_rds_global_cluster.this.id
  engine                              = "aurora-postgresql"
  engine_version                      = var.engine_version
  storage_encrypted                   = true
  kms_key_id                          = var.kms_key_arns_by_region.secondary
  db_subnet_group_name                = aws_db_subnet_group.secondary.name
  vpc_security_group_ids              = var.vpc_security_group_ids_by_region.secondary
  backup_retention_period             = var.backup_retention_days
  preferred_backup_window             = "02:00-03:00"
  copy_tags_to_snapshot               = true
  deletion_protection                 = true
  iam_database_authentication_enabled = true
  enabled_cloudwatch_logs_exports     = ["postgresql"]
  skip_final_snapshot                 = false
  final_snapshot_identifier           = "${local.name}-final-secondary"
  tags                                = local.tags
}
resource "aws_rds_cluster_instance" "secondary_reader" {
  provider            = aws.secondary
  identifier          = "${local.name}-secondary-reader"
  cluster_identifier  = aws_rds_cluster.secondary.id
  instance_class      = var.instance_class
  engine              = aws_rds_cluster.secondary.engine
  engine_version      = aws_rds_cluster.secondary.engine_version
  availability_zone   = var.availability_zones_by_region.secondary[0]
  publicly_accessible = false
  promotion_tier      = 0
  tags                = local.tags
}
resource "aws_rds_cluster_instance" "secondary_az_standby" {
  provider            = aws.secondary
  identifier          = "${local.name}-secondary-az-standby"
  cluster_identifier  = aws_rds_cluster.secondary.id
  instance_class      = var.instance_class
  engine              = aws_rds_cluster.secondary.engine
  engine_version      = aws_rds_cluster.secondary.engine_version
  availability_zone   = var.availability_zones_by_region.secondary[1]
  publicly_accessible = false
  promotion_tier      = 1
  tags                = local.tags
}
resource "aws_rds_cluster" "tertiary" {
  depends_on                          = [aws_rds_cluster_instance.primary_writer]
  provider                            = aws.tertiary
  cluster_identifier                  = "${local.name}-tertiary"
  global_cluster_identifier           = aws_rds_global_cluster.this.id
  engine                              = "aurora-postgresql"
  engine_version                      = var.engine_version
  storage_encrypted                   = true
  kms_key_id                          = var.kms_key_arns_by_region.tertiary
  db_subnet_group_name                = aws_db_subnet_group.tertiary.name
  vpc_security_group_ids              = var.vpc_security_group_ids_by_region.tertiary
  backup_retention_period             = var.backup_retention_days
  preferred_backup_window             = "03:00-04:00"
  copy_tags_to_snapshot               = true
  deletion_protection                 = true
  iam_database_authentication_enabled = true
  enabled_cloudwatch_logs_exports     = ["postgresql"]
  skip_final_snapshot                 = false
  final_snapshot_identifier           = "${local.name}-final-tertiary"
  tags                                = local.tags
}
resource "aws_rds_cluster_instance" "tertiary_reader" {
  provider            = aws.tertiary
  identifier          = "${local.name}-tertiary-reader"
  cluster_identifier  = aws_rds_cluster.tertiary.id
  instance_class      = var.instance_class
  engine              = aws_rds_cluster.tertiary.engine
  engine_version      = aws_rds_cluster.tertiary.engine_version
  availability_zone   = var.availability_zones_by_region.tertiary[0]
  publicly_accessible = false
  promotion_tier      = 0
  tags                = local.tags
}
resource "aws_rds_cluster_instance" "tertiary_az_standby" {
  provider            = aws.tertiary
  identifier          = "${local.name}-tertiary-az-standby"
  cluster_identifier  = aws_rds_cluster.tertiary.id
  instance_class      = var.instance_class
  engine              = aws_rds_cluster.tertiary.engine
  engine_version      = aws_rds_cluster.tertiary.engine_version
  availability_zone   = var.availability_zones_by_region.tertiary[1]
  publicly_accessible = false
  promotion_tier      = 1
  tags                = local.tags
}
