# Phase 3 Lab — Student Starter Guide (Kubernetes `k3d`/`k3s`, Helm, NetworkPolicies, HPA + `k6`, ArgoCD)

## Learning Objectives
By the end of this lab, you will:
1. Spin up a zero-cost local Kubernetes cluster with **`k3d`** (pinned `rancher/k3s:v1.31.4-k3s1`).
2. Deploy the entire Campus Placement stack via our hardened **Helm chart** with a Prisma **DB Migration Job** (`wait-for-postgres` initContainer + non-root migrator).
3. Prove **Zero-Trust NetworkPolicies** actively block the `web` pod from reaching PostgreSQL (`5432`) and Redis (`6379`) while allowing `api` and `worker`.
4. Trigger live **HorizontalPodAutoscaler (HPA)** scale-out from 2 → 4+ API pods using containerized **`k6`** (`grafana/k6:0.56.0`).
5. Configure **ArgoCD GitOps** with SyncWaves (`0` Data → `1` Migration Job → `2` Workloads) and zero secrets stored in Git.

---

## Step-by-Step Tasks

### Task 1: Lint & Dry-Run the Helm Chart
```bash
helm lint infra/helm/campus-placement --set existingSecret=campus-placement-secrets
helm template campus-placement infra/helm/campus-placement --set existingSecret=campus-placement-secrets | head -n 60
```

### Task 2: Bootstrap `k3d`, Import Images & Deploy via Helm
```bash
POSTGRES_PASSWORD='local-k3d-dev-password-change-me' bash infra/k8s/scripts/bootstrap-k3d.sh
```
Check all resources in `campus-placement`:
```bash
kubectl -n campus-placement get pods,jobs,svc,ingress,hpa,pdb,networkpolicy
```
Confirm:
- `campus-placement-db-migrate-1` shows `COMPLETIONS 1/1`.
- Two `api` pods, one `worker` pod, one `web` pod, one `postgres` pod, and one `redis` pod are all `Running` & `1/1 Ready`.
- Open `http://localhost:8080` and verify the top-right badge shows Kubernetes pod names (e.g., `campus-placement-api-...`) via the Downward API!

### Task 3: Prove Zero-Trust NetworkPolicy Isolation
1. Attempt a TCP connection to PostgreSQL from the **`web`** pod (MUST FAIL / timeout):
   ```bash
   WEB_POD=$(kubectl -n campus-placement get pod -l app.kubernetes.io/component=web -o jsonpath='{.items[0].metadata.name}')
   kubectl -n campus-placement exec "$WEB_POD" -- sh -c 'nc -zv -w 3 campus-placement-postgres 5432 || echo "BLOCKED BY NETWORKPOLICY"'
   ```
2. Verify the **`api`** pod CAN reach PostgreSQL and Redis via `/readyz`:
   ```bash
   curl -s http://localhost:8080/readyz
   ```

### Task 4: Run `k6` Load Test & Watch HPA Autoscale Live
In Terminal 1, watch HPA and API pods:
```bash
kubectl -n campus-placement get hpa,pods -l app.kubernetes.io/component=api -w
```
In Terminal 2, run the pinned containerized `k6` load test (no local `k6` install needed):
```bash
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd)/tests/load:/scripts:ro" \
  -e TARGET_URL=http://host.docker.internal:8080 \
  grafana/k6:0.56.0 run /scripts/k6-placement-load.js
```
Observe CPU crossing `60%` target utilization and Kubernetes scaling `api` replicas from `2` up to `4–6` pods, then gracefully scaling back down after the 120s stabilization window!

### Task 5: Explore ArgoCD GitOps (Local `k3d`)
```bash
bash infra/gitops/argocd/install-argocd.sh
```
Update `repoURL` in `infra/gitops/argocd/application.yaml` to your Git repository, apply it (`kubectl apply -f infra/gitops/argocd/application.yaml`), and test self-healing by manually deleting a Deployment or editing a ConfigMap and watching ArgoCD reconcile it automatically!

### Automated Self-Check
```bash
bash labs/phase-3/trainer-solution/verify-phase3.sh
```
