# Step-by-Step Deployment Guide (All 7 Platforms)

This handbook gives you exact, copy-pasteable deployment steps for the **Campus Placement & Drive Tracker** from **zero to custom domain with HTTPS**:
0. **Start Here: Prerequisites & First Run From Scratch**
1. **Docker & Docker Compose**
2. **AWS EC2 (Manual Free-Tier `t3.micro` Setup)**
3. **Terraform (Automated Free-Tier EC2 + `$5` Budget Alarm + 1-Command Destroy)**
4. **Kubernetes (`k3d` Local Free / EC2 `k3s` + Helm + ArgoCD)**
5. **GitHub Actions CI/CD**
6. **GitLab CI/CD**
7. **Jenkins CI/CD**
8. **How to View & Verify the Output (UI, API, WebSockets, DB & Logs)**
9. **How to Connect a Custom Domain + Free HTTPS/SSL (`https://` + `wss://`)**

---

## Step 0: Start Here — Prerequisites & First Run From Scratch

### 0.1 Install Required Tools
- **Windows (PowerShell as Administrator)**:
  ```powershell
  winget install -e --id Git.Git
  winget install -e --id OpenJS.NodeJS.LTS
  winget install -e --id Docker.DockerDesktop
  wsl --install --no-distribution
  # Reboot once if WSL 2 / Virtual Machine Platform was just enabled, then launch Docker Desktop
  ```
- **Ubuntu / Debian Linux**:
  ```bash
  sudo apt-get update && sudo apt-get install -y git curl ca-certificates
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
  curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker "$USER" && newgrp docker
  ```
- **Optional Cloud & Kubernetes CLIs (for Methods 3 & 4)**:
  - AWS CLI (`aws --version`) → configure once with `aws configure` (Access Key, Secret Key, region `ap-south-1`, output `json`)
  - Terraform (`terraform --version`), `kubectl`, `helm`, and `k3d`

### 0.2 Enter the Project & Run Tests First
```bash
cd project-1                      # Windows: cd C:\Users\Greamio\OneDrive\Desktop\project-1
cp .env.example .env              # Windows: Copy-Item .env.example .env
npm install
npm run db:generate
npm run test                      # Expect: 3/3 unit tests pass
npm run typecheck                 # Expect: 0 TypeScript errors across frontend, api, worker
npm run build                     # Expect: clean dist/ bundles
```

### 0.3 Quickest Local Run (1 Command via Docker)
```bash
cp labs/phase-2/trainer-solution/env.compose.example .env
docker compose --profile full up -d --build
```
Then open **`http://localhost:8080`** in your browser (skip to **Section 8** to verify every output!).

---

## How Database ↔ Backend ↔ Frontend Integrate Across Deployments

> For a line-by-line code walkthrough + sequence diagram + 10-minute student exercise, read **[docs/student-guide-integration.md](student-guide-integration.md)**.

| Integration Link | How It Connects | Local Dev (`npm run dev:*`) | Docker Compose (`docker-compose.yml`) | Kubernetes (`Helm`) |
| --- | --- | --- | --- | --- |
| **Database → Backend (`api` & `worker`)** | Prisma reads `DATABASE_URL` env var (`database/schema.prisma` → `backend/api/src/clients.ts` & `backend/worker/src/index.ts`). Migrations run first via `npm run db:migrate`, `campus-db-migrate`, or `migration-job.yaml`. | `postgresql://...@localhost:5432/campus_placement` | `postgresql://...@postgres:5432/campus_placement` (internal `backend_net`) | `postgresql://...@campus-placement-postgres:5432/campus_placement` (via K8s Secret) |
| **Redis → Backend (`api` & `worker`)** | `REDIS_URL` wires Socket.IO Pub/Sub (`@socket.io/redis-adapter`) + BullMQ queue (`placement-events`) + `@socket.io/redis-emitter`. | `redis://localhost:6379` | `redis://redis:6379` (internal `backend_net`) | `redis://campus-placement-redis:6379` (via ConfigMap) |
| **Backend → Frontend (`frontend/`)** | React (`frontend/src/api.ts` & `frontend/src/socket.ts`) calls relative `/api/v1/*` and `/socket.io` (never hardcoded IPs). A proxy forwards those paths to the API replicas, and `CORS_ORIGIN` allows the browser origin. | Vite proxy (`frontend/vite.config.ts`) → `localhost:4000`, `CORS_ORIGIN=http://localhost:5173` | NGINX (`infra/nginx/conf.d/default.conf`) → `api-1:4000` & `api-2:4000`, `CORS_ORIGIN=http://localhost:8080` (or `http://<EC2_IP>`) | K8s Ingress (`infra/helm/campus-placement/templates/ingress.yaml`) → `campus-placement-api:4000` |

