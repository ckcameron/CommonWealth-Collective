variable "name" { type = string }
variable "cidr" { type = string }
variable "availability_zones" {
  type = list(string)
  validation {
    condition     = length(var.availability_zones) >= 2
    error_message = "At least two AZs are required."
  }
}
variable "enable_nat_gateways" { type = bool }
variable "tags" { type = map(string) }
