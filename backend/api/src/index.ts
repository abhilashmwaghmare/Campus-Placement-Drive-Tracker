import http from 'node:http';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { closeClients } from './clients.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { errorHandler, requestContextMiddleware } from './middleware.js';
import { createOpsRouter } from './opsRoutes.js';
import { createApiRouter } from './routes.js';
import { createSocketServer } from './socket.js';

let shuttingDown = false;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '256kb' }));
app.use(requestContextMiddleware);

const httpServer = http.createServer(app);
const io = createSocketServer(httpServer);

app.use(createOpsRouter(() => shuttingDown));
app.use(createApiRouter(io));
app.use((req, res) => {
  res.status(404).json({
    error: { code: 'ROUTE_NOT_FOUND', message: `No route for ${req.method} ${req.path}`, requestId: req.requestId },
  });
});
app.use(errorHandler);

httpServer.listen(config.port, () => {
  logger.info(
    { port: config.port, replicaId: config.replicaId, corsOrigins: config.corsOrigins },
    'Campus Placement API started',
  );
});

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown initiated');

  const forceExitTimer = setTimeout(() => {
    logger.error({ timeoutMs: config.shutdownTimeoutMs }, 'Forced exit after shutdown timeout');
    process.exit(1);
  }, config.shutdownTimeoutMs);
  forceExitTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()));
    });
    await closeClients();
    clearTimeout(forceExitTimer);
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : String(error) }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
