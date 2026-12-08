# The API task ranges in every region are admitted by each regional database
# security group. This preserves database reachability after a Global Database
# promotion without depending on cross-region security-group references.
locals {
  all_api_subnet_cidrs = concat(
    module.primary.app_subnet_cidrs,
    module.secondary.app_subnet_cidrs,
    module.tertiary.app_subnet_cidrs
  )
}

module "regional_primary" {
  source                       = "./regional"
  providers                    = { aws = aws }
  name                         = "${local.name}-west"
  vpc_id                       = module.primary.vpc_id
  vpc_cidr                     = module.primary.vpc_cidr
  app_subnet_ids               = module.primary.subnet_ids_by_tier["app"]
  app_subnet_cidrs_all_regions = local.all_api_subnet_cidrs
  app_route_table_ids          = [for key, id in module.primary.private_route_table_ids : id if can(regex("-app$", key))]
  admin_route_table_ids        = [for key, id in module.primary.private_route_table_ids : id if can(regex("-admin$", key))]
  enable_vpc_endpoints         = var.enable_vpc_endpoints
  tags                         = local.tags
}
module "regional_secondary" {
  source                       = "./regional"
  providers                    = { aws = aws.secondary }
  name                         = "${local.name}-east"
  vpc_id                       = module.secondary.vpc_id
  vpc_cidr                     = module.secondary.vpc_cidr
  app_subnet_ids               = module.secondary.subnet_ids_by_tier["app"]
  app_subnet_cidrs_all_regions = local.all_api_subnet_cidrs
  app_route_table_ids          = [for key, id in module.secondary.private_route_table_ids : id if can(regex("-app$", key))]
  admin_route_table_ids        = [for key, id in module.secondary.private_route_table_ids : id if can(regex("-admin$", key))]
  enable_vpc_endpoints         = var.enable_vpc_endpoints
  tags                         = local.tags
}
module "regional_tertiary" {
  source                       = "./regional"
  providers                    = { aws = aws.tertiary }
  name                         = "${local.name}-east2"
  vpc_id                       = module.tertiary.vpc_id
  vpc_cidr                     = module.tertiary.vpc_cidr
  app_subnet_ids               = module.tertiary.subnet_ids_by_tier["app"]
  app_subnet_cidrs_all_regions = local.all_api_subnet_cidrs
  app_route_table_ids          = [for key, id in module.tertiary.private_route_table_ids : id if can(regex("-app$", key))]
  admin_route_table_ids        = [for key, id in module.tertiary.private_route_table_ids : id if can(regex("-admin$", key))]
  enable_vpc_endpoints         = var.enable_vpc_endpoints
  tags                         = local.tags
}
