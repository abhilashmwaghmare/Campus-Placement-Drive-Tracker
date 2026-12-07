# Student Guide: Frontend, Backend & Database Integration

Welcome! This guide maps every layer in `project-1/` (`frontend/`, `backend/`, `database/`, and `infra/`) and walks through **how a single button click travels across every layer**.

---

## 1. Where Is Everything? (Folder Map)

| Layer | Folder in This Repo | Technology | What It Owns |
| --- | --- | --- | --- |
| **Frontend** | `frontend/` | React 19, TypeScript, Vite 6, `socket.io-client` | Browser UI, forms, live dashboard, WebSocket listener |
| **Backend (API)** | `backend/api/` | Node.js 22, Express, Zod, Socket.IO + Redis Adapter | REST API (`/api/v1/*`), validation, WebSocket server, job enqueueing |
| **Backend (Worker)** | `backend/worker/` | Node.js 22, BullMQ, `@socket.io/redis-emitter` | Async background job processing, audit persistence, live worker events |
| **Database** | `database/` + Postgres 16 | PostgreSQL 16, Prisma ORM | Tables (`placement_drives`, `applications`, `audit_events`), migrations, seed data |
| **Messaging / Cache** | Redis 7 (in Compose/K8s) | Redis 7 (`noeviction`) | Socket.IO Pub/Sub across API replicas + durable BullMQ job queue |
| **Edge Proxy** | `infra/nginx/` | Unprivileged NGINX | Routes `/`, `/api/`, and `/socket.io/` (WebSockets) across 2 API replicas |

---

## 2. How Everything Integrates (One Click End-to-End)

Follow what happens when a student fills out the **Register** form on a placement drive and clicks submit:

```mermaid
sequenceDiagram
    autonumber
    actor Student as Student Browser (React 19)
    participant Proxy as Vite Dev Proxy / NGINX
    participant API as Backend API (Express + Socket.IO)
    participant PG as PostgreSQL 16 (Prisma)
    participant Redis as Redis 7 (Pub/Sub + BullMQ)
    participant Worker as BullMQ Worker

    Student->>Proxy: POST /api/v1/drives/:id/applications + X-Request-ID
    Proxy->>API: Forward HTTP request + X-Request-ID
    API->>API: Zod schema validation + CGPA & seat-cap business rules
    API->>PG: prisma.application.create(...) -> INSERT INTO applications
    PG-->>API: Saved Application row (UUID)
    API->>Redis: 1) Enqueue BullMQ job "application.submitted" (with requestId)
    API->>Redis: 2) Publish Socket.IO event "application:created"
    API-->>Student: 201 Created + X-Request-ID header

    Redis-->>API: Fan-out "application:created" to ALL API replicas
    API-->>Student: WebSocket push -> UI updates applicant table live (all tabs!)

    Redis->>Worker: Deliver BullMQ job "application.submitted"
    Worker->>PG: prisma.auditEvent.create(...) -> INSERT INTO audit_events
    Worker->>Redis: Redis Emitter broadcasts "worker:event" (with requestId)
    Redis-->>API: Forward "worker:event" to all API replicas
    API-->>Student: WebSocket push -> Live Worker Event Feed updates!
```

---

## 3. Code-to-Code Integration Walkthrough

### Step A: Frontend → Backend (HTTP REST + WebSockets)
1. **REST Calls (`frontend/src/api.ts`)**:
   - Every API call attaches a unique `X-Request-ID` header (`crypto.randomUUID()`).
   - Calls relative paths like `/api/v1/drives` (no hardcoded `localhost:4000` in React components!).
   - **How the browser finds the backend**:
     - In local dev (Phase 1): `frontend/vite.config.ts` proxies `/api` and `/socket.io` to `http://localhost:4000`.
     - In Docker/Production (Phase 2+): `infra/nginx/conf.d/default.conf` routes `/` → `web:8080`, `/api/` → `api-1`/`api-2`, and `/socket.io/` → sticky WebSocket upgrade.
