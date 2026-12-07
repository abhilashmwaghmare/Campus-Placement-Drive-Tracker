# ADR-0001: Multi-Replica Real-Time Fan-Out, Free-Tier Kubernetes & DevSecOps Offloading

- **Status**: Accepted
- **Date**: 2026-12-07
- **Deciders**: Platform & SRE Engineering

## Context
The Campus Placement & Drive Tracker requires real-time WebSocket updates across multiple backend replicas behind NGINX, asynchronous background processing via BullMQ, full DevSecOps CI/CD security scanning, and zero-surprise-bill execution on AWS Free Tier (`t3.micro`, 1 GB RAM).

## Decisions
1. **NGINX Split Upstream + Redis 7 Pub/Sub**:
   - Route `/api/` round-robin across `api-1` and `api-2`.
   - Route `/socket.io/` with `ip_hash` + HTTP/1.1 WebSocket upgrade headers (`Upgrade` / `Connection`) while using `@socket.io/redis-adapter` and `@socket.io/redis-emitter` for cross-replica and worker-to-browser broadcast.
   - Configure Redis with `--maxmemory-policy noeviction` so BullMQ queue keys are never evicted.
2. **Free-Tier Kubernetes (`k3d` / EC2 `k3s`) + Validated-Only Enterprise EKS**:
   - Run live Kubernetes workloads on free local `k3d` or single-node EC2 `k3s` (with 2 GB swap, strict Security Group, and Kubernetes `NetworkPolicies`) to avoid paid EKS (~$73/mo) and NAT Gateways (~$33/mo).
   - Maintain an enterprise Multi-AZ EKS + RDS module in `infra/terraform/cloud-prod/` strictly validated via `terraform validate` + Checkov and protected by `confirm_paid_enterprise_apply = false` preconditions.
3. **Stateless DevSecOps & Telemetry Offloading**:
   - Offload CI/CD, SAST, vulnerability scanning, and SBOM generation to GitHub Actions (Gitleaks, SonarCloud, Checkov, Trivy, Syft/Anchore) rather than running JVM tools on 1 GB EC2.
   - Keep local Prometheus/Grafana/Loki behind `--profile observability` and provide a <96 MB Grafana Alloy offload config for Grafana Cloud Free Tier.

## Consequences
- **Positive**: Zero-cost local dev and AWS Free-Tier-safe cloud deployment with enterprise security posture (`runAsNonRoot`, `readOnlyRootFilesystem`, IMDSv2, OIDC, Zero-Trust `NetworkPolicies`).
- **Trade-off**: In a multi-team enterprise (>100 engineers), `infra/gitops/` and `infra/terraform/` would be split into separate repositories with independent RBAC and S3 remote Terraform state.
