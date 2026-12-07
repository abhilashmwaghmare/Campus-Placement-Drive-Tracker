# Phase 3 — 5-Minute "Break-First, Fix-Second" Classroom Demo

## Concept Being Taught
**Debugging Zero-Trust `NetworkPolicy` Misconfigurations via `/readyz` & Label Selectors**

In Kubernetes, a single typo in a `NetworkPolicy` label selector silently drops packets with zero obvious error in `kubectl get pods` except pods flipping to `0/1 Ready`. In 5 minutes, we break the PostgreSQL ingress `NetworkPolicy`, trace the exact failure without guessing, and restore traffic cleanly.

---

## Minute-by-Minute Script (5 Minutes)

### Minute 0–1: Baseline (Everything Green)
```bash
kubectl -n campus-placement get pods,networkpolicy
curl -s -w " -> HTTP %{http_code}\n" http://localhost:8080/readyz
```
Confirm all pods are `1/1 Ready` and `/readyz` returns `HTTP 200` with `{"postgres":"up","redis":"up"}`.

### Minute 1–2: BREAK IT (Introduce a Typo in `allow-postgres` NetworkPolicy)
Patch `campus-placement-allow-postgres` so it allows `"backend-typo"` instead of `"api"`:
```bash
kubectl -n campus-placement patch networkpolicy campus-placement-allow-postgres \
  --type='json' \
  -p='[{"op":"replace","path":"/spec/ingress/0/from/0/podSelector/matchExpressions/0/values","value":["backend-typo","worker","db-migrate"]}]'
```

### Minute 2–3: Observe & Diagnose Like a Principal SRE
Wait ~15 seconds for `readinessProbe` (`/readyz`) to fail:
```bash
kubectl -n campus-placement get pods -l app.kubernetes.io/component=api
```
Point out THREE critical SRE signals:
1. `READY` drops from `1/1` to **`0/1`**, yet `RESTARTS` stays **`0`** (because `/healthz` liveness is still `200 OK` — no CrashLoopBackOff!).
2. `worker` pod stays **`1/1 Ready`** (proving PostgreSQL itself is UP and healthy — only `api` lost connectivity!).
3. Inspect the NetworkPolicy selector vs. `api` pod labels:
   ```bash
   kubectl -n campus-placement describe networkpolicy campus-placement-allow-postgres
   kubectl -n campus-placement get pods --show-labels -l app.kubernetes.io/component=api
   ```
   The mismatch (`backend-typo` vs `app.kubernetes.io/component=api`) jumps straight off the screen!

### Minute 3–4: FIX IT (Restore Policy via Helm / GitOps)
```bash
helm upgrade campus-placement infra/helm/campus-placement \
  -n campus-placement --reuse-values
```
*(Or in ArgoCD with `selfHeal: true`, watch ArgoCD automatically revert the manual drift within seconds!)*

### Minute 4–5: Verify Instant Self-Healing
```bash
kubectl -n campus-placement rollout status deployment/campus-placement-api --timeout=60s
curl -s -w " -> HTTP %{http_code}\n" http://localhost:8080/readyz
```
Confirm both `api` pods return to `1/1 Ready` and `/readyz` returns `HTTP 200`!
