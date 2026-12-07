output "eks_cluster_name" {
  description = "Enterprise EKS cluster name (validated-only reference)"
  value       = aws_eks_cluster.prod.name
}

output "rds_endpoint" {
  description = "Enterprise Multi-AZ PostgreSQL endpoint (validated-only reference)"
  value       = aws_db_instance.postgres.endpoint
}
