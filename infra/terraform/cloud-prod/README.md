# Enterprise Cloud-Prod Terraform Reference Module (VALIDATED-ONLY — DO NOT APPLY ON FREE TIER)

> **COST GUARDRAIL WARNING:** This module models an enterprise AWS production deployment with **AWS EKS (~$73/mo)**, **NAT Gateway (~$33/mo)**, and **Multi-AZ RDS PostgreSQL (~$30+/mo)**.
> Per the AWS Free-Tier Contract, **NEVER run `terraform apply`** on this directory in a student/personal account. It exists strictly for:
> 1. Enterprise architecture review & interviews.
> 2. Automated CI validation (`terraform init -backend=false && terraform validate`).
> 3. Static IaC security compliance scanning (`checkov -d infra/terraform/cloud-prod`).

For live Free-Tier deployment (`$0` / `$5` budget guard), use `infra/terraform/free-tier-ec2/` instead.
