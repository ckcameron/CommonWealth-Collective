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
output "private_route_table_ids" {
  value = { for tier in ["app", "db", "admin"] : tier => aws_route_table.private[tier].id }
}
output "public_route_table_id" { value = aws_route_table.public.id }
output "nat_gateway_ids" { value = [for gateway in aws_nat_gateway.this : gateway.id] }
