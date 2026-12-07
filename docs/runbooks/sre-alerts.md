# On-Call SRE Alert Runbooks

Mapped 1-to-1 to Prometheus alert rules in `infra/observability/alert-rules.yml`.

---

## `CampusApiReplicaDown` (`severity: critical`)
- **Trigger**: `up{job="campus-api"} == 0` for 30s.
- **Triage**:
  1. Check container/pod status: `docker ps -a | grep campus-api` or `kubectl -n campus-placement get pods -l app.kubernetes.io/component=api`.
  2. Inspect last 50 structured JSON logs for OOM (`exit 137`) or startup config errors.
  3. Verify `/healthz` vs `/readyz` on remaining healthy replicas.
- **Mitigation**: Restart failed replica or roll back latest Helm revision (`helm rollback campus-placement -n campus-placement`).

## `CampusWorkerDown` (`severity: critical`)
- **Trigger**: `up{job="campus-worker"} == 0` for 30s.
- **Triage**:
  1. Confirm Redis queue is buffering jobs safely: `redis-cli LLEN bull:placement-events:wait`.
  2. Inspect worker logs (`campus-worker`) and `/readyz` on port `4002`.
- **Mitigation**: Restore worker process; verify waiting queue drains to `0` and `audit_events` resumes writing.

## `CampusApiHigh5xxErrorRate` (`severity: critical`)
- **Trigger**: HTTP 5xx ratio > 2% over 5m for 2m.
- **Triage**:
  1. Filter NGINX JSON logs for `"status":5` and capture `request_id` + `upstream_addr`.
  2. Trace `request_id` in API logs to isolate PostgreSQL, Redis, or unhandled application exceptions.
  3. Check `/readyz` across all replicas to detect partial network/NetworkPolicy isolation.
- **Mitigation**: Remove unhealthy replica or restore DB/Redis connectivity; verify 5xx ratio drops below 1%.

## `CampusApiHighP95Latency` (`severity: warning`)
- **Trigger**: P95 latency > 500ms over 5m for 2m.
- **Triage**:
  1. Check Grafana **HTTP Latency Quantiles** and **HTTP Request Rate by API Replica**.
  2. Verify HPA scaling status (`kubectl -n campus-placement get hpa`).
  3. Inspect PostgreSQL slow queries and connection saturation.
- **Mitigation**: Scale API replicas or adjust NGINX burst limits; optimize offending query if DB-bound.

## `CampusWorkerJobFailures` (`severity: warning`)
- **Trigger**: `rate(worker_jobs_processed_total{status="failed"}[5m]) > 0` for 1m.
- **Triage**: Filter worker JSON logs for `"msg":"Placement job failed"` and inspect `jobId`, `jobName`, and `requestId`.
- **Mitigation**: Fix transient DB/Redis error; BullMQ automatically retries up to 3 attempts with exponential backoff.

## `CampusNodeHighEventLoopLag` (`severity: warning`)
- **Trigger**: `nodejs_eventloop_lag_p99_seconds > 0.25` for 2m.
- **Triage**: Check CPU throttling (`container_cpu_cfs_throttled_periods_total`) and memory RSS in Grafana.
- **Mitigation**: Increase CPU limit / trigger horizontal scale-out; audit for synchronous blocking code.
