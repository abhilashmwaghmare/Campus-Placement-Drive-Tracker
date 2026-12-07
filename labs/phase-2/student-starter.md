# Phase 2 Lab — Student Starter Guide (Hardened Containers & NGINX Reverse Proxy)

## Learning Objectives
By the end of this lab, you will:
1. Build hardened multi-stage, non-root Docker images for `api`, `worker`, `web`, and `nginx`.
2. Verify every running container operates as a non-root UID with `read_only` root filesystems and dropped Linux capabilities.
3. Run the profiled `docker-compose.yml` across `core`, `full`, and `observability` profiles.
4. Prove NGINX round-robin load balancing across `api-1` and `api-2`, sticky Socket.IO WebSocket upgrades (`101 Switching Protocols`), `X-Request-ID` JSON access logging, security headers, and `429 Too Many Requests` rate limiting.

---

## Step-by-Step Tasks

### Task 1: Configure `.env` and Launch the `full` Profile
1. Copy `.env.example` (or `labs/phase-2/trainer-solution/env.compose.example`) to `.env` and customize `POSTGRES_PASSWORD` and `GRAFANA_ADMIN_PASSWORD`.
2. Build and launch the full multi-replica stack behind NGINX:
   ```bash
   docker compose --profile full up -d --build
   docker compose --profile full ps
   ```
3. Confirm `campus-db-migrate` exited with code `0` (`Exited (0)`) and all other containers report `(healthy)`.

### Task 2: Audit Container Security (Non-Root & Read-Only Root FS)
1. Verify zero containers run as UID `0` (root):
   ```bash
   for c in campus-postgres campus-redis campus-api-1 campus-api-2 campus-worker campus-web campus-nginx; do
     printf "%-18s -> " "$c"
     docker exec "$c" id -u
   done
   ```
   Expected UIDs: `postgres=70`, `redis=999`, `api-1/api-2/worker=1000`, `web/nginx=101`.
2. Prove read-only root filesystem blocks runtime tampering inside `campus-api-1`:
   ```bash
   docker exec campus-api-1 touch /app/hacked.txt
   ```
   Expected result: `touch: /app/hacked.txt: Read-only file system`.

### Task 3: Verify Round-Robin Load Balancing & `X-Request-ID`
1. Send 6 requests through NGINX (`http://localhost:8080/api/v1/stats`) and observe alternating `replicaId` (`api-1` and `api-2`):
   ```bash
   for i in 1 2 3 4 5 6; do
     curl -s -H "X-Request-ID: lb-test-${i}" http://localhost:8080/api/v1/stats | grep -o '"replicaId":"[^"]*"'
   done
   ```
2. Inspect NGINX structured JSON logs for `lb-test-1` and confirm both `request_id` and `upstream_addr` are recorded:
   ```bash
   docker logs campus-nginx --tail 20 | grep "lb-test-1"
   ```

### Task 4: Verify Security Headers, Edge `/metrics` Protection & Rate Limiting
1. Inspect security headers returned by NGINX:
   ```bash
   curl -sI http://localhost:8080/ | grep -iE "x-frame-options|x-content-type-options|content-security-policy|referrer-policy|x-request-id|server:"
   ```
   Confirm `Server: nginx` shows NO version number (`server_tokens off`).
2. Confirm `/metrics` is blocked at the public edge (`403`) while reachable internally on localhost/Docker network:
   ```bash
   curl -s -o /dev/null -w "Edge /metrics -> HTTP %{http_code}\n" http://localhost:8080/metrics
   curl -s -o /dev/null -w "Local API /metrics -> HTTP %{http_code}\n" http://127.0.0.1:4000/metrics
   ```
3. Trigger the edge rate limiter (`20r/s`, `burst=40`) by firing 80 rapid requests:
   ```bash
   seq 1 80 | xargs -P 20 -I{} curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/v1/stats | sort | uniq -c
   ```
   Confirm you see a mix of `200` and `429` responses.

### Task 5: Test Profiles (`core` and `observability`)
- Minimal core stack only:
  ```bash
  docker compose --profile full down
  docker compose --profile core up -d
  ```
- Full stack + Prometheus (`:9090`) & Grafana (`:3000`):
  ```bash
  docker compose --profile full --profile observability up -d
  ```

### Automated Self-Check
```bash
bash labs/phase-2/trainer-solution/verify-phase2.sh
```
