import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.TARGET_URL || 'http://host.docker.internal:8080';
const writesSucceeded = new Counter('placement_writes_succeeded');

export const options = {
  stages: [
    { duration: '20s', target: 15 },
    { duration: '50s', target: 45 },
    { duration: '30s', target: 60 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  const reqId = `k6-vu${__VU}-iter${__ITER}-${Date.now()}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-Request-ID': reqId,
  };

  const drivesRes = http.get(`${BASE_URL}/api/v1/drives`, { headers });
  check(drivesRes, {
    'GET /drives status 200': (r) => r.status === 200,
    'X-Request-ID echoed': (r) => r.headers['X-Request-Id'] === reqId || r.headers['x-request-id'] === reqId,
  });

  const statsRes = http.get(`${BASE_URL}/api/v1/stats`, { headers });
  check(statsRes, {
    'GET /stats status 200': (r) => r.status === 200,
  });

  // Perform periodic write + BullMQ enqueue (~10% of iterations)
  if (__ITER % 10 === 0) {
    const payload = JSON.stringify({
      companyName: `LoadTest Corp ${__VU}-${__ITER}`,
      roleTitle: 'SRE Intern',
      packageLpa: 14.5,
      location: 'Bengaluru',
      driveDate: '2026-11-15T09:00:00Z',
      minCgpa: 7.0,
      maxSeats: 30,
      status: 'OPEN',
    });
    const postRes = http.post(`${BASE_URL}/api/v1/drives`, payload, { headers });
    if (check(postRes, { 'POST /drives status 201': (r) => r.status === 201 })) {
      writesSucceeded.add(1);
    }
  }

  sleep(0.2);
}
