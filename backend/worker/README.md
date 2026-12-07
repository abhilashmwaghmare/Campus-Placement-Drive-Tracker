# Backend Worker — Node.js 22 + BullMQ (`backend/worker/`)

This folder is the **Asynchronous Background Worker** that decouples heavy or non-blocking tasks (audit logging, notifications, rollups) from the API request/response cycle.

## Key Files
- `src/index.ts` — BullMQ worker consuming the `placement-events` Redis queue, writing `AuditEvent` records to PostgreSQL, emitting real-time `worker:event` updates via `@socket.io/redis-emitter`, and handling `SIGTERM` graceful shutdown.
- `src/opsServer.ts` — Lightweight HTTP server on `:4002` exposing `/healthz`, `/readyz`, and `/metrics`.
- `src/metrics.ts` — Prometheus worker counters, active jobs gauge, and processing latency histogram.
- `Dockerfile` — Multi-stage non-root container (`USER node`).

## How It Connects to API, Redis & Database
- API enqueues jobs into Redis (`placement-events`) → Worker processes jobs → Worker writes to PostgreSQL (`DATABASE_URL`) → Worker emits `worker:event` back into Redis Pub/Sub → All API replicas forward it to connected React browsers!
- Run locally from repo root: `npm run dev:worker`.
- Full walkthrough: [docs/student-guide-integration.md](../../docs/student-guide-integration.md).
