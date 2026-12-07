# Phase 4 Lab — Student Starter Guide (DevSecOps CI/CD & AWS Free-Tier Terraform)

## Learning Objectives
By the end of this lab, you will:
1. Run stateless DevSecOps security gates (**Gitleaks**, **Checkov**, **Trivy CRITICAL gate**, **CycloneDX SBOM**) without installing any JVM toolchain on EC2.
2. Validate both the live **AWS Free-Tier EC2** module (`infra/terraform/free-tier-ec2`) and the validated-only **Enterprise EKS/Multi-AZ** reference module (`infra/terraform/cloud-prod`).
3. Provision a hardened AWS Free-Tier `t3.micro` (1 GB RAM + 2 GB swap, zero NAT Gateway, IMDSv2 enforced, encrypted EBS, keyless SSM, `$5` AWS Budget alarm).
4. Deploy the Phase 2 `--profile full` stack on EC2 and execute a **1-command `terraform destroy`** teardown (`scripts/destroy-aws.sh`).

---

## Step-by-Step Tasks

### Task 1: Validate Both Terraform Modules Locally (Zero AWS Cost)
```bash
# 1. Free-Tier EC2 module (apply-ready)
(cd infra/terraform/free-tier-ec2 && terraform fmt -check && terraform init -backend=false && terraform validate)

# 2. Enterprise cloud-prod module (validated-only — NEVER apply on Free Tier!)
(cd infra/terraform/cloud-prod && terraform fmt -check && terraform init -backend=false && terraform validate)
```

### Task 2: Run Containerized Checkov, Trivy CRITICAL Gate & CycloneDX SBOM
No local installs required — use pinned scanner containers:
```bash
# Checkov IaC scan across Terraform, Dockerfiles, Compose & K8s
docker run --rm -v "$(pwd):/repo:ro" bridgecrew/checkov:3.2.369 \
  -d /repo --framework terraform dockerfile docker_compose

# Trivy CRITICAL vulnerability gate on local API image (hard fail on CRITICAL)
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy:0.59.1 image --severity CRITICAL --exit-code 1 --ignore-unfixed campus-placement-api:1.0.0

# Generate CycloneDX SBOM via Syft
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
  anchore/syft:v1.19.0 campus-placement-api:1.0.0 -o cyclonedx-json > sbom-api.cdx.json
```

### Task 3: Provision AWS Free-Tier EC2 (`t3.micro` + 2 GB Swap + `$5` Budget Alarm)
1. Copy `infra/terraform/free-tier-ec2/terraform.tfvars.example` to `infra/terraform/free-tier-ec2/terraform.tfvars` and enter your email for `$5` budget alerts.
2. Plan and apply:
   ```bash
   cd infra/terraform/free-tier-ec2
   terraform init
   terraform plan -out=tfplan
   terraform apply tfplan
   ```
3. Confirm outputs: `public_ip`, `ssm_connect_command`, and `monthly_budget_limit_usd = "5"`.
4. Connect keylessly via AWS SSM Session Manager (no SSH port 22 needed!) and verify 2 GB swap:
   ```bash
   free -h
   swapon --show
   ```
5. Clone the repo into `/opt/campus-placement`, create `.env` with `PROXY_PORT=80` and `CORS_ORIGIN=http://<PUBLIC_IP>`, and run:
   ```bash
   docker compose --profile full up -d --build
   ```

### Task 4: 1-Command Zero-Bill Teardown
Always destroy lab cloud infrastructure when done:
```bash
bash scripts/destroy-aws.sh
```

### Automated Self-Check
```bash
bash labs/phase-4/trainer-solution/verify-phase4.sh
```