---

## Method 1: Deploy with Docker & Docker Compose (Local or Any Linux Server)

### Prerequisites
- Docker Engine + Docker Compose v2 (`docker compose version`)

### Steps
1. Create `.env` from the compose template and set strong local passwords:
   ```bash
   cp labs/phase-2/trainer-solution/env.compose.example .env
   ```
2. Build and launch the full 2-replica production stack behind NGINX:
   ```bash
   docker compose --profile full up -d --build
   docker compose --profile full ps
   ```
3. Verify health, 2-replica load balancing, and WebSockets:
   ```bash
   curl -s http://localhost:8080/readyz
   bash labs/phase-2/trainer-solution/verify-phase2.sh
   ```
4. *(Optional — Local Workstation Only)* Add Prometheus (`:9090`), Grafana (`:3000`), and Loki:
   ```bash
   docker compose --profile full --profile observability up -d
   ```
5. Stop & remove containers:
   ```bash
   docker compose --profile full --profile observability down
   ```

---

## Method 2: Deploy Manually on AWS Free-Tier EC2 (`t3.micro`)

> **Free-Tier Rule:** Always use `t3.micro` (or `t2.micro`), add **2 GB swap**, stay in a public subnet with a strict Security Group (NO NAT Gateway), and NEVER install Jenkins/SonarQube on this 1 GB RAM instance.

### Steps
1. **Launch EC2 in AWS Console**:
   - AMI: **Ubuntu Server 24.04 LTS (HVM, 64-bit x86)**
   - Instance type: **`t3.micro`** (Free-Tier eligible)
   - Storage: **20 GB `gp3` (Encrypted)**
   - Security Group Inbound Rules:
     - `TCP 80` from `0.0.0.0/0` (NGINX HTTP)
     - `TCP 443` from `0.0.0.0/0` (HTTPS if TLS/Caddy/Certbot added)
     - `TCP 22` from **My IP (`/32`) ONLY** (never `0.0.0.0/0`) — or skip SSH and attach `AmazonSSMManagedInstanceCore` IAM role!
2. **SSH into EC2 and configure 2 GB swap + Docker**:
   ```bash
   ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>

   # Create 2 GB swap (prevents OOM on 1 GB RAM)
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

   # Install Docker Engine + Compose plugin
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker ubuntu && newgrp docker
   ```
3. **Clone, configure `.env`, and run on Port 80**:
   ```bash
   git clone https://github.com/<YOUR_USER>/campus-placement-tracker.git /opt/campus-placement
   cd /opt/campus-placement
   cp labs/phase-2/trainer-solution/env.compose.example .env
   ```
   Edit `.env`:
   - Set a strong `POSTGRES_PASSWORD` (and update `DATABASE_URL` to match)
   - Set `PROXY_PORT=80`
   - Set `CORS_ORIGIN=http://<EC2_PUBLIC_IP>`
4. **Launch `--profile full`** (keep local Prometheus/Grafana OFF on 1 GB RAM; optionally use Grafana Cloud Alloy `<96 MB`):
   ```bash
   docker compose --profile full up -d --build
   curl -s http://127.0.0.1/readyz
   ```
5. Open **`http://<EC2_PUBLIC_IP>`** in your browser!

---

## Method 3: Deploy via Terraform (Recommended Automated AWS Free-Tier)

