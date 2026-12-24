# VPC peering cannot transit the original primary during a regional outage.
resource "aws_vpc_peering_connection" "east" {
  provider    = aws.secondary
  vpc_id      = module.secondary.vpc_id
  peer_vpc_id = module.tertiary.vpc_id
  peer_region = var.tertiary_region
  auto_accept = false
  tags        = merge(local.tags, { Name = "${local.name}-east-failover" })
}

resource "aws_vpc_peering_connection_accepter" "east" {
  provider                  = aws.tertiary
  vpc_peering_connection_id = aws_vpc_peering_connection.east.id
  auto_accept               = true
  tags                      = local.tags
}

locals {
  # Use configuration-derived keys so the routes can be planned before any
  # subnet IDs exist. Every app -> DB path needs a DB -> app return route.
  east_routes = {
    for pair in setproduct(var.availability_zones_by_region.secondary, var.availability_zones_by_region.tertiary, ["app", "db"]) :
    join("/", pair) => {
      secondary_table = "${pair[0]}-${pair[2]}"
      tertiary_table  = "${pair[1]}-${pair[2] == "app" ? "db" : "app"}"
    }
  }
}

resource "aws_route" "secondary_to_tertiary" {
  provider                  = aws.secondary
  for_each                  = local.east_routes
  route_table_id            = module.secondary.private_route_table_ids[each.value.secondary_table]
  destination_cidr_block    = module.tertiary.subnet_cidrs_by_key[each.value.tertiary_table]
  vpc_peering_connection_id = aws_vpc_peering_connection.east.id
  depends_on                = [aws_vpc_peering_connection_accepter.east]
}

resource "aws_route" "tertiary_to_secondary" {
  provider                  = aws.tertiary
  for_each                  = local.east_routes
  route_table_id            = module.tertiary.private_route_table_ids[each.value.tertiary_table]
  destination_cidr_block    = module.secondary.subnet_cidrs_by_key[each.value.secondary_table]
  vpc_peering_connection_id = aws_vpc_peering_connection.east.id
  depends_on                = [aws_vpc_peering_connection_accepter.east]
}
