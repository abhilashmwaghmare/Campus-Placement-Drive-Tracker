#!/usr/bin/env bash
set -euo pipefail

PROXY_URL="${PROXY_URL:-http://localhost:8080}"
TRACE_ID="phase2-verify-$(date +%s)"

pass() { printf "\033[32m[PASS]\033[0m %s\n" "$1"; }
fail() { printf "\033[31m[FAIL]\033[0m %s\n" "$1"; exit 1; }

echo "=== Phase 2 Hardened Docker & NGINX Verification (Trace ID: ${TRACE_ID}) ==="

# 1. Verify every running app/infra container is non-root (UID != 0)
for cname in campus-postgres campus-redis campus-api-1 campus-api-2 campus-worker campus-web campus-nginx; do
  UID_VAL="$(docker exec "${cname}" id -u)"
  [ "${UID_VAL}" != "0" ] && pass "${cname} runs as non-root UID=${UID_VAL}" || fail "${cname} is running as root (UID 0)!"
done

# 2. Verify NGINX health & security headers & X-Request-ID echo
HEADERS="$(curl -sSI -H "X-Request-ID: ${TRACE_ID}" "${PROXY_URL}/")"
echo "${HEADERS}" | grep -iq "^x-frame-options: DENY" && pass "X-Frame-Options: DENY present" || fail "Missing X-Frame-Options"
echo "${HEADERS}" | grep -iq "^x-content-type-options: nosniff" && pass "X-Content-Type-Options: nosniff present" || fail "Missing X-Content-Type-Options"
echo "${HEADERS}" | grep -iq "^content-security-policy:" && pass "Content-Security-Policy present" || fail "Missing CSP header"
echo "${HEADERS}" | grep -iq "^x-request-id: ${TRACE_ID}" && pass "NGINX propagated X-Request-ID=${TRACE_ID}" || fail "X-Request-ID not propagated"

# 3. Verify /metrics is blocked (403) at the public edge
EDGE_METRICS_CODE="$(curl -s -o /dev/null -w '%{http_code}' "${PROXY_URL}/metrics")"
[ "${EDGE_METRICS_CODE}" = "403" ] && pass "Public /metrics blocked with HTTP 403 at NGINX edge" || fail "Public /metrics returned ${EDGE_METRICS_CODE} (expected 403)"

# 4. Verify round-robin load balancing across api-1 and api-2
REPLICAS=""
for i in 1 2 3 4 5 6; do
  R="$(curl -fsS -H "X-Request-ID: ${TRACE_ID}-rr-${i}" "${PROXY_URL}/api/v1/stats" | grep -o '"replicaId":"[^"]*"' || true)"
  REPLICAS="${REPLICAS} ${R}"
done
echo "${REPLICAS}" | grep -q '"replicaId":"api-1"' && echo "${REPLICAS}" | grep -q '"replicaId":"api-2"' \
  && pass "NGINX load-balances REST traffic across both api-1 and api-2" \
  || fail "Expected traffic on both api-1 and api-2, got: ${REPLICAS}"

# 5. Verify WebSocket upgrade (101 Switching Protocols)
WS_STATUS="$(curl -sS -i -N --max-time 2 \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "X-Request-ID: ${TRACE_ID}-ws" \
  "${PROXY_URL}/socket.io/?EIO=4&transport=websocket" 2>/dev/null | head -n 1 || true)"
echo "${WS_STATUS}" | grep -q "101" && pass "WebSocket upgrade succeeded (${WS_STATUS%$'\r'})" || fail "WebSocket upgrade failed: ${WS_STATUS}"

# 6. Verify NGINX structured JSON access log contains our X-Request-ID
docker logs campus-nginx --tail 50 | grep -q "\"request_id\":\"${TRACE_ID}\"" \
  && pass "NGINX JSON access logs captured request_id=${TRACE_ID}" \
  || fail "NGINX JSON access logs missing request_id=${TRACE_ID}"

# 7. Verify rate limiting returns 429 under burst flood
RATE_CODES="$(seq 1 85 | xargs -P 25 -I{} curl -s -o /dev/null -w "%{http_code}\n" "${PROXY_URL}/api/v1/stats")"
echo "${RATE_CODES}" | grep -q "^429$" && pass "NGINX rate limiting enforced (HTTP 429 triggered)" || fail "Rate limit did not trigger 429"

echo "=== All Phase 2 checks PASSED ==="
