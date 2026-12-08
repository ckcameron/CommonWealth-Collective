locals {
  tiers = ["public", "app", "db", "admin"]
  subnet_specs = {
    for pair in setproduct(var.availability_zones, local.tiers) :
    "${pair[0]}-${pair[1]}" => {
      az    = pair[0]
      tier  = pair[1]
      index = index(var.availability_zones, pair[0]) * length(local.tiers) + index(local.tiers, pair[1])
    }
  }
  private_subnet_specs = {
    for k, v in local.subnet_specs : k => v if v.tier != "public"
  }
  egress_subnet_specs = {
    for k, v in local.subnet_specs : k => v
    if var.enable_nat_gateways && (v.tier == "app" || v.tier == "admin")
  }
}

resource "aws_vpc" "this" {
  cidr_block           = var.cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = merge(var.tags, { Name = var.name })
}
resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = merge(var.tags, { Name = "${var.name}-igw" })
}
resource "aws_subnet" "this" {
  for_each                = local.subnet_specs
  vpc_id                  = aws_vpc.this.id
  cidr_block              = cidrsubnet(var.cidr, 8, each.value.index)
  availability_zone       = each.value.az
  map_public_ip_on_launch = each.value.tier == "public"
  tags = merge(var.tags, {
    Name = "${var.name}-${each.value.tier}-${each.value.az}"
    Tier = each.value.tier
  })
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id
  tags   = merge(var.tags, { Name = "${var.name}-public" })
}
resource "aws_route" "public_internet" {
  route_table_id         = aws_route_table.public.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.this.id
}
resource "aws_route_table_association" "public" {
  for_each       = { for k, v in local.subnet_specs : k => v if v.tier == "public" }
  subnet_id      = aws_subnet.this[each.key].id
  route_table_id = aws_route_table.public.id
}

resource "aws_eip" "nat" {
  for_each = var.enable_nat_gateways ? {
    for k, v in local.subnet_specs : k => v if v.tier == "public"
  } : {}
  domain = "vpc"
  tags   = merge(var.tags, { Name = "${var.name}-nat-${each.key}" })
}
resource "aws_nat_gateway" "this" {
  for_each      = aws_eip.nat
  allocation_id = each.value.id
  subnet_id     = aws_subnet.this[each.key].id
  depends_on    = [aws_internet_gateway.this]
  tags          = merge(var.tags, { Name = "${var.name}-nat-${each.key}" })
}

# One route table per private subnet/AZ prevents duplicate default routes and
# keeps each AZ's egress path local to its own NAT Gateway.
resource "aws_route_table" "private" {
  for_each = local.private_subnet_specs
  vpc_id   = aws_vpc.this.id
  tags     = merge(var.tags, { Name = "${var.name}-${each.key}" })
}
resource "aws_route" "private_nat" {
  for_each               = local.egress_subnet_specs
  route_table_id         = aws_route_table.private[each.key].id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.this["${each.value.az}-public"].id
}
resource "aws_route_table_association" "private" {
  for_each       = local.private_subnet_specs
  subnet_id      = aws_subnet.this[each.key].id
  route_table_id = aws_route_table.private[each.key].id
}
