# Principal DevOps & SRE Interview Q&As (Campus Placement & Drive Tracker)

Use these 15 scenario-driven questions to explain architectural decisions from this repository in Senior/Principal DevOps & SRE interviews.

---

### 1. Why does Socket.IO behind 2 NGINX replicas need BOTH `ip_hash` AND the Redis 7 Pub/Sub adapter?
- **`ip_hash` (sticky routing on `/socket.io/`)** is required during Socket.IO's HTTP long-polling handshake before upgrading to WebSocket (`101 Switching Protocols`). Without stickiness, handshake request #1 hits `api-1` and request #2 hits `api-2`, which rejects the unknown Engine.IO session with `400 Session ID unknown`.
- **`@socket.io/redis-adapter`** solves cross-replica fan-out: when a recruiter creates a drive on `api-2` (or the BullMQ worker emits `worker:event` via `@socket.io/redis-emitter`), Redis Pub/Sub broadcasts it to `api-1` so clients pinned to `api-1` update instantaneously.
- Meanwhile, stateless `/api/` traffic stays **round-robin** (`upstream api_backend`) for even CPU distribution.

### 2. Why should `/healthz` NEVER check PostgreSQL or Redis, while `/readyz` MUST check both?
- `/healthz` is a **liveness probe** — if it fails, Kubernetes/Docker kills and restarts the container. If PostgreSQL blips for 10 seconds and `/healthz` checks PostgreSQL, every replica enters `CrashLoopBackOff`, creating a thundering herd on recovery.
- `/readyz` is a **readiness probe** — failing `/readyz` (`503`) cleanly removes the pod from Service endpoints without restarting the process, and traffic resumes automatically once the dependency recovers.

### 3. Why did we configure Redis with `--maxmemory-policy noeviction` for BullMQ?
- Caching policies like `allkeys-lru` silently evict BullMQ metadata keys (`bull:placement-events:*`), corrupting active locks and causing stalled or silently dropped jobs. `noeviction` guarantees queue integrity and surfaces memory pressure loudly instead of losing student registrations.

### 4. Why do Kubernetes API pods include a `preStop: sleep 5` hook alongside `SIGTERM` handling?
- In Kubernetes, removing a Pod IP from kube-proxy/Ingress endpoints happens **asynchronously** in parallel with sending `SIGTERM`. Without `preStop: sleep 5`, the API could start closing connections while NGINX/Traefik still routes new requests to it, causing brief `502 Bad Gateway` spikes during rolling deploys. `preStop` gives endpoint propagation 5 seconds to complete before `SIGTERM` drains in-flight HTTP/WS connections cleanly.

### 5. Why use `nginxinc/nginx-unprivileged:1.27.3-alpine` (port 8080) with `read_only: true` and `tmpfs: /tmp`?
- Standard `nginx` binds port `80` (requiring `CAP_NET_BIND_SERVICE` or root) and writes PID/temp buffers to `/var/run` and `/var/cache/nginx`. Running unprivileged as UID `101` on port `8080` with `cap_drop: [ALL]`, `no-new-privileges:true`, `read_only: true`, and `tmpfs: /tmp` prevents runtime binary tampering and privilege escalation if an NGINX vulnerability is exploited.

### 6. Why did we NOT make the Prisma DB Migration Job a `pre-install` Helm hook when PostgreSQL is inside the same chart?
- Helm executes `pre-install` hooks **before** rendering/applying normal chart resources. If `StatefulSet/postgres` is in the same chart, a `pre-install` migration Job deadlocks waiting for a database that does not exist yet. Using `post-install,post-upgrade` with a `wait-for-postgres` initContainer — or **ArgoCD SyncWaves** (`0`: Data → `1`: Migration Job → `2`: App Workloads) — guarantees deterministic ordering on both fresh installs and upgrades.

### 7. How do our Zero-Trust Kubernetes `NetworkPolicies` limit blast radius if the frontend container is compromised?
- `default-deny` blocks all ingress and egress across the namespace. Only `api`, `worker`, and `db-migrate` labels are allowed to reach `postgres:5432` and `redis:6379`. Even with shell execution inside the `web` pod, L3/L4 connections to PostgreSQL and Redis are dropped at the CNI layer.

