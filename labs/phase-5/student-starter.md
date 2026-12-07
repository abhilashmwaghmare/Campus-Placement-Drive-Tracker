# Phase 5 Lab — Student Starter Guide (Observability, Break-Fix SRE Labs & 100-Point Grader)

## Learning Objectives
By the end of this lab, you will:
1. Run the full observability profile (Prometheus + Alert Rules + Provisioned Grafana SRE Golden Signals Dashboard + Loki) locally, OR offload telemetry to **Grafana Cloud Free Tier** via **Grafana Alloy** (`<96 MB` RAM) on Free-Tier EC2.
2. Complete all 3 production Break-Fix SRE Labs in `labs/phase-5/break-fix-sre-labs.md`.
3. Run the 100-point automated grading script (`scripts/verify-student.sh`) and achieve `100/100`.
4. Practice the Principal DevOps interview Q&As in `docs/interview-qa.md`.

---

## Step-by-Step Tasks

### Task 1: Launch Full Stack + Observability Profile (Local Workstation)
```bash
cp labs/phase-2/trainer-solution/env.compose.example .env
docker compose --profile full --profile observability up -d --build
```
Verify endpoints:
- App via NGINX: `http://localhost:8080`
- Prometheus Targets & Alerts: `http://localhost:9090/targets` & `http://localhost:9090/alerts`
- Grafana SRE Dashboard: `http://localhost:3000` (Folder: **Campus Placement SRE** → **SRE Golden Signals**)

### Task 2: Free-Tier EC2 Offload Option (Grafana Cloud via Grafana Alloy)
On a 1 GB RAM AWS Free-Tier `t3.micro`, never run local Prometheus/Grafana/Loki alongside the app. Instead, add `GRAFANA_CLOUD_PROM_URL`, `GRAFANA_CLOUD_PROM_USER`, and `GRAFANA_CLOUD_API_TOKEN` to `.env` and run:
```bash
docker compose -f docker-compose.yml \
  -f infra/observability/grafana-cloud/docker-compose.grafana-cloud.yml \
  --profile full up -d
```

### Task 3: Execute the 3 Break-Fix SRE Labs
Follow `labs/phase-5/break-fix-sre-labs.md` sequentially:
1. **SRE Lab 1**: Split-brain WebSocket & flapping `/readyz` on `api-2`.
2. **SRE Lab 2**: BullMQ worker outage & zero-loss Redis queue backlog drain.
3. **SRE Lab 3**: Edge rate-limit `429` cascade & P95 latency analysis under `k6`.

### Task 4: Run the 100-Point Student Grader
```bash
# Static + contract audit (100 points)
bash scripts/verify-student.sh

# Full audit including live HTTP/WS/container runtime probes
bash scripts/verify-student.sh --live
```
