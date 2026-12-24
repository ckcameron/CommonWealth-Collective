output "vpc_id" { value = aws_vpc.this.id }
output "vpc_cidr" { value = var.cidr }
output "subnet_ids_by_tier" {
  value = {
    for tier in local.tiers : tier => [
      for key, subnet in aws_subnet.this : subnet.id
      if local.subnet_specs[key].tier == tier
    ]
  }
}
output "app_subnet_cidrs" {
  value = [
    for key, subnet in aws_subnet.this : subnet.cidr_block
    if local.subnet_specs[key].tier == "app"
  ]
}
output "private_route_table_ids" {
  value = { for key, table in aws_route_table.private : key => table.id }
}
output "public_route_table_id" { value = aws_route_table.public.id }
output "nat_gateway_ids" { value = [for gateway in aws_nat_gateway.this : gateway.id] }

output "subnet_cidrs_by_tier" {
  value = {
    for tier in local.tiers : tier => [
      for key, subnet in aws_subnet.this : subnet.cidr_block
      if local.subnet_specs[key].tier == tier
    ]
  }
}

output "subnet_cidrs_by_key" {
  value = { for key, subnet in aws_subnet.this : key => subnet.cidr_block }
}
