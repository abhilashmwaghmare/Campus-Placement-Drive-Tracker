# Phase 4 — 5-Minute "Break-First, Fix-Second" Classroom Demo

## Concept Being Taught
**Shift-Left DevSecOps Gates: Blocking Cloud Misconfigurations & Over-Budget Resources Before `terraform apply`**

Without automated IaC gates, a junior engineer can accidentally open SSH (`0.0.0.0/0`), leave EBS unencrypted, or change `t3.micro` to `m5.2xlarge` (burning \$280/month). In 5 minutes, we deliberately break our Free-Tier Terraform module and watch Terraform validation + Checkov catch every single violation before a single AWS API call is made.

---

## Minute-by-Minute Script (5 Minutes)

### Minute 0–1: Baseline (Green Gate)
```bash
(cd infra/terraform/free-tier-ec2 && terraform init -backend=false && terraform validate)
docker run --rm -v "$(pwd):/repo:ro" bridgecrew/checkov:3.2.369 \
  -d /repo/infra/terraform/free-tier-ec2 --framework terraform --quiet
```
Confirm zero Checkov failures and valid Terraform configuration.

### Minute 1–2: BREAK IT (Simulate 3 Classic Cloud Mistakes)
1. Attempt to pass a paid instance type and wide-open SSH in a plan test:
   ```bash
   (cd infra/terraform/free-tier-ec2 && terraform plan -input=false \
     -var="instance_type=m5.xlarge" \
     -var="ssh_allowed_cidr=0.0.0.0/0" \
     -var="budget_alert_email=student@example.com")
   ```
   Observe Terraform immediately **REFUSE** with our custom `validation {}` blocks:
   - `Free-Tier contract restricts instance_type to t2.micro or t3.micro.`
   - `ssh_allowed_cidr must be empty (SSM-only) or a valid private/personal CIDR (never 0.0.0.0/0).`
2. Now temporarily disable EBS encryption (`encrypted = false`) and IMDSv2 (`http_tokens = "optional"`) in `infra/terraform/free-tier-ec2/main.tf`:
   ```bash
   sed -i.bak \
     -e 's/encrypted             = true/encrypted             = false/' \
     -e 's/http_tokens                 = "required"/http_tokens                 = "optional"/' \
     infra/terraform/free-tier-ec2/main.tf
   ```

### Minute 2–3: Watch Checkov Fail the Build Gate
```bash
docker run --rm -v "$(pwd):/repo:ro" bridgecrew/checkov:3.2.369 \
  -d /repo/infra/terraform/free-tier-ec2 --framework terraform --compact --quiet
```
Point out the exact failed Checkov controls:
- **`CKV_AWS_8`** — Ensure all data stored in the Launch configuration or instance Elastic Block Store is securely encrypted.
- **`CKV_AWS_79`** — Ensure Instance Metadata Service Version 2 (`IMDSv2`) is enabled.

### Minute 3–4: FIX IT (Restore Encrypted EBS & IMDSv2)
```bash
mv infra/terraform/free-tier-ec2/main.tf.bak infra/terraform/free-tier-ec2/main.tf
```

### Minute 4–5: Prove Gate Recovery & Cost-Interlock on `cloud-prod`
```bash
docker run --rm -v "$(pwd):/repo:ro" bridgecrew/checkov:3.2.369 \
  -d /repo/infra/terraform/free-tier-ec2 --framework terraform --compact --quiet
```
Also show the class that `infra/terraform/cloud-prod` has `confirm_paid_enterprise_apply = false` preconditions, so even if someone accidentally runs `terraform apply` on `cloud-prod`, Terraform refuses to create paid EKS (~$73/mo) or NAT Gateway (~$33/mo)!
