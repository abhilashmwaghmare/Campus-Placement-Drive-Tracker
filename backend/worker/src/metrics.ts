import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import { config } from './config.js';

export const metricsRegistry = new Registry();

metricsRegistry.setDefaultLabels({
  service: 'worker',
  workerId: config.workerId,
});

collectDefaultMetrics({ register: metricsRegistry });

export const workerJobsTotal = new Counter({
  name: 'worker_jobs_processed_total',
  help: 'Total BullMQ jobs processed by the worker',
  labelNames: ['job_name', 'status'] as const,
  registers: [metricsRegistry],
});

export const workerJobDurationSeconds = new Histogram({
  name: 'worker_job_duration_seconds',
  help: 'BullMQ job processing latency in seconds',
  labelNames: ['job_name'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [metricsRegistry],
});

export const workerActiveJobs = new Gauge({
  name: 'worker_active_jobs',
  help: 'Number of BullMQ jobs currently executing',
  registers: [metricsRegistry],
});
