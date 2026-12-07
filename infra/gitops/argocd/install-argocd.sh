#!/usr/bin/env bash
set -euo pipefail

# Pinned ArgoCD installation for local k3d (do NOT install ArgoCD on a 1 GB Free-Tier t3.micro alongside the app).
ARGOCD_VERSION="${ARGOCD_VERSION:-v2.13.3}"
NAMESPACE="argocd"

echo "[1/3] Installing pinned ArgoCD (${ARGOCD_VERSION}) into namespace ${NAMESPACE}..."
kubectl create namespace "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -n "${NAMESPACE}" -f "https://raw.githubusercontent.com/argoproj/argo-cd/${ARGOCD_VERSION}/manifests/install.yaml"

echo "[2/3] Waiting for ArgoCD server & repo-server..."
kubectl -n "${NAMESPACE}" rollout status deployment/argocd-server --timeout=180s
kubectl -n "${NAMESPACE}" rollout status deployment/argocd-repo-server --timeout=180s

echo "[3/3] Applying Campus Placement AppProject..."
kubectl apply -f infra/gitops/argocd/appproject.yaml

echo ""
echo "ArgoCD installed successfully!"
echo "Initial admin password:"
echo "  kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo"
echo "Port-forward UI:"
echo "  kubectl -n argocd port-forward svc/argocd-server 8443:443"
echo "After updating repoURL in infra/gitops/argocd/application.yaml, apply it with:"
echo "  kubectl apply -f infra/gitops/argocd/application.yaml"
