#!/usr/bin/env bash
set -uo pipefail

# ==============================================================================
# Campus Placement & Drive Tracker — 100-Point Automated Student Grader
# Usage:
#   bash scripts/verify-student.sh          # Static & contract audit (100 pts)
#   bash scripts/verify-student.sh --live   # Static (100 pts) + live runtime checks
# ==============================================================================

LIVE_MODE="false"
[ "${1:-}" = "--live" ] && LIVE_MODE="true"

SCORE=0
MAX_SCORE=100
PASS_THRESHOLD="${PASS_THRESHOLD:-80}"

award() {
  local pts="$1"
  local label="$2"
  SCORE=$((SCORE + pts))
  printf "\033[32m[+%2d/%2d]\033[0m %s\n" "${pts}" "${pts}" "${label}"
}

deduct() {
  local pts="$1"
  local label="$2"
  printf "\033[31m[+ 0/%2d]\033[0m %s\n" "${pts}" "${label}"
}

check_cmd() {
  local pts="$1"
  local label="$2"
  shift 2
  if eval "$@" >/dev/null 2>&1; then
    award "${pts}" "${label}"
  else
    deduct "${pts}" "${label}"
  fi
}

echo "========================================================================"
echo " Campus Placement & Drive Tracker — 100-Point DevOps Grader"
echo "========================================================================"

echo ""
echo "--- Phase 1: Core App, Contracts & Production Hygiene (20 pts) ---"
check_cmd 4 "Zero TODO stubs across codebase" \
  "! grep -rnE '(#|//)[[:space:]]*TODO\b' backend frontend database infra .github scripts"

check_cmd 4 "API service exposes /healthz, /readyz, /metrics, X-Request-ID & SIGTERM" \
  "grep -rq '/healthz' backend/api/src && grep -rq '/readyz' backend/api/src && grep -rq '/metrics' backend/api/src && grep -rq 'X-Request-ID' backend/api/src && grep -rq 'SIGTERM' backend/api/src"

check_cmd 4 "Worker service exposes /healthz, /readyz, /metrics, X-Request-ID & SIGTERM" \
  "grep -rq '/healthz' backend/worker/src && grep -rq '/readyz' backend/worker/src && grep -rq '/metrics' backend/worker/src && grep -rq 'X-Request-ID' backend/worker/src && grep -rq 'SIGTERM' backend/worker/src"

check_cmd 4 "PostgreSQL 16 Prisma schema, SQL migration & idempotent seed present" \
  "test -f database/schema.prisma && test -f database/seed.ts && ls database/migrations/*/migration.sql >/dev/null 2>&1"

check_cmd 4 "React 19 UI + Socket.IO Redis Pub/Sub adapter wired" \
  "grep -q '\"react\": \"19' frontend/package.json && grep -q '@socket.io/redis-adapter' backend/api/package.json && grep -q '@socket.io/redis-emitter' backend/worker/package.json"

echo ""
echo "--- Phase 2: Hardened Dockerfiles, NGINX Reverse Proxy & Compose (20 pts) ---"
check_cmd 4 "Zero unpinned :latest image tags across Dockerfiles, Compose, K8s & Helm" \
  "! grep -rnE 'image:[[:space:]]*[^[:space:]]+:latest|FROM[[:space:]]+[^[:space:]]+:latest' backend frontend infra docker-compose*.yml"

check_cmd 4 "All 4 Dockerfiles enforce non-root USER & HEALTHCHECK" \
  "for f in backend/api/Dockerfile backend/worker/Dockerfile frontend/Dockerfile infra/nginx/Dockerfile; do grep -qE '^USER[[:space:]]+(node|101)' \"\$f\" && grep -q 'HEALTHCHECK' \"\$f\" || exit 1; done"

check_cmd 4 "NGINX proxies 2 API replicas with WebSocket Upgrade headers" \
  "grep -q 'server api-1:4000' infra/nginx/conf.d/default.conf && grep -q 'server api-2:4000' infra/nginx/conf.d/default.conf && grep -q 'proxy_set_header Upgrade \$http_upgrade;' infra/nginx/conf.d/default.conf"

check_cmd 4 "NGINX enforces rate limiting (429), security headers & X-Request-ID JSON logs" \
  "grep -q 'limit_req_status 429;' infra/nginx/nginx.conf && grep -q 'X-Frame-Options' infra/nginx/conf.d/default.conf && grep -q 'Content-Security-Policy' infra/nginx/conf.d/default.conf && grep -q 'request_id' infra/nginx/nginx.conf"

check_cmd 4 "Profiled docker-compose.yml supports core, full & observability profiles" \
  "grep -q '\"core\"' docker-compose.yml && grep -q '\"full\"' docker-compose.yml && grep -q '\"observability\"' docker-compose.yml"

echo ""
echo "--- Phase 3: Kubernetes (k3d/k3s), Helm, NetworkPolicies, HPA & ArgoCD (20 pts) ---"
check_cmd 4 "Free k3d cluster config & EC2 k3s bootstrap scripts present" \
  "test -f infra/k8s/k3d-cluster.yaml && test -f infra/k8s/scripts/bootstrap-k3d.sh && test -f infra/k8s/scripts/bootstrap-k3s-ec2.sh"

check_cmd 4 "Helm workloads enforce runAsNonRoot, readOnlyRootFilesystem & drop ALL" \
  "grep -q 'runAsNonRoot: true' infra/helm/campus-placement/templates/api-deployment.yaml && grep -q 'readOnlyRootFilesystem: true' infra/helm/campus-placement/templates/api-deployment.yaml && grep -q 'drop: \[\"ALL\"\]' infra/helm/campus-placement/templates/api-deployment.yaml"

