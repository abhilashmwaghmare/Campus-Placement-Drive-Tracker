# Real-Time Campus Placement & Drive Tracker

Production-grade full-stack + DevSecOps reference platform built with **React 19 / TypeScript**, **Node.js 22 (Express + Socket.IO + Redis 7 Pub/Sub adapter)**, **BullMQ Worker**, **PostgreSQL 16 (Prisma)**, **NGINX Reverse Proxy** (2 API replicas), **Kubernetes (`k3d` / Free-Tier EC2 `k3s` + Helm + NetworkPolicies + HPA + ArgoCD)**, **GitHub Actions DevSecOps** (Gitleaks, SonarCloud, Checkov, Trivy `CRITICAL` gate, CycloneDX SBOM), **AWS Free-Tier Terraform (`t3.micro` + 2 GB swap + `$5` budget alarm)**, and **Prometheus / Grafana / Loki / Grafana Cloud Alloy**.

## Live Preview (`http://localhost:8080` via NGINX Reverse Proxy)

![Campus Placement & Drive Tracker Live Dashboard](docs/assets/live-dashboard-preview.png)

---

## Start Here — Frontend, Backend & Database Map (For Students)

New to company-style monorepos? Read the step-by-step integration walkthrough in **[docs/student-guide-integration.md](docs/student-guide-integration.md)**:

| Layer | Folder | Guide |
| --- | --- | --- |
| **Frontend** (React 19 + TS + Vite) | `frontend/` | [frontend/README.md](frontend/README.md) |
| **Backend API** (Node 22 + Express + Socket.IO) | `backend/api/` | [backend/api/README.md](backend/api/README.md) |
| **Backend Worker** (Node 22 + BullMQ + Redis Emitter) | `backend/worker/` | [backend/worker/README.md](backend/worker/README.md) |
| **Database** (PostgreSQL 16 + Prisma Migrations & Seed) | `database/` | [database/README.md](database/README.md) |

---

## Architecture & Contracts

- **Step-by-Step Deployment Guide (Docker, EC2, Terraform, K8s, GitHub Actions, GitLab CI, Jenkins)**: [docs/deployment-guide.md](docs/deployment-guide.md)
- Student Frontend ↔ Backend ↔ Database Guide: [docs/student-guide-integration.md](docs/student-guide-integration.md)
- System architecture & Mermaid diagram: [docs/architecture.md](docs/architecture.md)
- REST API, WebSocket, BullMQ & DB contracts: [docs/contracts.md](docs/contracts.md)
- Architecture Decision Record (ADR-0001): [docs/adr/0001-architecture-decisions.md](docs/adr/0001-architecture-decisions.md)
- On-call SRE Alert Runbooks: [docs/runbooks/sre-alerts.md](docs/runbooks/sre-alerts.md)
- Principal DevOps Interview Q&As: [docs/interview-qa.md](docs/interview-qa.md)

---

## 5-Phase Delivery Map

| Phase | Scope | Key Artifacts | Student Lab & Demo |
| --- | --- | --- | --- |
| **Phase 1** | Local Full-Stack + Redis Pub/Sub + BullMQ + Prisma + Ops Hygiene | `frontend/`, `backend/api/`, `backend/worker/`, `database/`, `docker-compose.dev.yml` | [Starter](labs/phase-1/student-starter.md) · [Break-Fix Demo](labs/phase-1/break-fix-demo.md) |
| **Phase 2** | Non-Root Multi-Stage Dockerfiles, NGINX Reverse Proxy (2 replicas, WS, 429, CSP), Profiled Compose | `*/Dockerfile`, `infra/nginx/`, `docker-compose.yml` (`core`, `full`, `observability`) | [Starter](labs/phase-2/student-starter.md) · [Break-Fix Demo](labs/phase-2/break-fix-demo.md) |
| **Phase 3** | Free `k3d` / EC2 `k3s`, Hardened Helm Chart, DB Migration Job, Zero-Trust NetworkPolicies, HPA + `k6`, ArgoCD | `infra/k8s/`, `infra/helm/campus-placement/`, `tests/load/`, `infra/gitops/argocd/` | [Starter](labs/phase-3/student-starter.md) · [Break-Fix Demo](labs/phase-3/break-fix-demo.md) |
| **Phase 4** | GitHub Actions DevSecOps (Gitleaks, SonarCloud, Checkov, Trivy, SBOM) + AWS Free-Tier Terraform (`$5` budget) + Validated-Only `cloud-prod/` | `.github/workflows/`, `infra/terraform/free-tier-ec2/`, `infra/terraform/cloud-prod/`, `scripts/destroy-aws.sh` | [Starter](labs/phase-4/student-starter.md) · [Break-Fix Demo](labs/phase-4/break-fix-demo.md) |
| **Phase 5** | Prometheus Alerts, Grafana Golden Signals Dashboard, Loki, Grafana Cloud Alloy Offload, 3 Break-Fix SRE Labs, 100-Point Grader | `infra/observability/`, `labs/phase-5/break-fix-sre-labs.md`, `scripts/verify-student.sh`, `docs/interview-qa.md` | [Starter](labs/phase-5/student-starter.md) · [3 SRE Labs](labs/phase-5/break-fix-sre-labs.md) |

---

## Quickstart Commands

```bash
# 1. Run the 100-point automated student grader (static audit)
bash scripts/verify-student.sh

# 2. Launch the hardened 2-replica production stack behind NGINX (:8080)
cp labs/phase-2/trainer-solution/env.compose.example .env
docker compose --profile full up -d --build
bash labs/phase-2/trainer-solution/verify-phase2.sh

# 3. Launch with local Prometheus (:9090), Grafana (:3000) & Loki
docker compose --profile full --profile observability up -d

# 4. Deploy to local free Kubernetes (k3d) via Helm
POSTGRES_PASSWORD='local-k3d-dev-password-change-me' bash infra/k8s/scripts/bootstrap-k3d.sh

# 5. Provision & 1-command destroy AWS Free-Tier EC2 (t3.micro + 2GB swap + $5 budget alarm)
cp infra/terraform/free-tier-ec2/terraform.tfvars.example infra/terraform/free-tier-ec2/terraform.tfvars
(cd infra/terraform/free-tier-ec2 && terraform init && terraform plan && terraform apply)
bash scripts/destroy-aws.sh
```
