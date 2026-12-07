# syntax=docker/dockerfile:1.7
# Hardened non-root NGINX Reverse Proxy (UID 101, port 8080)
# Build context: repository root

FROM nginxinc/nginx-unprivileged:1.27.3-alpine

USER 101

COPY --chown=101:101 infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY --chown=101:101 infra/nginx/conf.d/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/nginx-health"]

CMD ["nginx", "-g", "daemon off;"]
