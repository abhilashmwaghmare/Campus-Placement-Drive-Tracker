# syntax=docker/dockerfile:1.7
# Hardened multi-stage, non-root Dockerfile for @campus/worker (Node.js 22 BullMQ)
# Build context: repository root

FROM node:22.13.1-alpine3.21 AS deps-all
WORKDIR /app
COPY package.json package-lock.json* ./
COPY backend/worker/package.json ./backend/worker/
COPY database/schema.prisma ./database/
RUN npm install --workspace=@campus/worker --include-workspace-root

FROM deps-all AS builder
WORKDIR /app
COPY backend/worker/tsconfig.json ./backend/worker/
COPY backend/worker/src ./backend/worker/src
RUN npx prisma generate --schema=./database/schema.prisma \
  && npm --workspace=@campus/worker run build

FROM node:22.13.1-alpine3.21 AS deps-prod
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY backend/worker/package.json ./backend/worker/
COPY database/schema.prisma ./database/
RUN npm install --workspace=@campus/worker --include-workspace-root --omit=dev \
  && npm cache clean --force
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

FROM node:22.13.1-alpine3.21 AS runner
WORKDIR /app
ENV NODE_ENV=production \
    WORKER_METRICS_PORT=4002

COPY --from=deps-prod --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/backend/worker/package.json ./package.json
COPY --from=builder --chown=node:node /app/backend/worker/dist ./dist

USER node
EXPOSE 4002

HEALTHCHECK --interval=15s --timeout=3s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4002/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "dist/index.js"]
