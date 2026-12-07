# Database Layer — PostgreSQL 16 + Prisma (`database/`)

This folder is the **Database** schema, SQL migration history, and seed script shared by both `backend/api` and `backend/worker`.

## Key Files
- `schema.prisma` — Data model defining 3 PostgreSQL tables (`placement_drives`, `applications`, `audit_events`), enums, indexes, and unique constraints (`(drive_id, roll_number)`).
- `migrations/20260101000000_init/migration.sql` — Version-controlled SQL schema migration applied automatically in Docker Compose (`db-migrate` service) and Kubernetes (`migration-job.yaml`).
- `seed.ts` — Idempotent seed script inserting 3 sample campus placement drives and 3 student applications.

## Useful Commands (Run from Repo Root)
```bash
npm run infra:up      # Start pinned non-root PostgreSQL 16 + Redis 7 containers
npm run db:generate   # Generate typed Prisma client for API & Worker
npm run db:migrate    # Apply SQL migrations to PostgreSQL
npm run db:seed       # Seed sample drives & applications (safe to run repeatedly)
```
Full walkthrough: [docs/student-guide-integration.md](../docs/student-guide-integration.md).