check_cmd 4 "Helm DB Migration Job with wait-for-postgres initContainer present" \
  "test -f infra/helm/campus-placement/templates/migration-job.yaml && grep -q 'wait-for-postgres' infra/helm/campus-placement/templates/migration-job.yaml"

check_cmd 4 "Zero-Trust NetworkPolicies (default-deny + least-privilege rules)" \
  "grep -q 'default-deny' infra/helm/campus-placement/templates/networkpolicies.yaml && grep -q 'allow-postgres' infra/helm/campus-placement/templates/networkpolicies.yaml && grep -q 'allow-redis' infra/helm/campus-placement/templates/networkpolicies.yaml"

check_cmd 4 "HPA (autoscaling/v2), k6 load test & ArgoCD GitOps manifests present" \
  "grep -q 'autoscaling/v2' infra/helm/campus-placement/templates/hpa.yaml && test -f tests/load/k6-placement-load.js && test -f infra/gitops/argocd/application.yaml"

echo ""
echo "--- Phase 4: DevSecOps CI/CD & AWS Free-Tier Terraform (20 pts) ---"
check_cmd 4 "CI enforces Gitleaks, SonarCloud, Checkov, Trivy CRITICAL gate & SBOM" \
  "grep -q 'gitleaks/gitleaks-action' .github/workflows/ci-devsecops.yml && grep -q 'SonarSource/sonarqube-scan-action' .github/workflows/ci-devsecops.yml && grep -q 'bridgecrewio/checkov-action' .github/workflows/ci-devsecops.yml && grep -q 'severity: CRITICAL' .github/workflows/ci-devsecops.yml && grep -q 'anchore/sbom-action' .github/workflows/ci-devsecops.yml"

check_cmd 4 "Free-Tier EC2 Terraform enforces t2/t3.micro, 2GB swap, IMDSv2 & encrypted EBS" \
  "grep -q 't3.micro' infra/terraform/free-tier-ec2/variables.tf && grep -q 'fallocate -l 2G /swapfile' infra/terraform/free-tier-ec2/user_data.sh.tpl && grep -q 'http_tokens' infra/terraform/free-tier-ec2/main.tf && grep -q 'encrypted' infra/terraform/free-tier-ec2/main.tf"

check_cmd 4 "Zero paid NAT Gateways, EKS control planes, or Multi-AZ RDS in free-tier-ec2" \
  "! grep -rnE 'aws_nat_gateway|aws_eks_cluster|multi_az[[:space:]]*=[[:space:]]*true' infra/terraform/free-tier-ec2/"

check_cmd 4 "\$5 monthly AWS Budget alarm & 1-command destroy script present" \
  "grep -q 'aws_budgets_budget' infra/terraform/free-tier-ec2/budgets.tf && grep -q 'terraform destroy -auto-approve' scripts/destroy-aws.sh"

check_cmd 4 "Validated-only cloud-prod module guarded by safety precondition interlock" \
  "grep -q 'confirm_paid_enterprise_apply' infra/terraform/cloud-prod/main.tf && test -f infra/terraform/cloud-prod/README.md"

echo ""
echo "--- Phase 5: Observability, Break-Fix SRE Labs & Interview Prep (20 pts) ---"
check_cmd 4 "Prometheus scrape config & SRE alert rules present" \
  "grep -q 'alert-rules.yml' infra/observability/prometheus.yml && grep -q 'CampusWorkerDown' infra/observability/alert-rules.yml && grep -q 'CampusApiHighP95Latency' infra/observability/alert-rules.yml"

check_cmd 4 "Provisioned Grafana SRE dashboard JSON & Loki datasource present" \
  "test -f infra/observability/grafana/dashboards/campus-placement-overview.json && test -f infra/observability/loki-config.yml && test -f infra/observability/grafana/provisioning/datasources/loki.yml"

check_cmd 4 "Grafana Cloud Free-Tier Alloy offload config (<96MB RAM) present" \
  "test -f infra/observability/grafana-cloud/config.alloy && test -f infra/observability/grafana-cloud/docker-compose.grafana-cloud.yml"

check_cmd 4 "3 Break-Fix SRE labs & per-phase classroom demos present" \
  "grep -q 'SRE Lab 1:' labs/phase-5/break-fix-sre-labs.md && grep -q 'SRE Lab 2:' labs/phase-5/break-fix-sre-labs.md && grep -q 'SRE Lab 3:' labs/phase-5/break-fix-sre-labs.md && test -f labs/phase-1/break-fix-demo.md && test -f labs/phase-2/break-fix-demo.md && test -f labs/phase-3/break-fix-demo.md && test -f labs/phase-4/break-fix-demo.md && test -f labs/phase-5/break-fix-demo.md"

check_cmd 4 "Principal DevOps Interview Q&As & root README present" \
  "test -f docs/interview-qa.md && test -f README.md"

if [ "${LIVE_MODE}" = "true" ]; then
  echo ""
  echo "--- Live Runtime Verification (--live) ---"
  if bash labs/phase-2/trainer-solution/verify-phase2.sh; then
    echo "[LIVE PASS] Live NGINX + 2-replica API + WebSocket + non-root checks succeeded."
  else
    echo "[LIVE FAIL] Live runtime verification failed."
    exit 1
  fi
fi

echo ""
echo "========================================================================"
GRADE="F"
if   [ "${SCORE}" -ge 90 ]; then GRADE="A (Principal Ready)"
elif [ "${SCORE}" -ge 80 ]; then GRADE="B (Production Ready)"
elif [ "${SCORE}" -ge 70 ]; then GRADE="C (Needs Hardening)"
fi
echo " FINAL SCORE: ${SCORE} / ${MAX_SCORE}  |  GRADE: ${GRADE}"
echo "========================================================================"

[ "${SCORE}" -ge "${PASS_THRESHOLD}" ]
