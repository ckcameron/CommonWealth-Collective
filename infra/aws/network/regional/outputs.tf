output "api_task_security_group_id" {
  value = aws_security_group.api_tasks.id
}
output "admin_service_security_group_id" {
  value = aws_security_group.admin_services.id
}
output "database_security_group_id" {
  value = aws_security_group.database.id
}
output "vpc_endpoint_security_group_id" {
  value = try(aws_security_group.vpc_endpoints[0].id, null)
}
output "interface_vpc_endpoint_ids" {
  value = { for key, endpoint in aws_vpc_endpoint.interface : key => endpoint.id }
}
output "s3_gateway_endpoint_id" {
  value = try(aws_vpc_endpoint.s3[0].id, null)
}
