import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { logger } from './logger.js';
import { httpRequestDurationSeconds, httpRequestsTotal } from './metrics.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      log: Logger;
    }
  }
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id')?.trim();
  const requestId = incoming && incoming.length <= 64 ? incoming : randomUUID();

  req.requestId = requestId;
  req.log = logger.child({ requestId });
  res.setHeader('X-Request-ID', requestId);

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const elapsedSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
    const routePath =
      req.route && typeof req.route.path === 'string'
        ? `${req.baseUrl}${req.route.path}`
        : req.path;
    const statusCode = String(res.statusCode);

    httpRequestsTotal.inc({ method: req.method, route: routePath, status_code: statusCode });
    httpRequestDurationSeconds.observe(
      { method: req.method, route: routePath, status_code: statusCode },
      elapsedSeconds,
    );

    if (req.path !== '/healthz' && req.path !== '/metrics') {
      req.log.info(
        {
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Math.round(elapsedSeconds * 1000 * 100) / 100,
        },
        'HTTP request completed',
      );
    }
  });

  next();
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    req.log?.warn({ code: err.code, statusCode: err.statusCode }, err.message);
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, requestId },
    });
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    req.log?.warn({ code: 'VALIDATION_ERROR', issues: err.issues }, 'Request validation failed');
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message, requestId },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        error: {
          code: 'DUPLICATE_ENTRY',
          message: 'A student with this roll number has already applied to this drive',
          requestId,
        },
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Requested resource was not found', requestId },
      });
      return;
    }
  }

  logger.error(
    { requestId, err: err instanceof Error ? err.stack : String(err) },
    'Unhandled API error',
  );
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error', requestId },
  });
}