### 8. Why is `/metrics` blocked with `403` at the NGINX edge and omitted from Kubernetes Ingress?
- Prometheus `/metrics` leaks internal operational intelligence (Node version, memory footprint, route cardinality, active user counts, replica names). Exposing it only on the internal `backend_net` / ClusterIP scraped by Prometheus (allowed via explicit `allow-metrics-scrape` NetworkPolicy) follows defense-in-depth.

### 9. How does `X-Request-ID` propagation accelerate Mean Time to Resolution (MTTR)?
- NGINX preserves or generates `$req_id`, echoes it to the browser, logs it in JSON alongside `upstream_addr`, forwards it to Express (`pino` child logger), Express embeds it in the BullMQ job payload, and the Worker logs it and stores it on `AuditEvent.requestId`. One `grep` or Loki query traces a failing student registration end-to-end across 4 distributed hops in seconds.

### 10. Why offload CI/CD, SAST, Trivy, and Observability instead of hosting Jenkins + SonarQube on Free-Tier EC2?
- Jenkins + SonarQube (JVM + Elasticsearch) require 4–8 GB RAM and would instantly OOM-kill a 1 GB `t3.micro` instance. Offloading to GitHub Actions, SonarCloud, GHCR, stateless Trivy/Checkov/Gitleaks steps, and **Grafana Cloud Free Tier via Grafana Alloy (<96 MB RAM)** keeps EC2 fast, $0-safe, and operationally zero-maintenance.

### 11. How do we prevent surprise AWS bills while still demonstrating enterprise EKS/Multi-AZ Terraform skills?
- Live deployments use `infra/terraform/free-tier-ec2` (`t3.micro` + 2 GB swap, single public subnet with strict Security Group, **zero NAT Gateway** saving ~$33/mo, **zero EKS** saving ~$73/mo, **$5/month AWS Budget alarm**, and `scripts/destroy-aws.sh`).
- Enterprise Multi-AZ VPC + EKS + Multi-AZ RDS lives in `infra/terraform/cloud-prod/` as a **validated-only** reference guarded by `confirm_paid_enterprise_apply = false` preconditions and continuously checked by `terraform validate` + Checkov in CI.

### 12. Why enforce IMDSv2 (`http_tokens = "required"`) and keyless AWS SSM Session Manager on EC2?
- IMDSv1 allows Server-Side Request Forgery (SSRF) vulnerabilities to steal temporary IAM credentials with a simple `GET http://169.254.169.254/...`. IMDSv2 requires a `PUT` session token with hop limit `1`. Pairing it with `AmazonSSMManagedInstanceCore` eliminates open SSH port 22 and static `.pem` key management entirely.

### 13. Why generate a CycloneDX SBOM alongside a Trivy `CRITICAL` build gate?
- Trivy catches **known** `CRITICAL` CVEs at build time and blocks the pipeline (`exit-code: "1"`). A **CycloneDX SBOM** catalogs every OS and npm transitive package inside each shipped image so when a zero-day CVE (like a future Log4Shell/OpenSSL flaw) drops next month, you can query SBOM artifacts in seconds without rebuilding images.

### 14. Why configure `scaleDown.stabilizationWindowSeconds: 120` on the Kubernetes HPA?
- Campus placement traffic arrives in spiky waves (e.g., drive announcement → burst → brief lull → next round). Scaling up fast (`15s` window) protects P95 latency, while a `120s` scale-down window prevents pod thrashing and unnecessary WebSocket disconnects during transient lulls.

### 15. How do you explain the difference between Prometheus `rate()` vs `irate()` in SLO alerting?
- `rate(http_requests_total[5m])` computes the smooth average per-second rate across the full 5-minute window, making it reliable for alerting (`CampusApiHigh5xxErrorRate`) without paging on single-scrape jitter. `irate()` only uses the last two scrape points and is reserved for high-resolution debugging dashboards, never alerts.
