# syntax=docker/dockerfile:1.7
# Hardened multi-stage, non-root Dockerfile for @campus/api (Node.js 22)
# Build context: repository root

FROM node:22.13.1-alpine3.21 AS deps-all
WORKDIR /app
COPY package.json package-lock.json* ./
COPY backend/api/package.json ./backend/api/
COPY database/schema.prisma ./database/
RUN npm install --workspace=@campus/api --include-workspace-root

FROM deps-all AS builder
WORKDIR /app
COPY backend/api/tsconfig.json ./backend/api/
COPY backend/api/src ./backend/api/src
RUN npx prisma generate --schema=./database/schema.prisma \
  && npm --workspace=@campus/api run build

FROM node:22.13.1-alpine3.21 AS deps-prod
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY backend/api/package.json ./backend/api/
COPY database/schema.prisma ./database/
RUN npm install --workspace=@campus/api --include-workspace-root --omit=dev \
  && npm cache clean --force
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

# Dedicated non-root migrator stage for one-shot Prisma migrations & seed
FROM deps-all AS migrator
WORKDIR /app
ENV NODE_ENV=production
COPY database ./database
RUN npx prisma generate --schema=./database/schema.prisma \
  && chown -R node:node /app
USER node
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy --schema=./database/schema.prisma && ./node_modules/.bin/tsx database/seed.ts"]

# Minimal hardened non-root runtime stage
FROM node:22.13.1-alpine3.21 AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000

COPY --from=deps-prod --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/backend/api/package.json ./package.json
COPY --from=builder --chown=node:node /app/backend/api/dist ./dist

USER node
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=3s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "dist/index.js"]
