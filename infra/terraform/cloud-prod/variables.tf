variable "aws_region" {
  description = "Target AWS region"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Enterprise project prefix"
  type        = string
  default     = "campus-placement-prod"
}

variable "eks_version" {
  description = "Pinned EKS Kubernetes control plane version"
  type        = string
  default     = "1.31"
}

variable "confirm_paid_enterprise_apply" {
  description = "Safety interlock preventing accidental apply of paid EKS/NAT/Multi-AZ RDS (~$140+/mo)"
  type        = bool
  default     = false
}
