# Phase 1 — 5-Minute "Break-First, Fix-Second" Classroom Demo

## Concept Being Taught
**Liveness (`/healthz`) vs. Readiness (`/readyz`) & Graceful Dependency Degradation**

Students frequently wire `/healthz` to check PostgreSQL/Redis, which causes Kubernetes or Docker to enter a **crash-loop restart storm** whenever a downstream database blips. In this 5-minute demo, we break Redis live and observe why `/healthz` stays `200 OK` while `/readyz` flips to `503 Service Unavailable` across both the API and BullMQ Worker.

---

## Minute-by-Minute Script (5 Minutes)

### Minute 0–1: Baseline (Everything Green)
With API (`:4000`), Worker (`:4002`), and Web (`:5173`) running:
```bash
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4000/healthz
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4000/readyz
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4002/readyz
```
Point out: both `/healthz` and `/readyz` return `HTTP 200`, and `checks.redis` is `"up"`.

### Minute 1–2: BREAK IT (Stop Redis Without Touching API or Worker)
```bash
docker stop campus-placement-redis
```
Wait 2 seconds, then probe again:
```bash
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4000/healthz
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4000/readyz
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4002/readyz
```

### Minute 2–3: Observe & Discuss
- `/healthz` STILL returns **`HTTP 200`** — the Node.js event loop is healthy, so orchestrators must **NOT** kill and restart the pod!
- `/readyz` on **both** API (`:4000`) and Worker (`:4002`) immediately returns **`HTTP 503`** with:
  ```json
  { "status": "not_ready", "checks": { "postgres": "up", "redis": "down" } }
  ```
- Structured JSON logs emit clean `Redis client error` lines instead of crashing the Node.js process with an unhandled exception.
- Ask the class: *"What would happen in Kubernetes if `/healthz` checked Redis?"*
  - Answer: Every API and Worker pod would be killed simultaneously and enter `CrashLoopBackOff`, creating a thundering herd when Redis recovers.

### Minute 3–4: FIX IT (Restore Redis)
```bash
docker start campus-placement-redis
```
Wait 3 seconds, then re-probe:
```bash
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4000/readyz
curl -s -w " -> HTTP %{http_code}\n" http://localhost:4002/readyz
```

### Minute 4–5: Prove Full Recovery
- Both `/readyz` endpoints return **`HTTP 200`** automatically — zero restarts needed.
- Create a drive or advance a student stage in `http://localhost:5173` and verify the BullMQ Worker immediately processes the job and broadcasts `worker:event` back to the UI.
