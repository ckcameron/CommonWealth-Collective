output "api_task_security_group_ids_by_region" {
  value = {
    primary   = module.regional_primary.api_task_security_group_id
    secondary = module.regional_secondary.api_task_security_group_id
    tertiary  = module.regional_tertiary.api_task_security_group_id
  }
}
output "admin_service_security_group_ids_by_region" {
  value = {
    primary   = module.regional_primary.admin_service_security_group_id
    secondary = module.regional_secondary.admin_service_security_group_id
    tertiary  = module.regional_tertiary.admin_service_security_group_id
  }
}
output "database_security_group_ids_by_region" {
  description = "Supply these IDs to infra/aws/aurora-global.vpc_security_group_ids_by_region."
  value = {
    primary   = [module.regional_primary.database_security_group_id]
    secondary = [module.regional_secondary.database_security_group_id]
    tertiary  = [module.regional_tertiary.database_security_group_id]
  }
}
output "vpc_endpoint_security_group_ids_by_region" {
  value = {
    primary   = module.regional_primary.vpc_endpoint_security_group_id
    secondary = module.regional_secondary.vpc_endpoint_security_group_id
    tertiary  = module.regional_tertiary.vpc_endpoint_security_group_id
  }
}
