output "vpc_ids_by_region" {
  value = {
    primary   = module.primary.vpc_id
    secondary = module.secondary.vpc_id
    tertiary  = module.tertiary.vpc_id
  }
}
output "subnet_ids_by_region_and_tier" {
  value = {
    primary   = module.primary.subnet_ids_by_tier
    secondary = module.secondary.subnet_ids_by_tier
    tertiary  = module.tertiary.subnet_ids_by_tier
  }
}
output "private_route_table_ids_by_region" {
  value = {
    primary   = module.primary.private_route_table_ids
    secondary = module.secondary.private_route_table_ids
    tertiary  = module.tertiary.private_route_table_ids
  }
}
output "vpc_peering_connection_ids" {
  value = {
    secondary = aws_vpc_peering_connection.secondary.id
    tertiary  = aws_vpc_peering_connection.tertiary.id
    east      = aws_vpc_peering_connection.east.id
  }
}

output "subnet_cidrs_by_region_and_tier" {
  value = {
    primary   = module.primary.subnet_cidrs_by_tier
    secondary = module.secondary.subnet_cidrs_by_tier
    tertiary  = module.tertiary.subnet_cidrs_by_tier
  }
}
