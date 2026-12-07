#!/usr/bin/env bash
set -euo pipefail

CLUSTER_NAME="campus-placement"
NAMESPACE="campus-placement"
IMAGE_TAG="${IMAGE_TAG:-1.0.0}"

if [ -z "${POSTGRES_PASSWORD:-}" ]; then
  echo "ERROR: Export POSTGRES_PASSWORD before running (never hardcode secrets)."
  echo "Example: POSTGRES_PASSWORD='local-k3d-dev-pw' bash infra/k8s/scripts/bootstrap-k3d.sh"
  exit 1
fi

echo "[1/5] Creating k3d cluster (${CLUSTER_NAME})..."
if ! k3d cluster list | grep -q "^${CLUSTER_NAME}\b"; then
  k3d cluster create --config infra/k8s/k3d-cluster.yaml
else
  echo "Cluster ${CLUSTER_NAME} already exists; reusing."
fi

echo "[2/5] Building hardened non-root Phase 2 images (tag: ${IMAGE_TAG})..."
docker build --target runner   -t "campus-placement-api:${IMAGE_TAG}"      -f backend/api/Dockerfile .
docker build --target migrator -t "campus-placement-migrator:${IMAGE_TAG}" -f backend/api/Dockerfile .
docker build --target runner   -t "campus-placement-worker:${IMAGE_TAG}"   -f backend/worker/Dockerfile .
docker build --target runner   -t "campus-placement-web:${IMAGE_TAG}"      -f frontend/Dockerfile .

echo "[3/5] Importing local images into k3d..."
k3d image import -c "${CLUSTER_NAME}" \
  "campus-placement-api:${IMAGE_TAG}" \
  "campus-placement-migrator:${IMAGE_TAG}" \
  "campus-placement-worker:${IMAGE_TAG}" \
  "campus-placement-web:${IMAGE_TAG}"

echo "[4/5] Creating namespace & out-of-band Kubernetes Secret..."
kubectl create namespace "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "${NAMESPACE}" create secret generic campus-placement-secrets \
  --from-literal=POSTGRES_USER="${POSTGRES_USER:-placement_user}" \
  --from-literal=POSTGRES_PASSWORD="${POSTGRES_PASSWORD}" \
  --from-literal=POSTGRES_DB="${POSTGRES_DB:-campus_placement}" \
  --from-literal=DATABASE_URL="postgresql://${POSTGRES_USER:-placement_user}:${POSTGRES_PASSWORD}@campus-placement-postgres:5432/${POSTGRES_DB:-campus_placement}?schema=public" \
  --dry-run=client -o yaml | kubectl apply -f -

echo "[5/5] Deploying Helm chart into namespace ${NAMESPACE}..."
helm upgrade --install campus-placement infra/helm/campus-placement \
  --namespace "${NAMESPACE}" \
  --set global.imagePullPolicy=IfNotPresent \
  --set api.image.tag="${IMAGE_TAG}" \
  --set worker.image.tag="${IMAGE_TAG}" \
  --set web.image.tag="${IMAGE_TAG}" \
  --set migrationJob.image.tag="${IMAGE_TAG}" \
  --set existingSecret=campus-placement-secrets \
  --wait --timeout 5m

echo "Deployment complete! Access app at http://localhost:8080"
kubectl -n "${NAMESPACE}" get pods,svc,ingress,hpa,networkpolicy
