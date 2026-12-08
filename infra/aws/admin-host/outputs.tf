output "admin_instance_id" { value = aws_instance.admin_host.id }
output "admin_private_ip" { value = aws_instance.admin_host.private_ip }
output "admin_security_group_id" { value = aws_security_group.admin_host.id }
output "admin_iam_role_arn" { value = aws_iam_role.admin_host.arn }
