import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { config } from './config.js';
import { logger } from './logger.js';

export const prisma = new PrismaClient();

export const redisHealthClient = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 1,
  enableReadyCheck: true,
  enableOfflineQueue: false,
  connectTimeout: 2000,
  lazyConnect: false,
});

export const redisPubClient = new Redis(config.redisUrl, {
  maxRetriesPerRequest: null,
});

export const redisSubClient = redisPubClient.duplicate();

export const redisQueueClient = new Redis(config.redisUrl, {
  maxRetriesPerRequest: null,
});

for (const [name, client] of [
  ['health', redisHealthClient],
  ['pub', redisPubClient],
  ['sub', redisSubClient],
  ['queue', redisQueueClient],
] as const) {
  client.on('error', (error: Error) => {
    logger.error({ redisClient: name, err: error.message }, 'Redis client error');
  });
}

export const placementQueue = new Queue(config.queueName, {
  connection: redisQueueClient,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: 500,
    removeOnFail: 200,
  },
});

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      const timer = setTimeout(() => reject(new Error(`Health check timed out after ${ms}ms`)), ms);
      timer.unref();
    }),
  ]);
}

export async function checkDependencies(): Promise<{ postgres: 'up' | 'down'; redis: 'up' | 'down' }> {
  const [pgResult, redisResult] = await Promise.allSettled([
    withTimeout(prisma.$queryRaw`SELECT 1`, 2000),
    withTimeout(redisHealthClient.ping(), 2000),
  ]);

  return {
    postgres: pgResult.status === 'fulfilled' ? 'up' : 'down',
    redis: redisResult.status === 'fulfilled' && redisResult.value === 'PONG' ? 'up' : 'down',
  };
}

export async function closeClients(): Promise<void> {
  await placementQueue.close();
  await Promise.allSettled([
    redisPubClient.quit(),
    redisSubClient.quit(),
    redisQueueClient.quit(),
    redisHealthClient.quit(),
    prisma.$disconnect(),
  ]);
}
