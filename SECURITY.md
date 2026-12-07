# Security Policy

## Supported Versions
Only the latest commit on `main` and tagged `1.x` container images built via `.github/workflows/ci-devsecops.yml` receive security patches.

## Reporting a Vulnerability
Please **do not** open public GitHub issues for security vulnerabilities.
Report privately via GitHub Security Advisories (`Security -> Advisories -> Report a vulnerability`) or email `security@example.com` with:
- Affected component (`api`, `worker`, `web`, `nginx`, `helm`, `terraform`)
- Reproduction steps or proof-of-concept
- Expected vs. actual security boundary impact

Target response SLAs:
- **Acknowledgement**: within 24 hours
- **Triage & severity classification**: within 72 hours
- **Critical patch release**: within 7 days

## Enforced Baseline Controls
- All container base images are pinned to immutable version tags and run as non-root UIDs with `readOnlyRootFilesystem: true` and dropped Linux capabilities (`ALL`).
- Secrets are never committed to Git; enforced continuously by **Gitleaks** in CI.
- Container images are gated by **Trivy (`CRITICAL`, `exit-code: 1`)** and ship with **CycloneDX SBOM** artifacts.
- Infrastructure-as-Code (Terraform, Dockerfiles, Compose, Kubernetes) is gated by **Checkov**.
- Cloud provisioning uses short-lived **AWS OIDC** federation, IMDSv2 (`http_tokens = "required"`), encrypted EBS volumes, and Zero-Trust Kubernetes `NetworkPolicies`.
