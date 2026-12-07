import { randomUUID } from 'node:crypto';
import http, { type Server } from 'node:http';
import { config } from './config.js';
import { logger } from './logger.js';
import { metricsRegistry } from './metrics.js';

export interface WorkerHealthProbe {
  isShuttingDown: () => boolean;
  checkDependencies: () => Promise<{ postgres: 'up' | 'down'; redis: 'up' | 'down' }>;
}

export function startOpsServer(probe: WorkerHealthProbe): Server {
  const server = http.createServer(async (req, res) => {
    const incoming = req.headers['x-request-id'];
    const requestId =
      typeof incoming === 'string' && incoming.trim().length > 0 && incoming.trim().length <= 64
        ? incoming.trim()
        : randomUUID();
    res.setHeader('X-Request-ID', requestId);

    const url = req.url?.split('?')[0] ?? '/';

    if (req.method === 'GET' && url === '/healthz') {
      if (probe.isShuttingDown()) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'shutting_down', service: 'worker', workerId: config.workerId }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'worker',
          workerId: config.workerId,
          uptimeSeconds: Math.round(process.uptime()),
        }),
      );
      return;
    }

    if (req.method === 'GET' && url === '/readyz') {
      if (probe.isShuttingDown()) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'shutting_down', checks: { postgres: 'down', redis: 'down' } }));
        return;
      }
      const checks = await probe.checkDependencies();
      const ready = checks.postgres === 'up' && checks.redis === 'up';
      res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: ready ? 'ready' : 'not_ready',
          service: 'worker',
          workerId: config.workerId,
          checks,
        }),
      );
      return;
    }

    if (req.method === 'GET' && url === '/metrics') {
      res.writeHead(200, { 'Content-Type': metricsRegistry.contentType });
      res.end(await metricsRegistry.metrics());
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Route not found', requestId } }));
  });

  server.listen(config.metricsPort, () => {
    logger.info({ port: config.metricsPort }, 'Worker ops server listening (/healthz, /readyz, /metrics)');
  });

  return server;
}
