# The three VPCs are deliberately independent failure domains. Each has public
# edge subnets, private application subnets, isolated database subnets, and
# private administration subnets. No database subnet receives an internet route.

module "primary" {
  source              = "./vpc"
  providers           = { aws = aws }
  name                = "${local.name}-west"
  cidr                = var.vpc_cidrs.primary
  availability_zones  = var.availability_zones_by_region.primary
  enable_nat_gateways = var.enable_nat_gateways
  tags                = local.tags
}
module "secondary" {
  source              = "./vpc"
  providers           = { aws = aws.secondary }
  name                = "${local.name}-east"
  cidr                = var.vpc_cidrs.secondary
  availability_zones  = var.availability_zones_by_region.secondary
  enable_nat_gateways = var.enable_nat_gateways
  tags                = local.tags
}
module "tertiary" {
  source              = "./vpc"
  providers           = { aws = aws.tertiary }
  name                = "${local.name}-east2"
  cidr                = var.vpc_cidrs.tertiary
  availability_zones  = var.availability_zones_by_region.tertiary
  enable_nat_gateways = var.enable_nat_gateways
  tags                = local.tags
}

# Hub-and-spoke peering gives every application region private reachability to
# the primary region. VPC peering is non-transitive; no east-to-east path exists.
resource "aws_vpc_peering_connection" "secondary" {
  vpc_id        = module.primary.vpc_id
  peer_vpc_id   = module.secondary.vpc_id
  peer_region   = var.secondary_region
  auto_accept   = false
  tags          = merge(local.tags, { Name = "${local.name}-west-east" })
}
resource "aws_vpc_peering_connection_accepter" "secondary" {
  provider                  = aws.secondary
  vpc_peering_connection_id = aws_vpc_peering_connection.secondary.id
  auto_accept               = true
  tags                      = local.tags
}
resource "aws_vpc_peering_connection" "tertiary" {
  vpc_id        = module.primary.vpc_id
  peer_vpc_id   = module.tertiary.vpc_id
  peer_region   = var.tertiary_region
  auto_accept   = false
  tags          = merge(local.tags, { Name = "${local.name}-west-east2" })
}
resource "aws_vpc_peering_connection_accepter" "tertiary" {
  provider                  = aws.tertiary
  vpc_peering_connection_id = aws_vpc_peering_connection.tertiary.id
  auto_accept               = true
  tags                      = local.tags
}

resource "aws_route" "primary_to_secondary" {
  for_each                  = module.primary.private_route_table_ids
  route_table_id            = each.value
  destination_cidr_block    = var.vpc_cidrs.secondary
  vpc_peering_connection_id = aws_vpc_peering_connection.secondary.id
  depends_on                = [aws_vpc_peering_connection_accepter.secondary]
}
resource "aws_route" "secondary_to_primary" {
  provider                  = aws.secondary
  for_each                  = module.secondary.private_route_table_ids
  route_table_id            = each.value
  destination_cidr_block    = var.vpc_cidrs.primary
  vpc_peering_connection_id = aws_vpc_peering_connection.secondary.id
  depends_on                = [aws_vpc_peering_connection_accepter.secondary]
}
resource "aws_route" "primary_to_tertiary" {
  for_each                  = module.primary.private_route_table_ids
  route_table_id            = each.value
  destination_cidr_block    = var.vpc_cidrs.tertiary
  vpc_peering_connection_id = aws_vpc_peering_connection.tertiary.id
  depends_on                = [aws_vpc_peering_connection_accepter.tertiary]
}
resource "aws_route" "tertiary_to_primary" {
  provider                  = aws.tertiary
  for_each                  = module.tertiary.private_route_table_ids
  route_table_id            = each.value
  destination_cidr_block    = var.vpc_cidrs.primary
  vpc_peering_connection_id = aws_vpc_peering_connection.tertiary.id
  depends_on                = [aws_vpc_peering_connection_accepter.tertiary]
}
