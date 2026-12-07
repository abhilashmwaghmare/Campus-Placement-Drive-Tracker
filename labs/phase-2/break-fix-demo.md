# Phase 2 — 5-Minute "Break-First, Fix-Second" Classroom Demo

## Concept Being Taught
**Why WebSockets Fail Behind Reverse Proxies Without HTTP/1.1 Upgrade Headers**

Default NGINX `proxy_pass` uses **HTTP/1.0** and strips hop-by-hop headers (`Upgrade` and `Connection`). Developers frequently wonder why REST APIs work through NGINX while real-time Socket.IO updates silently break or stall. In 5 minutes, we break WebSocket upgrade headers in NGINX, diagnose the exact failure in structured JSON access logs, and fix it with zero downtime.

---

## Minute-by-Minute Script (5 Minutes)

### Minute 0–1: Baseline (WebSocket Upgrade Working)
With `docker compose --profile full up -d --build` running:
1. Open `http://localhost:8080` in two browser tabs side-by-side.
2. Verify the top-right pill shows **`Live WebSocket`** and `WS Replica: api-1` (or `api-2`).
3. Verify the raw WebSocket upgrade handshake through NGINX:
   ```bash
   curl -i -N --max-time 2 \
     -H "Connection: Upgrade" \
     -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Version: 13" \
     -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     -H "X-Request-ID: demo-ws-ok" \
     "http://localhost:8080/socket.io/?EIO=4&transport=websocket" | head -n 8
   ```
   Point out **`HTTP/1.1 101 Switching Protocols`**!

### Minute 1–2: BREAK IT (Strip WebSocket Upgrade Headers)
Mount a broken config override (or temporarily comment out `proxy_http_version 1.1;`, `proxy_set_header Upgrade`, and `proxy_set_header Connection` in `infra/nginx/conf.d/default.conf` under `location /socket.io/`), then reload NGINX:
```bash
sed -i.bak \
  -e 's/proxy_set_header Upgrade/# BROKEN proxy_set_header Upgrade/' \
  -e 's/proxy_set_header Connection \$connection_upgrade/# BROKEN proxy_set_header Connection \$connection_upgrade/' \
  infra/nginx/conf.d/default.conf

docker cp infra/nginx/conf.d/default.conf campus-nginx:/etc/nginx/conf.d/default.conf 2>/dev/null || \
  docker compose --profile full up -d --build nginx
```
*(Note: Because `campus-nginx` runs with a hardened `read_only: true` root filesystem, `docker cp` is rejected — rebuilding/restarting `nginx` takes ~2 seconds and reinforces immutable container hygiene!)*

### Minute 2–3: Observe & Diagnose via JSON Logs + `X-Request-ID`
Re-run the WebSocket handshake probe with a fresh trace ID:
```bash
curl -i -N --max-time 3 \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "X-Request-ID: demo-ws-broken" \
  "http://localhost:8080/socket.io/?EIO=4&transport=websocket" | head -n 12
```
- The endpoint returns **`HTTP/1.1 400 Bad Request`** (`{"code":1,"message":"Session ID unknown"}`) instead of `101 Switching Protocols`!
- Inspect NGINX structured JSON logs by tracing `demo-ws-broken`:
  ```bash
  docker logs campus-nginx --tail 15 | grep "demo-ws-broken"
  ```
  Show the class: `"upgrade":"websocket"` arrived at NGINX, yet `"upstream_status":"400"` came back because NGINX stripped the hop-by-hop `Upgrade` and `Connection` headers before forwarding to `socketio_backend`.

### Minute 3–4: FIX IT (Restore Upgrade Headers)
```bash
mv infra/nginx/conf.d/default.conf.bak infra/nginx/conf.d/default.conf
docker compose --profile full up -d --build nginx
```

### Minute 4–5: Verify `101 Switching Protocols` & Live Multi-Tab Broadcast
```bash
curl -i -N --max-time 2 \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "X-Request-ID: demo-ws-fixed" \
  "http://localhost:8080/socket.io/?EIO=4&transport=websocket" | head -n 8
```
Confirm **`HTTP/1.1 101 Switching Protocols`** is restored and changes in Tab 1 appear instantaneously in Tab 2!
