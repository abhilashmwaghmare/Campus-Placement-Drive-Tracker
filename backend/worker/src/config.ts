import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  WORKER_METRICS_PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  WORKER_ID: z.string().min(1).default(`worker-${process.pid}`),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error(
    JSON.stringify({
      level: 'fatal',
      service: 'worker',
      msg: 'Invalid environment configuration',
      issues: parsed.error.issues,
    }),
  );
  process.exit(1);
}

export const config = {
  nodeEnv: parsed.data.NODE_ENV,
  logLevel: parsed.data.LOG_LEVEL,
  metricsPort: parsed.data.WORKER_METRICS_PORT,
  workerId: parsed.data.WORKER_ID,
  concurrency: parsed.data.WORKER_CONCURRENCY,
  databaseUrl: parsed.data.DATABASE_URL,
  redisUrl: parsed.data.REDIS_URL,
  shutdownTimeoutMs: parsed.data.SHUTDOWN_TIMEOUT_MS,
  queueName: 'placement-events',
} as const;
