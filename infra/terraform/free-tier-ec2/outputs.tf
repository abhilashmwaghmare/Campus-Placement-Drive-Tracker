output "instance_id" {
  description = "EC2 instance ID"
  value       = aws_instance.app.id
}

output "public_ip" {
  description = "Public IPv4 address of the Free-Tier EC2 host"
  value       = aws_instance.app.public_ip
}

output "app_url" {
  description = "Application URL once deployed with PROXY_PORT=80"
  value       = "http://${aws_instance.app.public_ip}"
}

output "ssm_connect_command" {
  description = "Keyless shell access via AWS Systems Manager Session Manager"
  value       = "aws ssm start-session --target ${aws_instance.app.id} --region ${var.aws_region}"
}

output "monthly_budget_limit_usd" {
  description = "Active AWS Budget guardrail ceiling"
  value       = aws_budgets_budget.monthly_cost_guard.limit_amount
}
