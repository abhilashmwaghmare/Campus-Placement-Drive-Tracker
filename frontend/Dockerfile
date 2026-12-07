# syntax=docker/dockerfile:1.7
# Hardened multi-stage, non-root Dockerfile for @campus/web (React 19 + Vite -> unprivileged NGINX)
# Build context: repository root

FROM node:22.13.1-alpine3.21 AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
COPY frontend/package.json ./frontend/
RUN npm install --workspace=@campus/web --include-workspace-root

COPY frontend ./frontend
RUN npm --workspace=@campus/web run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine AS runner
USER 101

COPY --chown=101:101 frontend/nginx.conf /etc/nginx/nginx.conf
COPY --from=builder --chown=101:101 /app/frontend/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]

CMD ["nginx", "-g", "daemon off;"]
