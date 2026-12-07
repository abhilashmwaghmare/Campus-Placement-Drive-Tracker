# Frontend — React 19 + TypeScript (`frontend/`)

This folder is the **Frontend** single-page application (SPA) for the Campus Placement & Drive Tracker.

## Key Files
- `src/App.tsx` — Main dashboard UI (KPI strip, drive cards, student registration form, applicant stage pipeline, live worker event feed).
- `src/api.ts` — Typed `fetch()` REST client that sends `X-Request-ID` to `/api/v1/*`.
- `src/socket.ts` — React hook connecting to `/socket.io` for live multi-tab updates.
- `src/types.ts` — Shared TypeScript interfaces matching the Backend API contract.
- `vite.config.ts` — Local dev proxy forwarding `/api` and `/socket.io` to `http://localhost:4000`.
- `Dockerfile` & `nginx.conf` — Multi-stage production build served by unprivileged NGINX (UID 101, port 8080).

## How It Connects to the Backend
- **Never calls PostgreSQL or Redis directly** — all data flows through REST (`/api/v1/*`) and WebSockets (`/socket.io`).
- Run locally from repo root: `npm run dev:web` (opens `http://localhost:5173`).
- Full walkthrough: [docs/student-guide-integration.md](../docs/student-guide-integration.md).
