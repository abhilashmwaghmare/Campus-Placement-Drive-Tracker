import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import type { Request, Response } from 'express';

// Provide isolated unit-test env before importing API middleware
process.env.DATABASE_URL = 'postgresql://unit:unit@localhost:5432/unit';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.LOG_LEVEL = 'fatal';

const { AppError, errorHandler, requestContextMiddleware } = await import('../src/middleware.js');

function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let jsonBody: unknown = null;
  const emitter = new EventEmitter();

  const res = Object.assign(emitter, {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
      return this;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      jsonBody = body;
      return this;
    },
  });

  return { res: res as unknown as Response, headers, getBody: () => jsonBody, getStatus: () => statusCode };
}

describe('API Middleware — X-Request-ID & Error Handling', () => {
  it('propagates incoming X-Request-ID header onto request and response', () => {
    const req = {
      method: 'GET',
      path: '/api/v1/drives',
      originalUrl: '/api/v1/drives',
      baseUrl: '',
      header: (name: string) => (name.toLowerCase() === 'x-request-id' ? 'trace-unit-123' : undefined),
    } as unknown as Request;

    const { res, headers } = createMockRes();
    let nextCalled = false;

    requestContextMiddleware(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(req.requestId, 'trace-unit-123');
    assert.equal(headers.get('x-request-id'), 'trace-unit-123');
    res.emit('finish');
  });

  it('generates UUID X-Request-ID when client omits header', () => {
    const req = {
      method: 'GET',
      path: '/healthz',
      originalUrl: '/healthz',
      baseUrl: '',
      header: () => undefined,
    } as unknown as Request;

    const { res, headers } = createMockRes();
    requestContextMiddleware(req, res, () => {});

    assert.match(req.requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(headers.get('x-request-id'), req.requestId);
    res.emit('finish');
  });

  it('formats AppError into standardized error envelope with requestId', () => {
    const req = { requestId: 'req-err-42' } as unknown as Request;
    const { res, getStatus, getBody } = createMockRes();

    errorHandler(new AppError(422, 'CGPA_BELOW_CUTOFF', 'CGPA below cutoff'), req, res, () => {});

    assert.equal(getStatus(), 422);
    assert.deepEqual(getBody(), {
      error: {
        code: 'CGPA_BELOW_CUTOFF',
        message: 'CGPA below cutoff',
        requestId: 'req-err-42',
      },
    });
  });
});
