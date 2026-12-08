output "global_cluster_identifier" {
  value = aws_rds_global_cluster.this.id
}
output "primary_cluster_endpoint" {
  description = "Regional cluster endpoint; use the Global Database writer endpoint for application writes."
  value       = aws_rds_cluster.primary.endpoint
}
output "primary_reader_endpoint" {
  value = aws_rds_cluster.primary.reader_endpoint
}
output "secondary_reader_endpoint" {
  value = aws_rds_cluster.secondary.reader_endpoint
}
output "tertiary_reader_endpoint" {
  value = aws_rds_cluster.tertiary.reader_endpoint
}
output "master_secret_arn" {
  value     = aws_rds_cluster.primary.master_user_secret[0].secret_arn
  sensitive = true
}
