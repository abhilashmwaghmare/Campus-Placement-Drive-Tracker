# Phase 1 Contracts — REST API, WebSockets, BullMQ & Database

All HTTP requests accept an optional `X-Request-ID` header. If omitted, the API generates a UUIDv4 and returns it in the `X-Request-ID` response header, logs it in structured JSON, embeds it in enqueued BullMQ jobs, and attaches it to broadcast WebSocket events.

---

## 1. REST API Contract (`backend/api`, default port `4000`)

### Operational Endpoints (also exposed on `backend/worker` at port `4002`)

| Method | Path | Success | Failure | Purpose |
| --- | --- | --- | --- | --- |
| `GET` | `/healthz` | `200 OK` `{ "status": "ok", "service": "api", "replicaId": "...", "uptimeSeconds": 42 }` | `503` during shutdown | Liveness probe (never checks external deps) |
| `GET` | `/readyz` | `200 OK` `{ "status": "ready", "checks": { "postgres": "up", "redis": "up" } }` | `503 Service Unavailable` | Readiness probe (verifies live PostgreSQL + Redis connections) |
| `GET` | `/metrics` | `200 OK` (`text/plain; version=0.0.4`) | — | Prometheus metrics (default Node metrics + HTTP/WS/BullMQ custom metrics) |

### Placement Drive Endpoints

| Method | Path | Request Body / Query | Response |
| --- | --- | --- | --- |
| `GET` | `/api/v1/drives` | Optional `?status=UPCOMING\|OPEN\|INTERVIEWING\|CLOSED` | `200 OK` `{ "data": PlacementDrive[], "meta": { "replicaId", "requestId" } }` |
| `GET` | `/api/v1/drives/:id` | Path param `id` (UUID) | `200 OK` `{ "data": PlacementDriveWithApplications }` / `404` |
| `POST` | `/api/v1/drives` | `{ "companyName", "roleTitle", "packageLpa", "location", "driveDate", "minCgpa", "maxSeats", "status?" }` | `201 Created` `{ "data": PlacementDrive }` + emits `drive:created` + enqueues `drive.created` job |
| `PATCH` | `/api/v1/drives/:id/status` | `{ "status": "UPCOMING"\|"OPEN"\|"INTERVIEWING"\|"CLOSED" }` | `200 OK` `{ "data": PlacementDrive }` + emits `drive:updated` + enqueues `drive.status_changed` job |

### Student Application Endpoints

| Method | Path | Request Body | Response |
| --- | --- | --- | --- |
| `POST` | `/api/v1/drives/:id/applications` | `{ "studentName", "rollNumber", "email", "cgpa" }` | `201 Created` `{ "data": Application }` (validates drive is `OPEN`, seat capacity, min CGPA, unique rollNumber/driveId) + emits `application:created` + enqueues `application.submitted` job |
| `PATCH` | `/api/v1/applications/:id/stage` | `{ "stage": "APPLIED"\|"SHORTLISTED"\|"INTERVIEW"\|"OFFERED"\|"REJECTED", "notes?" }` | `200 OK` `{ "data": Application }` + emits `application:updated` + enqueues `application.stage_changed` job |
| `GET` | `/api/v1/audit-events` | Optional `?limit=25` (max 100) | `200 OK` `{ "data": AuditEvent[] }` |
| `GET` | `/api/v1/stats` | — | `200 OK` `{ "data": { "totalDrives", "openDrives", "totalApplications", "offersExtended", "activeSocketClients" } }` |

### Standard Error Shape

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Student CGPA 6.80 is below minimum required CGPA 7.50",
    "requestId": "6f2c7b1e-1d0a-4a62-975f-3c8fa23b90c1"
  }
}
```

---

## 2. WebSocket Contract (Socket.IO v4 + Redis 7 Pub/Sub Adapter)

- **Endpoint**: `/socket.io` (same origin / proxied via Vite in Phase 1 and NGINX in Phase 2)
- **Rooms**:
  - Global broadcast room (all connected clients)
  - Optional per-drive room: client emits `drive:subscribe` with `{ "driveId": "<uuid>" }` and `drive:unsubscribe` with `{ "driveId": "<uuid>" }`

### Server → Client Events

| Event Name | Source | Payload |
| --- | --- | --- |
| `system:welcome` | API replica on connect | `{ "replicaId": string, "connectedAt": ISO8601 }` |
| `drive:created` | API via Redis Adapter | `{ "drive": PlacementDrive, "requestId": string, "replicaId": string, "emittedAt": ISO8601 }` |
| `drive:updated` | API via Redis Adapter | `{ "drive": PlacementDrive, "requestId": string, "replicaId": string, "emittedAt": ISO8601 }` |
| `application:created` | API via Redis Adapter | `{ "application": Application, "driveId": string, "requestId": string, "replicaId": string, "emittedAt": ISO8601 }` |
| `application:updated` | API via Redis Adapter | `{ "application": Application, "driveId": string, "requestId": string, "replicaId": string, "emittedAt": ISO8601 }` |
| `worker:event` | BullMQ Worker via `@socket.io/redis-emitter` | `{ "auditEvent": AuditEvent, "jobId": string, "requestId": string, "processedBy": string, "emittedAt": ISO8601 }` |

---

## 3. BullMQ Queue Contract

- **Queue Name**: `placement-events`
- **Retry Policy**: `attempts: 3`, exponential backoff (`delay: 1000` ms)
- **Job Names & Payloads**:
  - `drive.created`: `{ "requestId", "driveId", "companyName", "roleTitle" }`
  - `drive.status_changed`: `{ "requestId", "driveId", "companyName", "previousStatus", "newStatus" }`
  - `application.submitted`: `{ "requestId", "driveId", "applicationId", "studentName", "rollNumber" }`
  - `application.stage_changed`: `{ "requestId", "driveId", "applicationId", "studentName", "previousStage", "newStage" }`

Each processed job persists an immutable `AuditEvent` row in PostgreSQL and broadcasts `worker:event` over Redis Pub/Sub so every connected browser receives real-time confirmation regardless of which API replica owns its WebSocket connection.

---

## 4. Database Schema Contract (PostgreSQL 16 + Prisma)

```mermaid
erDiagram
    PLACEMENT_DRIVE ||--o{ APPLICATION : "has many"
    PLACEMENT_DRIVE ||--o{ AUDIT_EVENT : "tracks"

    PLACEMENT_DRIVE {
        uuid id PK
        string companyName
        string roleTitle
        decimal packageLpa
        string location
        datetime driveDate
        decimal minCgpa
        int maxSeats
        enum status "UPCOMING|OPEN|INTERVIEWING|CLOSED"
        datetime createdAt
        datetime updatedAt
    }

    APPLICATION {
        uuid id PK
        uuid driveId FK
        string studentName
        string rollNumber
        string email
        decimal cgpa
        enum stage "APPLIED|SHORTLISTED|INTERVIEW|OFFERED|REJECTED"
        string notes
        datetime createdAt
        datetime updatedAt
    }

    AUDIT_EVENT {
        uuid id PK
        uuid driveId FK
        string eventType
        string summary
        string requestId
        string sourceService
        datetime createdAt
    }
```

- **Unique Constraint**: `(driveId, rollNumber)` on `Application` prevents duplicate registrations by the same student for a single drive.
- **Indexes**: `PlacementDrive(status, driveDate)`, `Application(driveId, stage)`, `AuditEvent(createdAt DESC)`.