Our Terraform module in `infra/terraform/free-tier-ec2/` automates VPC (zero NAT Gateway), strict Security Group, keyless SSM IAM role, IMDSv2, encrypted 20 GB EBS, `t3.micro` + 2 GB swap + Docker via `user_data.sh.tpl`, **and a `$5/month` AWS Budget alarm**.

### Prerequisites
- AWS CLI configured (`aws sts get-caller-identity`)
- Terraform `>= 1.9.0` (`terraform -version`)

### Steps
1. Create your `terraform.tfvars`:
   ```bash
   cd infra/terraform/free-tier-ec2
   cp terraform.tfvars.example terraform.tfvars
   ```
   Edit `terraform.tfvars` with your `budget_alert_email` (and optionally `ssh_allowed_cidr = "<YOUR_IP>/32"` + `ssh_key_name`, or leave empty for keyless AWS SSM Session Manager).
2. Validate, plan, and apply:
   ```bash
   terraform init
   terraform fmt -check
   terraform validate
   terraform plan -out=tfplan
   terraform apply tfplan
   ```
3. Note Terraform outputs (`public_ip`, `ssm_connect_command`, `monthly_budget_limit_usd = "5"`).
4. Connect keylessly via AWS SSM Session Manager (or SSH) and deploy the app:
   ```bash
   aws ssm start-session --target <INSTANCE_ID> --region ap-south-1
   sudo su - ubuntu
   git clone https://github.com/<YOUR_USER>/campus-placement-tracker.git /opt/campus-placement
   cd /opt/campus-placement
   cp labs/phase-2/trainer-solution/env.compose.example .env
   # Set PROXY_PORT=80, CORS_ORIGIN=http://<PUBLIC_IP>, and strong POSTGRES_PASSWORD
   docker compose --profile full up -d --build
   ```
5. **1-Command Zero-Bill Teardown** (run from repo root when done):
   ```bash
   bash scripts/destroy-aws.sh
   ```

> **Enterprise Reference Only:** `infra/terraform/cloud-prod/` (EKS + NAT Gateway + Multi-AZ RDS) is **validated-only** (`terraform init -backend=false && terraform validate`) and guarded by `confirm_paid_enterprise_apply = false` so you never get billed ~$140/month by accident.

---

## Method 4: Deploy on Kubernetes (`k3d` Local Free OR EC2 `k3s` + Helm + ArgoCD)

### Option 4A: Local Free Kubernetes (`k3d`)
Prerequisites: Docker, `k3d`, `kubectl`, `helm`.
```bash
POSTGRES_PASSWORD='local-k3d-dev-password-change-me' bash infra/k8s/scripts/bootstrap-k3d.sh
bash labs/phase-3/trainer-solution/verify-phase3.sh
```
Access at **`http://localhost:8080`**.

Optional — trigger HPA autoscaling (`2 -> 6` API pods) with pinned containerized `k6`:
```bash
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd)/tests/load:/scripts:ro" \
  -e TARGET_URL=http://host.docker.internal:8080 \
  grafana/k6:0.56.0 run /scripts/k6-placement-load.js
```

Optional — install pinned ArgoCD GitOps (`v2.13.3`) on local `k3d`:
```bash
bash infra/gitops/argocd/install-argocd.sh
# Update repoURL in infra/gitops/argocd/application.yaml, then:
kubectl apply -f infra/gitops/argocd/application.yaml
```

### Option 4B: Lightweight `k3s` on AWS Free-Tier EC2 (`t3.micro`)
On your Ubuntu EC2 instance (with 2 GB swap):
```bash
bash infra/k8s/scripts/bootstrap-k3s-ec2.sh
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml

kubectl create namespace campus-placement
kubectl -n campus-placement create secret generic campus-placement-secrets \
  --from-literal=POSTGRES_USER=placement_user \
  --from-literal=POSTGRES_PASSWORD='<STRONG_PASSWORD>' \
  --from-literal=POSTGRES_DB=campus_placement \
  --from-literal=DATABASE_URL='postgresql://placement_user:<STRONG_PASSWORD>@campus-placement-postgres:5432/campus_placement?schema=public'

helm upgrade --install campus-placement infra/helm/campus-placement \
  -n campus-placement \
  -f infra/helm/campus-placement/values-k3s-ec2.yaml \
  --set existingSecret=campus-placement-secrets \
  --set api.image.repository=ghcr.io/<YOUR_USER>/campus-placement-api \
  --set worker.image.repository=ghcr.io/<YOUR_USER>/campus-placement-worker \
  --set web.image.repository=ghcr.io/<YOUR_USER>/campus-placement-web \
  --set migrationJob.image.repository=ghcr.io/<YOUR_USER>/campus-placement-migrator \
  --set api.image.tag=<COMMIT_SHA> \
  --set worker.image.tag=<COMMIT_SHA> \
  --set web.image.tag=<COMMIT_SHA> \
  --set migrationJob.image.tag=<COMMIT_SHA> \
  --wait --timeout 5m
```