2. **Real-Time WebSockets (`frontend/src/socket.ts`)**:
   - Connects to `/socket.io` via `socket.io-client`.
   - Subscribes to `drive:created`, `drive:updated`, `application:created`, `application:updated`, and `worker:event`.
   - Updates React state in `frontend/src/App.tsx` automatically — zero manual page refreshes needed.

### Step B: Backend API → PostgreSQL Database (Prisma ORM)
1. **Schema Definition (`database/schema.prisma`)**:
   - Defines 3 PostgreSQL tables: `placement_drives`, `applications`, and `audit_events`, with foreign keys and a unique constraint `@@unique([driveId, rollNumber])`.
2. **Migrations & Seed (`database/migrations/` & `database/seed.ts`)**:
   - `npm run db:migrate` applies SQL DDL to PostgreSQL.
   - `npm run db:generate` creates the strongly-typed `@prisma/client` TypeScript SDK used by both `backend/api` and `backend/worker`.
   - `npm run db:seed` inserts 3 sample drives + 3 applications idempotently.
3. **Database Queries (`backend/api/src/routes.ts`)**:
   - Uses `prisma.placementDrive.findMany(...)`, `prisma.application.create(...)`, etc.
   - Enforces domain rules before writing (drive must be `OPEN`, student `cgpa >= drive.minCgpa`, seats remaining).
   - `backend/api/src/middleware.ts` translates PostgreSQL unique violation (`P2002`) cleanly into `HTTP 409 Conflict`.

### Step C: Backend API ↔ Redis 7 ↔ BullMQ Worker
1. **Why a separate Worker (`backend/worker/`)?**
   - Keeping HTTP responses fast (<50ms) requires offloading notifications, audit trails, emails, or analytics to an asynchronous queue.
   - Even if `backend/worker` crashes for 5 minutes, Redis (`--appendonly yes --maxmemory-policy noeviction`) safely buffers every job until the worker restarts!
2. **How they talk (`backend/api/src/clients.ts` → `backend/worker/src/index.ts`)**:
   - API calls `placementQueue.add('application.submitted', { requestId, ... })`.
   - Worker consumes from the exact same `placement-events` queue in Redis, persists an `AuditEvent` row to PostgreSQL, and uses `@socket.io/redis-emitter` to push `worker:event` straight back to connected browsers through all API replicas.

---

## 4. Environment Variable Wiring (How Services Discover Each Other)

Never hardcode passwords or hostnames in code. Notice how only **2 env vars** change when moving from local dev to Docker or Kubernetes:

| Variable | Local Dev (`npm run dev:*`) | Docker Compose (`docker-compose.yml`) | Kubernetes (`Helm`) |
| --- | --- | --- | --- |
| `DATABASE_URL` | `...@localhost:5432/campus_placement` | `...@postgres:5432/campus_placement` | `...@campus-placement-postgres:5432/campus_placement` |
| `REDIS_URL` | `redis://localhost:6379` | `redis://redis:6379` | `redis://campus-placement-redis:6379` |
| `CORS_ORIGIN` | `http://localhost:5173` | `http://localhost:8080` | `http://localhost:8080` |

---

## 5. 10-Minute Student Mini-Exercise: Trace & Extend Full-Stack Integration

Want to verify you truly understand how Database → Backend → Frontend fit together? Try adding a **`branch`** field (e.g., `"CSE"`, `"ECE"`) to student applications:

1. **Database (`database/schema.prisma`)**: Add `branch String @default("CSE") @db.VarChar(40)` to `model Application`, then run `npm run db:migrate:dev -- --name add_branch` and `npm run db:generate`.
2. **Backend API (`backend/api/src/routes.ts`)**: Add `branch: z.string().trim().min(2).max(40).default('CSE')` to `createApplicationSchema`.
3. **Frontend Types & UI (`frontend/src/types.ts`, `frontend/src/api.ts`, `frontend/src/App.tsx`)**: Add `branch` to `StudentApplication`, add a Branch input field to the registration form, and render `app.branch` in the applicants table.
4. **Verify**: Register a student in Browser Tab 1 and watch the new `branch` appear instantaneously in Browser Tab 2 via Socket.IO + Redis Pub/Sub!
