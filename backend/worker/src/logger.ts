import { pino } from 'pino';
import { config } from './config.js';

export const logger = pino({
  level: config.logLevel,
  base: {
    service: 'worker',
    workerId: config.workerId,
    env: config.nodeEnv,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
