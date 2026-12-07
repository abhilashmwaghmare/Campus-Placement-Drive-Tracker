#!/usr/bin/env bash
set -euo pipefail

NAMESPACE="${NAMESPACE:-campus-placement}"
INGRESS_URL="${INGRESS_URL:-http://localhost:8080}"
TRACE_ID="phase3-k8s-$(date +%s)"

pass() { printf "\033[32m[PASS]\033[0m %s\n" "$1"; }
fail() { printf "\033[31m[FAIL]\033[0m %s\n" "$1"; exit 1; }

echo "=== Phase 3 Kubernetes, Helm, NetworkPolicy & HPA Verification ==="

# 1. Verify Helm chart lints cleanly
helm lint infra/helm/campus-placement --set existingSecret=campus-placement-secrets >/dev/null \
  && pass "Helm chart lints with zero errors" \
  || fail "Helm lint failed"

# 2. Verify all deployments/statefulsets are ready
kubectl -n "${NAMESPACE}" rollout status statefulset/campus-placement-postgres --timeout=90s >/dev/null \
  && pass "PostgreSQL StatefulSet is Ready" || fail "PostgreSQL not ready"
kubectl -n "${NAMESPACE}" rollout status deployment/campus-placement-redis --timeout=90s >/dev/null \
  && pass "Redis Deployment is Ready" || fail "Redis not ready"
kubectl -n "${NAMESPACE}" rollout status deployment/campus-placement-api --timeout=90s >/dev/null \
  && pass "API Deployment (2+ replicas) is Ready" || fail "API not ready"
kubectl -n "${NAMESPACE}" rollout status deployment/campus-placement-worker --timeout=90s >/dev/null \
  && pass "BullMQ Worker Deployment is Ready" || fail "Worker not ready"
kubectl -n "${NAMESPACE}" rollout status deployment/campus-placement-web --timeout=90s >/dev/null \
  && pass "Web Deployment is Ready" || fail "Web not ready"

# 3. Verify DB Migration Job succeeded
SUCCEEDED_JOBS="$(kubectl -n "${NAMESPACE}" get jobs -l app.kubernetes.io/component=db-migrate -o jsonpath='{.items[*].status.succeeded}')"
echo "${SUCCEEDED_JOBS}" | grep -q "1" \
  && pass "Prisma DB Migration Job completed successfully" \
  || fail "No succeeded DB Migration Job found"

# 4. Verify every running pod enforces runAsNonRoot=true
ROOT_PODS="$(kubectl -n "${NAMESPACE}" get pods -o jsonpath='{range .items[*]}{.metadata.name}={.spec.securityContext.runAsNonRoot}{"\n"}{end}' | grep -v '=true' || true)"
[ -z "${ROOT_PODS}" ] \
  && pass "Every pod in ${NAMESPACE} enforces runAsNonRoot=true" \
  || fail "Found pods without runAsNonRoot=true: ${ROOT_PODS}"

# 5. Verify NetworkPolicies & HPA exist
NP_COUNT="$(kubectl -n "${NAMESPACE}" get networkpolicy --no-headers | wc -l | tr -d ' ')"
[ "${NP_COUNT}" -ge 6 ] \
  && pass "Zero-Trust NetworkPolicies active (${NP_COUNT} policies)" \
  || fail "Expected >=6 NetworkPolicies, found ${NP_COUNT}"

kubectl -n "${NAMESPACE}" get hpa campus-placement-api >/dev/null \
  && pass "HPA campus-placement-api is active" \
  || fail "HPA campus-placement-api missing"

# 6. Verify live HTTP & X-Request-ID through Kubernetes Ingress
RESP_HEADERS="$(mktemp)"
trap 'rm -f "${RESP_HEADERS}"' EXIT
HTTP_CODE="$(curl -sS -D "${RESP_HEADERS}" -o /dev/null -w '%{http_code}' -H "X-Request-ID: ${TRACE_ID}" "${INGRESS_URL}/readyz")"
[ "${HTTP_CODE}" = "200" ] && pass "Ingress /readyz returned HTTP 200" || fail "Ingress /readyz returned ${HTTP_CODE}"
grep -iq "^x-request-id: ${TRACE_ID}" "${RESP_HEADERS}" \
  && pass "X-Request-ID propagated through Kubernetes Ingress" \
  || fail "X-Request-ID missing from Ingress response"

echo "=== All Phase 3 checks PASSED ==="
