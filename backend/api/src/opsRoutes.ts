import { Router, type NextFunction, type Request, type Response } from 'express';
import { checkDependencies } from './clients.js';
import { config } from './config.js';
import { metricsRegistry } from './metrics.js';

const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res).catch(next);
  };

export function createOpsRouter(isShuttingDown: () => boolean): Router {
  const router = Router();

  router.get('/healthz', (_req, res) => {
    if (isShuttingDown()) {
      res.status(503).json({ status: 'shutting_down', service: 'api', replicaId: config.replicaId });
      return;
    }
    res.json({
      status: 'ok',
      service: 'api',
      replicaId: config.replicaId,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  router.get(
    '/readyz',
    asyncHandler(async (_req, res) => {
      if (isShuttingDown()) {
        res.status(503).json({ status: 'shutting_down', checks: { postgres: 'down', redis: 'down' } });
        return;
      }
      const checks = await checkDependencies();
      const ready = checks.postgres === 'up' && checks.redis === 'up';
      res.status(ready ? 200 : 503).json({
        status: ready ? 'ready' : 'not_ready',
        service: 'api',
        replicaId: config.replicaId,
        checks,
      });
    }),
  );

  router.get(
    '/metrics',
    asyncHandler(async (_req, res) => {
      res.set('Content-Type', metricsRegistry.contentType);
      res.end(await metricsRegistry.metrics());
    }),
  );

  return router;
}
