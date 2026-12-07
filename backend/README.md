# Backend Services (`backend/`)

The backend is split into **two independent Node.js 22 microservices** that communicate asynchronously through **Redis 7** and share the PostgreSQL 16 schema in `database/`:

1. **[backend/api/](api/README.md)** — **HTTP REST API & WebSocket Server** (`Express` + `Socket.IO` + `@socket.io/redis-adapter`, port `:4000`). Handles browser requests, validates rules with Zod, writes to PostgreSQL via Prisma, enqueues BullMQ jobs, and broadcasts live updates.
2. **[backend/worker/](worker/README.md)** — **Async BullMQ Worker** (`BullMQ` + `@socket.io/redis-emitter`, ops port `:4002`). Consumes background jobs from Redis (`placement-events`), persists `AuditEvent` records to PostgreSQL, and pushes real-time worker events back to browsers via Redis Pub/Sub.

Full Frontend ↔ Backend ↔ Database walkthrough: [docs/student-guide-integration.md](../docs/student-guide-integration.md).
