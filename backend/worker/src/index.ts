import { PrismaClient } from '@prisma/client';
import { Emitter } from '@socket.io/redis-emitter';
import { Job, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { config } from './config.js';
import { logger } from './logger.js';
import { workerActiveJobs, workerJobDurationSeconds, workerJobsTotal } from './metrics.js';
import { startOpsServer } from './opsServer.js';

interface PlacementJobPayload {
  requestId?: string;
  driveId?: string;
  companyName?: string;
  roleTitle?: string;
  previousStatus?: string;
  newStatus?: string;
  applicationId?: string;
  studentName?: string;
  rollNumber?: string;
  previousStage?: string;
  newStage?: string;
}

let shuttingDown = false;

const prisma = new PrismaClient();
const workerRedis = new Redis(config.redisUrl, { maxRetriesPerRequest: null });
const emitterRedis = new Redis(config.redisUrl, { maxRetriesPerRequest: null });
const healthRedis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  connectTimeout: 2000,
});

for (const [name, client] of [
  ['worker', workerRedis],
  ['emitter', emitterRedis],
  ['health', healthRedis],
] as const) {
  client.on('error', (error: Error) => {
    logger.error({ redisClient: name, err: error.message }, 'Redis client error');
  });
}

const ioEmitter = new Emitter(emitterRedis);

function buildAuditSummary(jobName: string, data: PlacementJobPayload): string {
  switch (jobName) {
    case 'drive.created':
      return `New drive published: ${data.companyName ?? 'Company'} — ${data.roleTitle ?? 'Role'}`;
    case 'drive.status_changed':
      return `Drive ${data.companyName ?? data.driveId} moved from ${data.previousStatus} to ${data.newStatus}`;
    case 'application.submitted':
      return `Registration confirmed for ${data.studentName ?? 'Student'} (${data.rollNumber ?? 'N/A'})`;
    case 'application.stage_changed':
      return `${data.studentName ?? 'Candidate'} moved from ${data.previousStage} to ${data.newStage}`;
    default:
      return `Processed placement event: ${jobName}`;
  }
}

async function processJob(job: Job<PlacementJobPayload>): Promise<void> {
  const startedAt = process.hrtime.bigint();
  const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
  const jobLogger = logger.child({ requestId, jobId: job.id, jobName: job.name });

  workerActiveJobs.inc();
  try {
    const summary = buildAuditSummary(job.name, job.data);
    const auditEvent = await prisma.auditEvent.create({
      data: {
        driveId: job.data.driveId ?? null,
        eventType: job.name,
        summary,
        requestId,
        sourceService: config.workerId,
      },
    });

    ioEmitter.emit('worker:event', {
      auditEvent,
      jobId: String(job.id ?? ''),
      requestId,
      processedBy: config.workerId,
      emittedAt: new Date().toISOString(),
    });

    const elapsedSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
    workerJobsTotal.inc({ job_name: job.name, status: 'completed' });
    workerJobDurationSeconds.observe({ job_name: job.name }, elapsedSeconds);

    jobLogger.info(
      { auditEventId: auditEvent.id, durationMs: Math.round(elapsedSeconds * 1000 * 100) / 100 },
      'Placement job processed and broadcasted',
    );
  } catch (error) {
    workerJobsTotal.inc({ job_name: job.name, status: 'failed' });
    jobLogger.error(
      { err: error instanceof Error ? error.message : String(error) },
      'Placement job failed',
    );
    throw error;
  } finally {
    workerActiveJobs.dec();
  }
}

const worker = new Worker<PlacementJobPayload>(config.queueName, processJob, {
  connection: workerRedis,
  concurrency: config.concurrency,
});

worker.on('ready', () => {
  logger.info({ queue: config.queueName, concurrency: config.concurrency }, 'BullMQ worker ready');
});

worker.on('failed', (job, error) => {
  logger.error(
    { jobId: job?.id, jobName: job?.name, requestId: job?.data?.requestId, err: error.message },
    'BullMQ job moved to failed state',
  );
});

const opsServer = startOpsServer({
  isShuttingDown: () => shuttingDown,
  checkDependencies: async () => {
    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
          timer.unref();
        }),
      ]);

    const [pgResult, redisResult] = await Promise.allSettled([
      withTimeout(prisma.$queryRaw`SELECT 1`, 2000),
      withTimeout(healthRedis.ping(), 2000),
    ]);
    return {
      postgres: pgResult.status === 'fulfilled' ? 'up' : 'down',
      redis: redisResult.status === 'fulfilled' && redisResult.value === 'PONG' ? 'up' : 'down',
    };
  },
});

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Worker graceful shutdown initiated');

  const forceExitTimer = setTimeout(() => {
    logger.error({ timeoutMs: config.shutdownTimeoutMs }, 'Worker forced exit after shutdown timeout');
    process.exit(1);
  }, config.shutdownTimeoutMs);
  forceExitTimer.unref();

  try {
    await worker.close();
    await new Promise<void>((resolve, reject) => {
      opsServer.close((err) => (err ? reject(err) : resolve()));
    });
    await Promise.allSettled([
      workerRedis.quit(),
      emitterRedis.quit(),
      healthRedis.quit(),
      prisma.$disconnect(),
    ]);
    clearTimeout(forceExitTimer);
    logger.info('Worker graceful shutdown complete');
    process.exit(0);
  } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : String(error) }, 'Worker shutdown error');
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
