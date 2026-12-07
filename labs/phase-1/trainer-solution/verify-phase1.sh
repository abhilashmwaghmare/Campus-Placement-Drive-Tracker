#!/usr/bin/env bash
set -euo pipefail

API_URL="${API_URL:-http://localhost:4000}"
WORKER_URL="${WORKER_URL:-http://localhost:4002}"
TRACE_ID="phase1-smoke-$(date +%s)"

pass() { printf "\033[32m[PASS]\033[0m %s\n" "$1"; }
fail() { printf "\033[31m[FAIL]\033[0m %s\n" "$1"; exit 1; }

echo "=== Phase 1 End-to-End Verification (Trace ID: ${TRACE_ID}) ==="

# 1. API healthz & readyz
curl -fsS "${API_URL}/healthz" | grep -q '"status":"ok"' && pass "API /healthz is ok" || fail "API /healthz failed"
curl -fsS "${API_URL}/readyz" | grep -q '"status":"ready"' && pass "API /readyz is ready" || fail "API /readyz failed"
curl -fsS "${API_URL}/metrics" | grep -q 'http_requests_total' && pass "API /metrics exposes http_requests_total" || fail "API /metrics missing expected series"

# 2. Worker healthz, readyz & metrics
curl -fsS "${WORKER_URL}/healthz" | grep -q '"status":"ok"' && pass "Worker /healthz is ok" || fail "Worker /healthz failed"
curl -fsS "${WORKER_URL}/readyz" | grep -q '"status":"ready"' && pass "Worker /readyz is ready" || fail "Worker /readyz failed"
curl -fsS "${WORKER_URL}/metrics" | grep -q 'worker_jobs_processed_total' && pass "Worker /metrics exposes worker_jobs_processed_total" || fail "Worker /metrics missing expected series"

# 3. X-Request-ID propagation on POST /api/v1/drives
HEADERS_FILE="$(mktemp)"
BODY_FILE="$(mktemp)"
trap 'rm -f "${HEADERS_FILE}" "${BODY_FILE}"' EXIT

HTTP_CODE="$(curl -sS -D "${HEADERS_FILE}" -o "${BODY_FILE}" -w '%{http_code}' \
  -X POST "${API_URL}/api/v1/drives" \
  -H "Content-Type: application/json" \
  -H "X-Request-ID: ${TRACE_ID}" \
  -d '{"companyName":"Phase1 Verify Corp","roleTitle":"DevOps Engineer","packageLpa":16.5,"location":"Bengaluru","driveDate":"2026-10-01T09:00:00Z","minCgpa":7.0,"maxSeats":10,"status":"OPEN"}')"

[ "${HTTP_CODE}" = "201" ] && pass "POST /api/v1/drives returned 201" || fail "POST /api/v1/drives returned ${HTTP_CODE}: $(cat "${BODY_FILE}")"
grep -i "^x-request-id: ${TRACE_ID}" "${HEADERS_FILE}" >/dev/null && pass "X-Request-ID echoed in HTTP response header" || fail "X-Request-ID missing in response headers"

# 4. Confirm BullMQ worker processed job and stored AuditEvent with matching requestId
MATCHED="false"
for _ in 1 2 3 4 5; do
  if curl -fsS "${API_URL}/api/v1/audit-events?limit=10" | grep -q "${TRACE_ID}"; then
    MATCHED="true"
    break
  fi
  sleep 1
done

[ "${MATCHED}" = "true" ] && pass "BullMQ worker persisted AuditEvent with propagated requestId=${TRACE_ID}" || fail "Worker did not persist AuditEvent for ${TRACE_ID}"

echo "=== All Phase 1 checks PASSED ==="
