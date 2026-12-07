# Phase 5 — 5-Minute "Break-First, Fix-Second" Classroom Demo

## Concept Being Taught
**Live SRE Alerting (`CampusWorkerDown`) + Zero-Loss Queue Durability + `X-Request-ID` Forensic Tracing**

In 5 minutes, we kill the BullMQ worker live in class, watch Prometheus fire **`CampusWorkerDown`** and Grafana's **Worker Up** panel turn red while requests keep succeeding (`201 Created`) into Redis, then restart the worker and watch every queued job drain with exact `X-Request-ID` correlation.

---

## Minute-by-Minute Script (5 Minutes)

### Minute 0–1: Open Dashboards (Green State)
- Open Prometheus Alerts (`http://localhost:9090/alerts`) and Grafana (`http://localhost:3000` → **SRE Golden Signals**).
- Show `API Replicas Up = 2` and `Worker Up = 1`.

### Minute 1–2: BREAK IT (Kill BullMQ Worker & Enqueue Live Traffic)
```bash
docker stop campus-worker
curl -fsS -X POST http://localhost:8080/api/v1/drives \
  -H "Content-Type: application/json" \
  -H "X-Request-ID: demo-sre-phase5-001" \
  -d '{"companyName":"AlertDemo Corp","roleTitle":"Platform SRE","packageLpa":20.0,"location":"Bengaluru","driveDate":"2026-12-10T09:00:00Z","minCgpa":7.5,"maxSeats":10,"status":"OPEN"}'
```

### Minute 2–3: Observe Alert Firing & Queue Buffering
- Refresh Prometheus Alerts (`http://localhost:9090/alerts`): **`CampusWorkerDown`** flips to **FIRING (red)** after 30s!
- Prove the job was NOT lost despite the worker outage:
  ```bash
  docker exec campus-redis redis-cli LLEN bull:placement-events:wait
  ```
  Output: `1` (durably stored in Redis AOF with `noeviction`).

### Minute 3–4: FIX IT (Restart Worker)
```bash
docker start campus-worker
```

### Minute 4–5: Prove Zero-Loss Drain & End-to-End `X-Request-ID` Correlation
```bash
sleep 2
docker logs campus-worker --tail 10 | grep "demo-sre-phase5-001"
curl -fsS "http://localhost:8080/api/v1/audit-events?limit=5" | grep "demo-sre-phase5-001"
```
- The exact `demo-sre-phase5-001` trace ID appears in Worker JSON logs, PostgreSQL `audit_events`, and the live React 19 Worker Event Feed, while **`CampusWorkerDown`** resolves back to green in Prometheus!