---

## Method 5: Automated CI/CD with GitHub Actions (Already Configured!)

Files: `.github/workflows/ci-devsecops.yml` and `.github/workflows/terraform-free-tier.yml`.

### Steps
1. Push this repository to GitHub (`main` branch):
   ```bash
   git init && git add . && git commit -m "Initial 5-phase campus placement platform"
   git branch -M main
   git remote add origin https://github.com/<YOUR_USER>/campus-placement-tracker.git
   git push -u origin main
   ```
2. Configure optional Secrets & Variables under **Settings → Secrets and variables → Actions**:
   - **Secrets**:
     - `SONAR_TOKEN` (from SonarCloud — optional; workflow runs cleanly without it too)
     - `AWS_OIDC_ROLE_ARN` (IAM Role trusting GitHub OIDC for `terraform-free-tier.yml`)
   - **Variables**:
     - `AWS_REGION` (e.g., `ap-south-1`)
     - `SSH_ALLOWED_CIDR` (empty for SSM-only or `YOUR_IP/32`)
     - `BUDGET_ALERT_EMAIL` (`you@example.com`)
3. On every push/PR to `main`, GitHub Actions automatically runs:
   - **Gitleaks** secret scan → **Node 22 test/typecheck/build + SonarCloud** → **Terraform validate + Helm lint + Checkov** → **Docker build + Trivy CRITICAL gate (`exit-code: 1`) + CycloneDX SBOM + GHCR push**.
4. To provision or destroy AWS Free-Tier EC2 from GitHub UI:
   - Go to **Actions → AWS Free-Tier Terraform Plan / Apply / Destroy → Run workflow** and choose `plan`, `apply`, or `destroy`.

---

## Method 6: Automated CI/CD with GitLab CI/CD

File: `.gitlab-ci.yml` (ready to run on GitLab SaaS free runners).

### Steps
1. Push the repository to a GitLab project:
   ```bash
   git remote add gitlab https://gitlab.com/<YOUR_USER>/campus-placement-tracker.git
   git push -u gitlab main
   ```
2. Add protected CI/CD variables under **Settings → CI/CD → Variables**:
   - `EC2_HOST` — Public IP of your Free-Tier EC2 instance
   - `EC2_SSH_PRIVATE_KEY` — Private SSH key (Masked/Protected; restrict EC2 SG port 22 or deploy via AWS SSM)
3. Push to `main`: GitLab executes `gitleaks_scan` → `node_test_build` → `terraform_checkov_scan` → `container_build_and_trivy` (5-service parallel matrix pushed to GitLab Container Registry) → manual **`deploy_ec2_free_tier`** button!

---

## Method 7: Automated CI/CD with Jenkins (`Jenkinsfile`)

> **CRITICAL FREE-TIER WARNING:** **NEVER install Jenkins on a 1 GB Free-Tier `t3.micro` alongside the app** — Jenkins (JVM) requires 2+ GB RAM and will OOM-crash the host. Run Jenkins ONLY on a **local workstation or separate >=2 GB controller VM** with Docker installed, and let it deploy remotely to your EC2 or `k3s` target!

### Steps
1. **Run Jenkins on a separate >=2 GB machine or locally with Docker**:
   ```bash
   docker run -d --name jenkins-controller \
     -p 8081:8080 -p 50000:50000 \
     -v jenkins_home:/var/jenkins_home \
     -v /var/run/docker.sock:/var/run/docker.sock \
     jenkins/jenkins:2.492.1-lts-jdk21
   ```
   Retrieve initial admin password: `docker exec jenkins-controller cat /var/jenkins_home/secrets/initialAdminPassword`.
