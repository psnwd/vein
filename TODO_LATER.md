# Upstream dependencies and known limitations

Vein's worker execution lane has three limitations that live in Blood or `pkg/http` rather than
ordinary framework code:

- **P0, handler shareability**: Blood rejects function values as `Portable + Shareable` service
  state, so existing `fn(mut Context)` handlers and middleware cannot be generically transferred
  to worker threads. Worker routes dispatch by route id to an application-provided
  `http.WorkerHandler`.
- **P1, worker observability**: worker queue depth, queue wait duration, saturation ratio,
  per-worker utilization and refusal counters are not exposed by `pkg/http`. Vein exposes the
  configured admission ceiling (`Engine.worker_pool_config().max_in_flight`) and worker limits.
- **P1, shutdown cancellation**: graceful shutdown waits for active worker handlers to return and
  cannot forcibly interrupt an indefinitely blocked operation. Use bounded operations and service
  timeouts in worker handlers.

See [`docs/guides/serving.md`](docs/guides/serving.md#worker-execution-limitations) for the full
matrix and workarounds.
