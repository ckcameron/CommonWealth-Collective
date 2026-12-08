data "aws_rds_global_cluster" "this" {\n  identifier = aws_rds_global_cluster.this.id\n  depends_on = [aws_rds_cluster_instance.primary_writer]\n}\n\noutput "global_cluster_identifier" {
  value = aws_rds_global_cluster.this.id
}
output "global_writer_endpoint" {
  description = "Use this endpoint for all writes; it follows the primary cluster after managed switchover/failover."
  value       = data.aws_rds_global_cluster.this.endpoint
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
