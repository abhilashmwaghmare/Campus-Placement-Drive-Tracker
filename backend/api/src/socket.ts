import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
import { redisPubClient, redisSubClient } from './clients.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { activeWebsocketConnections } from './metrics.js';

export function createSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: config.corsOrigins,
      methods: ['GET', 'POST', 'PATCH'],
    },
    transports: ['websocket', 'polling'],
  });

  io.adapter(createAdapter(redisPubClient, redisSubClient));

  io.on('connection', (socket) => {
    activeWebsocketConnections.inc();
    const requestId = socket.handshake.headers['x-request-id'];
    logger.info(
      { socketId: socket.id, requestId: typeof requestId === 'string' ? requestId : undefined },
      'WebSocket client connected',
    );

    socket.emit('system:welcome', {
      replicaId: config.replicaId,
      connectedAt: new Date().toISOString(),
    });

    socket.on('drive:subscribe', (payload: { driveId?: string }) => {
      if (payload?.driveId) {
        void socket.join(`drive:${payload.driveId}`);
      }
    });

    socket.on('drive:unsubscribe', (payload: { driveId?: string }) => {
      if (payload?.driveId) {
        void socket.leave(`drive:${payload.driveId}`);
      }
    });

    socket.on('disconnect', (reason) => {
      activeWebsocketConnections.dec();
      logger.info({ socketId: socket.id, reason }, 'WebSocket client disconnected');
    });
  });

  return io;
}
