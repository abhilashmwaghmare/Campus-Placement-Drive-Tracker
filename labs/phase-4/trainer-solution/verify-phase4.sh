#!/usr/bin/env bash
set -euo pipefail

pass() { printf "\033[32m[PASS]\033[0m %s\n" "$1"; }
fail() { printf "\033[31m[FAIL]\033[0m %s\n" "$1"; exit 1; }

echo "=== Phase 4 DevSecOps CI/CD & AWS Free-Tier Terraform Verification ==="

# 1. Verify zero paid EKS / NAT Gateway / Multi-AZ RDS inside free-tier-ec2
if grep -rnE "aws_nat_gateway|aws_eks_cluster|multi_az\s*=\s*true" infra/terraform/free-tier-ec2/; then
  fail "Paid NAT Gateway, EKS, or Multi-AZ RDS found in infra/terraform/free-tier-ec2!"
else
  pass "Zero NAT Gateways, EKS control planes, or Multi-AZ RDS in free-tier-ec2"
fi

# 2. Verify $5 monthly AWS Budget alarm exists
grep -q 'resource "aws_budgets_budget"' infra/terraform/free-tier-ec2/budgets.tf \
  && grep -q 'default     = "5"' infra/terraform/free-tier-ec2/variables.tf \
  && pass "\$5 monthly AWS Budget alarm configured" \
  || fail "Missing \$5 AWS Budget alarm"

# 3. Verify 2GB swap setup in user_data.sh.tpl
grep -q "fallocate -l 2G /swapfile" infra/terraform/free-tier-ec2/user_data.sh.tpl \
  && pass "2 GB swapfile provisioned in EC2 user_data" \
  || fail "Missing 2 GB swapfile in user_data.sh.tpl"

# 4. Verify 1-command destroy script exists
grep -q "terraform destroy -auto-approve" scripts/destroy-aws.sh \
  && pass "1-command terraform destroy script present (scripts/destroy-aws.sh)" \
  || fail "Missing scripts/destroy-aws.sh"

# 5. Verify DevSecOps CI workflow contains Gitleaks, SonarCloud, Checkov, Trivy CRITICAL gate & SBOM
CI_FILE=".github/workflows/ci-devsecops.yml"
for tool in "gitleaks/gitleaks-action" "SonarSource/sonarqube-scan-action" "bridgecrewio/checkov-action" "aquasecurity/trivy-action" "severity: CRITICAL" "anchore/sbom-action"; do
  grep -q "${tool}" "${CI_FILE}" \
    && pass "CI workflow enforces: ${tool}" \
    || fail "CI workflow missing: ${tool}"
done

# 6. Run terraform validate on both modules if terraform CLI is installed
if command -v terraform >/dev/null 2>&1; then
  (cd infra/terraform/free-tier-ec2 && terraform fmt -check && terraform init -backend=false >/dev/null && terraform validate >/dev/null) \
    && pass "terraform fmt & validate passed for free-tier-ec2" \
    || fail "terraform validate failed for free-tier-ec2"

  (cd infra/terraform/cloud-prod && terraform fmt -check && terraform init -backend=false >/dev/null && terraform validate >/dev/null) \
    && pass "terraform fmt & validate passed for cloud-prod (validated-only)" \
    || fail "terraform validate failed for cloud-prod"
else
  echo "[INFO] terraform CLI not installed locally; run in CI or workstation for full validate."
fi

echo "=== All Phase 4 checks PASSED ==="
