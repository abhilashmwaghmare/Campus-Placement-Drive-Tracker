variable "aws_region" {
  description = "AWS region for the Free-Tier EC2 deployment"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Project prefix for resource naming and tags"
  type        = string
  default     = "campus-placement"
}

variable "instance_type" {
  description = "Strictly restricted to AWS Free-Tier eligible micro instances (1 GB RAM + 2 GB swap)"
  type        = string
  default     = "t3.micro"

  validation {
    condition     = contains(["t2.micro", "t3.micro"], var.instance_type)
    error_message = "Free-Tier contract restricts instance_type to t2.micro or t3.micro."
  }
}

variable "ssh_allowed_cidr" {
  description = "Optional /32 CIDR allowed for SSH (leave empty to disable SSH and use AWS SSM Session Manager)"
  type        = string
  default     = ""

  validation {
    condition     = var.ssh_allowed_cidr == "" || (var.ssh_allowed_cidr != "0.0.0.0/0" && can(cidrhost(var.ssh_allowed_cidr, 0)))
    error_message = "ssh_allowed_cidr must be empty (SSM-only) or a valid private/personal CIDR (never 0.0.0.0/0)."
  }
}

variable "ssh_key_name" {
  description = "Optional existing EC2 key pair name (leave empty when using keyless AWS SSM Session Manager)"
  type        = string
  default     = ""
}

variable "app_allowed_cidrs" {
  description = "CIDR blocks allowed to access NGINX HTTP/HTTPS ports"
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "budget_limit_usd" {
  description = "Monthly AWS cost budget ceiling in USD"
  type        = string
  default     = "5"
}

variable "budget_alert_email" {
  description = "Email address that receives AWS Budget threshold alerts"
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_alert_email))
    error_message = "budget_alert_email must be a valid email address."
  }
}