2. **Install required Jenkins plugins** (`Manage Jenkins → Plugins`):
   - `Pipeline`, `Git`, `SSH Agent` (`ssh-agent`), `Credentials Binding`
3. **Add Jenkins Credentials** (`Manage Jenkins → Credentials → System → Global`):
   - Secret text ID: **`campus-ec2-host`** → your EC2 public IP
   - SSH Username with private key ID: **`campus-ec2-ssh-key`** → username `ubuntu` + private key
4. **Create a Multibranch Pipeline (or Pipeline) Job**:
   - Definition: **Pipeline script from SCM → Git**
   - Repository URL: your GitHub/GitLab repo URL
   - Script Path: **`Jenkinsfile`**
5. **Click "Build Now"**:
   - Runs **Gitleaks** → **Node 22 test/typecheck/build** → **Checkov** → **Docker build + Trivy CRITICAL gate** → pauses for **Manual Approval** → deploys cleanly over SSH to `/opt/campus-placement` and checks `http://127.0.0.1/readyz`!

---

## Section 8: How to View & Verify the Output (UI, API, WebSockets, DB & Logs)

Once your stack is running locally (`http://localhost:8080`) or on EC2 (`http://<EC2_IP>` or `https://app.yourdomain.com`):

### 8.1 Browser Output (Real-Time Multi-Tab Test)
1. Open **`http://localhost:8080`** (or your EC2 IP / domain) in **two browser tabs** side by side.
2. Verify the top-right status pills:
   - **`Live WebSocket`** (green dot)
   - **`WS Replica: api-1`** (or `api-2`) and **`API Replica: api-1` / `api-2`**
3. Verify the **3 seeded placement drives** (`CloudScale Systems`, `FinEdge Payments`, `NovaAI Labs`) and KPI cards appear.
4. In **Tab 1**, click **`+ New Drive`** (or register a student / change a stage from `SHORTLISTED` → `OFFERED`).
5. Watch **Tab 2** update instantaneously (Socket.IO + Redis 7 Pub/Sub) AND watch the **Live Worker Event Feed** on the right log the BullMQ job with its `req:<8-chars>` correlation ID!

![Expected Live Dashboard Output](assets/live-dashboard-preview.png)

### 8.2 CLI Output Checks (Linux/macOS/Git Bash or PowerShell)
```bash
# 1. Check all containers are healthy (db-migrate should be Exited (0))
docker compose --profile full ps

# 2. Check live Postgres + Redis readiness
curl -s http://localhost:8080/readyz
# Expected: {"status":"ready","service":"api","replicaId":"api-1","checks":{"postgres":"up","redis":"up"}}

# 3. Verify NGINX round-robin across api-1 and api-2
for i in 1 2 3 4; do curl -s http://localhost:8080/api/v1/stats | grep -o '"replicaId":"[^"]*"'; done

# 4. Inspect PostgreSQL rows directly inside the database container
docker exec -it campus-postgres psql -U placement_user -d campus_placement -c "SELECT company_name, status, package_lpa FROM placement_drives;"
docker exec -it campus-postgres psql -U placement_user -d campus_placement -c "SELECT event_type, request_id, source_service FROM audit_events ORDER BY created_at DESC LIMIT 5;"

# 5. View structured JSON logs (NGINX, API, BullMQ Worker)
docker logs --tail 20 campus-nginx
docker logs --tail 20 campus-api-1
docker logs --tail 20 campus-worker

# 6. Run the automated 100-point student grader
bash scripts/verify-student.sh
```

### 8.3 Monitoring Output (Optional Local Observability Profile)
```bash
docker compose --profile full --profile observability up -d
```
- **Prometheus Targets & Alerts**: `http://localhost:9090/targets` & `http://localhost:9090/alerts`
- **Grafana SRE Golden Signals Dashboard**: `http://localhost:3000` (login with `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` from `.env` → Folder **Campus Placement SRE**)

