# Phase 5 — 3 Production Break-Fix SRE Labs

Each lab reproduces a real distributed-systems outage on the Campus Placement & Drive Tracker, guides root-cause investigation using **Prometheus alerts, Grafana Golden Signals, NGINX JSON access logs, and `X-Request-ID` tracing**, and verifies full recovery.

---

## SRE Lab 1: Split-Brain WebSocket Broadcast & Flapping `/readyz` on `api-2`

### Symptom
- Half of the students connected to `http://localhost:8080` stop receiving real-time drive updates.
- Polling `http://localhost:8080/readyz` alternates between `200 OK` and `503 Service Unavailable`.
- Prometheus fires **`CampusApiHigh5xxErrorRate`** (or shows elevated 503s strictly on `replica="api-2"`).

### Break Command (Inject Fault)
Disconnect ONLY `campus-api-2` from `backend_net` (simulating a misconfigured Security Group / NetworkPolicy / bad `REDIS_URL` on a single replica):
```bash
docker network disconnect project-1_backend_net campus-api-2 2>/dev/null || \
  docker network disconnect "$(docker inspect campus-api-2 --format '{{range $k,$v := .NetworkSettings.Networks}}{{if contains $k "backend"}}{{$k}}{{end}}{{end}}')" campus-api-2
```

### SRE Investigation Runbook
1. Probe `/readyz` 4 times through NGINX with trace IDs:
   ```bash
   for i in 1 2 3 4; do
     curl -s -w " -> HTTP %{http_code}\n" -H "X-Request-ID: sre-lab1-${i}" http://localhost:8080/readyz
   done
   ```
   Observe alternating `replicaId: "api-1"` (`200`) and `replicaId: "api-2"` (`503`, `postgres: down, redis: down`).
2. Correlate in NGINX JSON logs:
   ```bash
   docker logs campus-nginx --tail 20 | grep "sre-lab1"
   ```
   Notice `upstream_status:"503"` maps exclusively to `api-2`'s IP.
3. Inspect Grafana panel **HTTP Request Rate by API Replica** + **HTTP 5xx Error Ratio** to confirm blast radius is isolated to 50% of traffic (`api-2`).

### Fix & Verification
```bash
BACKEND_NET="$(docker inspect campus-api-1 --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' | tr ' ' '\n' | grep backend | head -n 1)"
docker network connect "${BACKEND_NET}" campus-api-2
sleep 3
for i in 1 2 3 4; do curl -s -w " -> HTTP %{http_code}\n" http://localhost:8080/readyz; done
```
Confirm 4/4 responses return `200 OK` across both `api-1` and `api-2`, and WebSocket broadcasts fan out cleanly across all tabs.

---

## SRE Lab 2: BullMQ Worker Outage & Zero-Loss Queue Backlog Recovery

### Symptom
- Students can still create drives and register (`HTTP 201`), **but** the **Live Worker Event Feed** freezes.
- Prometheus alert **`CampusWorkerDown`** fires within 30 seconds (`up{job="campus-worker"} == 0`).
- Grafana panel **BullMQ Jobs Enqueued vs. Worker Processed** shows enqueued rate > 0 while processed rate drops to 0.

### Break Command (Inject Fault)
Stop the BullMQ worker container and generate 3 new placement drives while it is down:
```bash
docker stop campus-worker
for i in 1 2 3; do
  curl -fsS -X POST http://localhost:8080/api/v1/drives \
    -H "Content-Type: application/json" \
    -H "X-Request-ID: sre-lab2-queued-${i}" \
    -d "{\"companyName\":\"QueueBacklog Corp ${i}\",\"roleTitle\":\"SRE\",\"packageLpa\":17.0,\"location\":\"Remote\",\"driveDate\":\"2026-12-01T09:00:00Z\",\"minCgpa\":7.0,\"maxSeats\":15,\"status\":\"OPEN\"}" >/dev/null
done
```

### SRE Investigation Runbook
1. Check Prometheus Alerts UI (`http://localhost:9090/alerts`) and confirm **`CampusWorkerDown`** transitions from `Pending` → `Firing`.
2. Inspect durable queue depth in Redis 7 (`--appendonly yes --maxmemory-policy noeviction`):
   ```bash
   docker exec campus-redis redis-cli LLEN bull:placement-events:wait
   ```
   Observe `3` waiting jobs safely buffered in Redis — **zero data loss** because API and Worker are asynchronously decoupled via BullMQ!
3. Check Grafana panel **Worker Up** (`0` red stat) and verify `placement_jobs_enqueued_total` increased while `worker_jobs_processed_total` remained flat.

### Fix & Verification
```bash
docker start campus-worker
sleep 3
docker exec campus-redis redis-cli LLEN bull:placement-events:wait
curl -fsS "http://localhost:8080/api/v1/audit-events?limit=10" | grep "sre-lab2-queued"
```
Confirm:
- Redis waiting queue drains to `0`.
- All 3 `AuditEvent` rows appear in PostgreSQL with exact propagated `requestId` (`sre-lab2-queued-1..3`).
- `CampusWorkerDown` clears automatically in Prometheus!

---

## SRE Lab 3: Edge Rate-Limit Cascade (`429`) & P95 Latency Spike Under `k6` Burst

### Symptom
- Under sudden campus placement registration rush (simulated with `k6`), users report intermittent failures (`HTTP 429 Too Many Requests`) and elevated tail latency (`P95 > 500ms`).
- Prometheus alert **`CampusApiHighP95Latency`** approaches/triggers and NGINX JSON access logs flood with `"status":429`.

### Break Command (Inject Fault)
Fire an aggressive `k6` burst against NGINX (`http://localhost:8080`) that exceeds the `api_limit` (`20r/s`, `burst=40`) zone:
```bash
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd)/tests/load:/scripts:ro" \
  -e TARGET_URL=http://host.docker.internal:8080 \
  grafana/k6:0.56.0 run --vus 80 --duration 30s /scripts/k6-placement-load.js
```

### SRE Investigation Runbook
1. Quantify `200` vs `429` vs `5xx` distribution in NGINX structured JSON access logs:
   ```bash
   docker logs campus-nginx --since 2m | grep -o '"status":[0-9]*' | sort | uniq -c
   ```
2. Open Grafana (`http://localhost:3000` → **Campus Placement SRE → SRE Golden Signals**) and correlate:
   - **HTTP Latency Quantiles (P50 / P95 / P99)** — verify API backends stayed fast because NGINX shed excess burst traffic at the edge rather than crashing PostgreSQL!
   - **HTTP Request Rate by API Replica** — verify `api-1` and `api-2` split load evenly (~50/50).
3. In Kubernetes (`k3d`), inspect `kubectl -n campus-placement get hpa` to observe horizontal scale-out from 2 → 4+ pods when sustained CPU exceeds 60%.

### Fix & Tuning Discussion
- For legitimate campus registration spikes (e.g., 200 students behind a single university NAT IP), tune `infra/nginx/nginx.conf` (`rate=50r/s`, `burst=100`) OR key rate limiting on authenticated user token rather than `$binary_remote_addr` alone.
- Re-run `k6` at realistic load (`--vus 25 --duration 30s`) and confirm `http_req_failed < 1%` and `p(95) < 500ms`!
