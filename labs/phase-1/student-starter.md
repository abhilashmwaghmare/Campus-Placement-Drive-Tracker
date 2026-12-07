# Phase 1 Lab — Student Starter Guide

## Learning Objectives
By the end of this lab, you will:
1. Run PostgreSQL 16 and Redis 7 locally using pinned, non-root container images.
2. Apply Prisma migrations and idempotent seed data.
3. Prove cross-replica WebSocket fan-out across two Node.js 22 API processes via the Socket.IO Redis Pub/Sub adapter.
4. Trace one `X-Request-ID` from a browser or `curl` call through Express logs, BullMQ queue jobs, Worker logs, and PostgreSQL `audit_events`.
5. Validate `/healthz`, `/readyz`, `/metrics`, and graceful `SIGTERM` shutdown on both backend services.

---

## Step-by-Step Tasks

### Task 1: Bootstrap Local Backing Services
1. Copy `.env.example` to `.env` and set a local-only password for `POSTGRES_PASSWORD` (update `DATABASE_URL` to match).
2. Start PostgreSQL 16 and Redis 7:
   ```bash
   npm run infra:up
   docker compose -f docker-compose.dev.yml ps
   ```
3. Verify both containers report `(healthy)` and are running as non-root UIDs:
   ```bash
   docker exec campus-placement-postgres id
   docker exec campus-placement-redis id
   ```

### Task 2: Install Dependencies, Migrate, and Seed
```bash
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```
**Checkpoint:** Re-run `npm run db:seed` a second time and verify it succeeds with zero duplicate-key errors (idempotency check).

### Task 3: Start API, BullMQ Worker, and React 19 UI
Open three terminals:
- **Terminal 1 (API Replica 1 on `:4000`)**:
  ```bash
  npm run dev:api
  ```
- **Terminal 2 (BullMQ Worker + Ops Server on `:4002`)**:
  ```bash
  npm run dev:worker
  ```
- **Terminal 3 (React 19 UI on `:5173`)**:
  ```bash
  npm run dev:web
  ```

### Task 4: Verify Multi-Replica Redis Pub/Sub Locally
1. Open a fourth terminal and start a second API replica on port `4001`:
   ```bash
   PORT=4001 REPLICA_ID=api-local-2 npm run dev:api
   ```
2. Open `http://localhost:5173` in your browser (connected via WebSocket to `api-local-1` on `:4000`).
3. Send a `POST /api/v1/drives` directly to **Replica 2 (`:4001`)** with a custom `X-Request-ID`:
   ```bash
   curl -i -X POST http://localhost:4001/api/v1/drives \
     -H "Content-Type: application/json" \
     -H "X-Request-ID: lab-phase1-trace-001" \
     -d '{
       "companyName": "Distributed Systems Inc",
       "roleTitle": "Cloud DevOps Intern",
       "packageLpa": 15.5,
       "location": "Pune (Hybrid)",
       "driveDate": "2026-09-15T09:00:00Z",
       "minCgpa": 7.5,
       "maxSeats": 20,
       "status": "OPEN"
     }'
   ```
4. **Verify**:
   - The new drive appears **instantly** in the browser connected to Replica 1 (`:4000`) without refreshing!
   - The Live Worker Event Feed shows a `drive.created` entry tagged `req:lab-phas`.
   - Both Terminal 1/4 (API JSON logs) and Terminal 2 (Worker JSON logs) contain `"requestId":"lab-phase1-trace-001"`.

### Task 5: Verify Ops Endpoints & Graceful Shutdown
1. Inspect `/healthz`, `/readyz`, and `/metrics` on both services:
   ```bash
   curl -s http://localhost:4000/healthz
   curl -s http://localhost:4000/readyz
   curl -s http://localhost:4000/metrics | grep -E "http_requests_total|websocket_active_connections"
   curl -s http://localhost:4002/healthz
   curl -s http://localhost:4002/readyz
   curl -s http://localhost:4002/metrics | grep "worker_jobs_processed_total"
   ```
2. Press `Ctrl+C` (or send `kill -TERM <pid>`) to the API and Worker terminals and confirm `"Graceful shutdown complete"` appears in JSON logs with exit code `0`.

### Automated Self-Check
Run the Phase 1 trainer verification script:
```bash
bash labs/phase-1/trainer-solution/verify-phase1.sh
```