---

## Section 9: How to Integrate a Custom Domain + Free HTTPS/SSL (`https://` + `wss://`)

To serve your AWS EC2 deployment on **`https://placement.yourdomain.com`** with free automatic Let's Encrypt TLS certificates and secure WebSockets (`wss://`):

### Step 9.1 Give Your EC2 a Static IP (AWS Elastic IP)
In AWS Console → **EC2 → Elastic IPs → Allocate Elastic IP → Associate** it with your `campus-placement-free-tier-ec2` instance. *(An Elastic IP is **$0/month** while attached to a running instance — remember to release it when you destroy EC2!)*

### Step 9.2 Point Your Domain DNS to the EC2 IP
In your DNS provider (**Route 53**, **Cloudflare**, **Namecheap**, or **GoDaddy**), add an **`A` record**:

| Type | Name / Host | Value | TTL |
| --- | --- | --- | --- |
| `A` | `placement` (or `@` for root domain) | `<YOUR_EC2_ELASTIC_IP>` | `300` |

Verify DNS propagation before requesting SSL:
```bash
nslookup placement.yourdomain.com
```
Confirm it returns `<YOUR_EC2_ELASTIC_IP>`.

### Step 9.3 Update `.env` on EC2 for Your Domain & HTTPS
On your EC2 instance (`/opt/campus-placement/.env`), keep Docker NGINX bound to localhost `127.0.0.1:8080` (so the TLS proxy owns public ports `80` and `443`) and allow your HTTPS origin in CORS:
```bash
# Inside /opt/campus-placement/.env
PROXY_PORT=127.0.0.1:8080
CORS_ORIGIN=https://placement.yourdomain.com
```
Restart the stack so `api-1`, `api-2`, and `nginx` pick up the new settings:
```bash
cd /opt/campus-placement
docker compose --profile full up -d
```

### Step 9.4 Enable Automatic Free Let's Encrypt HTTPS + `wss://` (Recommended: Caddy)
**Caddy** automatically obtains and renews Let's Encrypt TLS certificates on ports `80`/`443` and proxies HTTP + WebSockets (`wss://`) seamlessly to `127.0.0.1:8080` in 4 lines of config!

Run on your Ubuntu 24.04 EC2 instance:
```bash
# 1. Install official Caddy package
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy

# 2. Configure automatic HTTPS + WebSocket reverse proxy to Docker NGINX (:8080)
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
placement.yourdomain.com {
    encode gzip zstd
    reverse_proxy 127.0.0.1:8080 {
        header_up X-Forwarded-Proto {scheme}
        header_up X-Real-IP {remote_host}
    }
}
EOF

# 3. Reload Caddy & verify HTTPS certificate issuance
sudo systemctl enable --now caddy
sudo systemctl reload caddy
sudo journalctl -u caddy --no-pager -n 20
```

### Step 9.5 Verify Custom Domain, HTTPS & Secure WebSockets (`wss://`)
```bash
curl -sI https://placement.yourdomain.com/ | grep -iE "HTTP/|strict-transport|x-frame-options|x-request-id"
curl -s https://placement.yourdomain.com/readyz
```
Open **`https://placement.yourdomain.com`** in your browser — confirm the green padlock (Let's Encrypt TLS) AND the green **`Live WebSocket`** pill (automatically upgraded to `wss://`)!

### Step 9.6 Custom Domain on Kubernetes (`k3s` + Helm)
When deploying via Helm on EC2 `k3s` (Method 4B), pass your domain directly to the Ingress and update `CORS_ORIGIN`:
```bash
helm upgrade --install campus-placement infra/helm/campus-placement \
  -n campus-placement \
  -f infra/helm/campus-placement/values-k3s-ec2.yaml \
  --set existingSecret=campus-placement-secrets \
  --set ingress.host=placement.yourdomain.com \
  --set config.corsOrigin=https://placement.yourdomain.com
```
*(For automatic TLS inside `k3s`, install `cert-manager` with a `ClusterIssuer` for Let's Encrypt and add `ingress.annotations."cert-manager.io/cluster-issuer"=letsencrypt-prod`.)*
