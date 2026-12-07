#!/usr/bin/env bash
set -euo pipefail

# 1-Command Zero-Bill AWS Free-Tier Teardown
TF_DIR="infra/terraform/free-tier-ec2"

echo "=== 1-Command AWS Free-Tier Teardown (${TF_DIR}) ==="
cd "${TF_DIR}"

if [ ! -d ".terraform" ]; then
  terraform init
fi

terraform destroy -auto-approve

echo "=== Teardown complete. All Free-Tier EC2, VPC, SG, IAM, and Budget resources destroyed. ==="
