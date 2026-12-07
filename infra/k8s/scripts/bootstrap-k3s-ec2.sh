#!/usr/bin/env bash
set -euo pipefail

# AWS Free-Tier EC2 (t3.micro: 1 GB RAM + 2 GB swap) lightweight k3s bootstrap
# Zero paid EKS control plane (~$73/mo saved) & zero NAT Gateway (~$33/mo saved).

K3S_VERSION="${K3S_VERSION:-v1.31.4+k3s1}"

echo "[1/3] Ensuring 2 GB swap file exists for 1 GB RAM Free-Tier EC2..."
if ! swapon --show | grep -q "/swapfile"; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "[2/3] Installing lightweight pinned k3s (${K3S_VERSION}) with NetworkPolicy support..."
curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="${K3S_VERSION}" sh -s - \
  --write-kubeconfig-mode 644 \
  --kubelet-arg="eviction-hard=memory.available<100Mi" \
  --kubelet-arg="kube-reserved=cpu=100m,memory=128Mi"

echo "[3/3] Verifying k3s node readiness..."
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
kubectl wait --for=condition=Ready node --all --timeout=120s
kubectl get nodes -o wide

echo "Next: create campus-placement-secrets and run:"
echo "  helm upgrade --install campus-placement infra/helm/campus-placement \\"
echo "    -n campus-placement --create-namespace \\"
echo "    -f infra/helm/campus-placement/values-k3s-ec2.yaml \\"
echo "    --set existingSecret=campus-placement-secrets"
