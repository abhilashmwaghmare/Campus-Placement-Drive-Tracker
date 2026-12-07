# Backend API — Node.js 22 + Express + Socket.IO (`backend/api/`)

This folder is the **Backend API** microservice that handles HTTP requests from the React frontend, validates business rules, reads/writes PostgreSQL via Prisma, broadcasts WebSocket updates via Redis Pub/Sub, and enqueues async BullMQ jobs.

## Key Files
- `src/index.ts` — Express server bootstrap + graceful `SIGTERM`/`SIGINT` shutdown.
- `src/routes.ts` — Business logic endpoints (`/api/v1/drives`, `/api/v1/applications`, `/api/v1/stats`, `/api/v1/audit-events`).
- `src/opsRoutes.ts` — SRE operational probes (`/healthz`, `/readyz`, `/metrics`).
- `src/socket.ts` — Socket.IO server backed by `@socket.io/redis-adapter` for multi-replica real-time fan-out.
- `src/clients.ts` — Prisma PostgreSQL client, `ioredis` clients, and BullMQ queue producer.
- `src/middleware.ts` — `X-Request-ID` propagation, Pino JSON request logs, Prometheus latency metrics, and error formatting.
- `tests/middleware.test.ts` — Node.js 22 native unit tests (`npm run test`).
- `Dockerfile` — Multi-stage non-root container (`USER node`, includes `migrator` and `runner` targets).

## How It Connects to Database & Worker
- Reads `DATABASE_URL` (PostgreSQL 16) and `REDIS_URL` (Redis 7) from environment variables.
- Run locally from repo root: `npm run dev:api` (listens on `:4000`).
- Full walkthrough: [docs/student-guide-integration.md](../../docs/student-guide-integration.md).
