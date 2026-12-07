import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import { config } from './config.js';

export const metricsRegistry = new Registry();

metricsRegistry.setDefaultLabels({
  service: 'api',
  replica: config.replicaId,
});

collectDefaultMetrics({ register: metricsRegistry });

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests processed by the API service',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metricsRegistry],
});

export const activeWebsocketConnections = new Gauge({
  name: 'websocket_active_connections',
  help: 'Number of active Socket.IO client connections on this API replica',
  registers: [metricsRegistry],
});

export const queueJobsEnqueuedTotal = new Counter({
  name: 'placement_jobs_enqueued_total',
  help: 'Total BullMQ jobs enqueued by the API service',
  labelNames: ['job_name'] as const,
  registers: [metricsRegistry],
});
