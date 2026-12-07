#!/usr/bin/env bash
set -euo pipefail

# Bootstrap AWS Free-Tier t3.micro (1 GB RAM + 2 GB swap) for Docker Compose or k3s
# Offloads CI/CD to GitHub Actions, SAST to SonarCloud, and Monitoring to Grafana Cloud (ZERO JVM tools on EC2).

# 1. Provision 2 GB swapfile immediately to prevent OOM on 1 GB RAM
if ! swapon --show | grep -q "/swapfile"; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  cat <<'EOF' >/etc/sysctl.d/99-campus-swap.conf
vm.swappiness=20
vm.vfs_cache_pressure=50
EOF
  sysctl --system
fi

# 2. Install Docker Engine + Compose plugin + security updates
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw unattended-upgrades
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
usermod -aG docker ubuntu
systemctl enable --now docker

# 3. Host firewall defense-in-depth
ufw default deny incoming
ufw default allow outgoing
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 22/tcp
ufw --force enable

# 4. Prepare non-root app workspace
mkdir -p /opt/${project_name}
chown -R ubuntu:ubuntu /opt/${project_name}

echo "Free-Tier EC2 bootstrap complete (2GB swap + Docker ready)." > /opt/${project_name}/BOOTSTRAP_READY.txt
