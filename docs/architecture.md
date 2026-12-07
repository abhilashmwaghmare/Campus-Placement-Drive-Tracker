# Campus Placement & Drive Tracker — Architecture

## System Architecture (Target State Across Phases 1–5)

```mermaid
flowchart LR
    subgraph Client["Browser Clients"]
        UI["React 19 + TS SPA\n(Vite / Static Assets)"]
    end

    subgraph Edge["Reverse Proxy Layer (Phase 2+)"]
        NGINX["NGINX Reverse Proxy\n• WebSocket Upgrade\n• Rate Limiting\n• Security Headers\n• X-Request-ID Propagation"]
    end

    subgraph Compute["Stateless Backend Tier (Non-Root Containers)"]
        API1["API Replica 1\nNode.js 22 • Express • Socket.IO\n/healthz • /readyz • /metrics"]
        API2["API Replica 2\nNode.js 22 • Express • Socket.IO\n/healthz • /readyz • /metrics"]
        WORKER["BullMQ Worker\nNode.js 22 • Async Jobs\nSocket.IO Redis Emitter\n/healthz • /readyz • /metrics"]
    end

    subgraph Data["State & Messaging Tier"]
        REDIS[("Redis 7\n• Socket.IO Pub/Sub Adapter\n• BullMQ Job Queues")]
        PG[("PostgreSQL 16\nPrisma ORM\nDrives • Applications • Audits")]
    end

    subgraph Obs["Observability Profile / Grafana Cloud (Phase 5)"]
        PROM["Prometheus\nScrapes /metrics"]
        GRAF["Grafana Dashboards\n& Alerts"]
    end

    UI -->|"HTTPS + WSS\nX-Request-ID"| NGINX
    NGINX -->|"HTTP/1.1 + WS Upgrade"| API1
    NGINX -->|"HTTP/1.1 + WS Upgrade"| API2

    API1 <-->|"Pub/Sub Events\n& Enqueue Jobs"| REDIS
    API2 <-->|"Pub/Sub Events\n& Enqueue Jobs"| REDIS
    WORKER <-->|"Consume Jobs &\nEmit WS Events"| REDIS

    API1 -->|"Prisma SQL"| PG
    API2 -->|"Prisma SQL"| PG
    WORKER -->|"Prisma SQL\nAudit & Rollups"| PG

    PROM -.->|"Scrape /metrics"| API1
    PROM -.->|"Scrape /metrics"| API2
    PROM -.->|"Scrape /metrics"| WORKER
    PROM -.-> GRAF
```

## Phase 1 Local Execution Topology

In **Phase 1**, all core application components run locally to validate contracts, real-time WebSocket fan-out, BullMQ background processing, and observability primitives before containerization (Phase 2):

- **Frontend (`frontend/`)**: Vite dev server on `http://localhost:5173` proxying `/api` and `/socket.io` to the API server.
- **API (`backend/api/`)**: Node.js 22 Express + Socket.IO server on `http://localhost:4000` (and optional second local replica on `PORT=4001` to test cross-replica Redis Pub/Sub immediately!).
- **Worker (`backend/worker/`)**: Node.js 22 BullMQ worker processing asynchronous placement notifications and audit rollups, exposing `/healthz`, `/readyz`, and `/metrics` on `http://localhost:4002`.
- **Backing Services (`docker-compose.dev.yml`)**: Pinned non-root `postgres:16.6-alpine3.21` (`localhost:5432`) and `redis:7.4.2-alpine3.21` (`localhost:6379`).

## Production Hygiene Guarantees (Enforced from Phase 1)

| Guarantee | Implementation |
| --- | --- |
| Health & Readiness | `/healthz` (process liveness) & `/readyz` (PostgreSQL + Redis live probe) on **both** `backend/api` and `backend/worker` |
| Metrics | Prometheus exposition at `/metrics` via `prom-client` on **both** `backend/api` and `backend/worker` |
| Structured Logs | JSON logs via `pino` with `service`, `replicaId`, `requestId`, `level`, and ISO timestamps |
| Request Correlation | `X-Request-ID` accepted or generated (UUIDv4), echoed in HTTP responses, logged, attached to BullMQ jobs, and forwarded in WebSocket event metadata |
| Graceful Shutdown | `SIGTERM` and `SIGINT` drain HTTP/WebSocket connections, close BullMQ queues/workers, disconnect Redis & Prisma within a 10s shutdown guard |
| Secrets Hygiene | Zero hardcoded credentials; all settings loaded from validated environment variables (`.env.example` template only) |
