# TODO later — blocked outside vein

These capabilities need changes in `pkg/http`, `pkg/tls`/`pkg/quic`, the Blood compiler/runtime,
or a language feature that vein cannot supply from inside the package.

## Async / resumable handler execution
Blood has no `async`/`await`; `pkg/http`'s `App` and `Exchange` layers deliver one synchronous
handler call per request on the reactor thread, so handlers cannot yield mid-request, await I/O,
or be preempted by a deadline. Timeouts are cooperative (`Context.timeout_remaining_ms`);
background work uses structured tasks (`fork`, `std.tasks`) and streaming routes
(`Engine.route_stream`, SSE, WebSocket).
Needs: a handler/`Outcome` contract in `pkg/http` that can return Pending + interest and resume
on the reactor, plus deadline/cancellation state owned by the connection.

## Socket-level streaming request bodies
`pkg/http` 0.0.23 still buffers the whole request body before `Exchange.handle` and before
`H2Socket` emits a buffered `Message` (`BodyPlan.Spool` / `CompletedBody.Spooled` are reserved).
`Context.save_uploads` streams multipart file parts from that buffer to disk in 64 KiB chunks
(temp file + atomic rename) without extra whole-file copies, but the raw socket cannot feed
handlers incrementally yet.
Needs: `pkg/http` spool/streaming body lane (and an incremental handler body API).

## Tower-style generic layers
Blood has no trait objects, and stored closures cannot capture state or declare `needs`.
Middleware remains the `fn(mut Context)` chain plus `Engine` config structs; service-level
extension uses Blood's `service` / `layer` mechanism (`VeinApp`, `VeinExchange`), and request
extensibility uses the generic extractor traits (`FromRequestParts` / `FromRequest`).
Needs: trait objects or a comparable existential/erased-callable mechanism, plus capturing
stored closures, to build a type-erased generic layer registry.

## Services (`needs`) in handlers, middleware, extractors and hooks
Handlers, middleware, extractors, catchers and lifecycle hooks are stored as plain `fn` values.
`fn` values cannot capture an environment or declare `needs` / `fails`, so code running inside
them cannot call `sql.Db`, `http.Client`, `std.sys.Random`, `std.sys.Fs`, `std.sys.Clock` (beyond
the sampled `c.now_unix*()`), custom services or any other effectful API. This is a Blood
language/effect-system limit; vein cannot change the `fn(mut Context)` handler contract alone.
What vein now bridges from engine state (see `README.md`, `core/runtime.blood`):
- randomness: `Engine.seed_entropy()` in `main` (inside `provide { std.sys.Host }`) plus
  `Context.random_bytes` / `random_hex` / `random_u64` (BLAKE3 counter mode);
- persistence: `Engine.set_store_file` / `store_set_autosave`, snapshots, key iteration/clear;
- SSE and WebSocket fan-out: `Context.publish_event`, `Context.ws_broadcast`,
  `WsConn.subscribe` / `broadcast`;
- background work: `Context.enqueue_job` and `Engine.job_queue` (`JobQueue.pop/retry/push/clear`)
  drained by the tick hook or a forked task in `main`, where services are in scope.
Still blocked: arbitrary per-request SQL queries, outbound HTTP, file I/O, mail/webhook clients
and typed non-JSON state from handlers. Needs: `fn` values that carry an effect row or ambient
services, capturing closures for handlers/routes, or an engine-managed typed service registry
(Axum `State<T>`-like) reachable under Blood's effect system. Capturing closures would also let
handlers keep per-app state without JSON store slots, and would make the job worker expressible
from a route rather than only from `main`.

## Panic / trap recovery and in-process load shedding
Blood runtime traps are fatal and uncatchable (no `catch_unwind` equivalent), and the
single-threaded reactor runs one synchronous handler at a time, so there is no concurrent
in-flight set to shed against. Connection admission is bounded by `ServerConfig.max_conns` /
`queue_at_cap`; `pkg/http` offload lanes (`OffloadGate`, `WorkerPool`) handle worker overload
for spooled/worker work.
Needs: recoverable traps in the runtime (or an isolate/worker process model) and a concurrent
handler execution model for load shedding.

## Unix-domain `Engine.run_unix` on this Windows compiler
`Engine.run_unix*` wraps `pkg/http`'s `BoundServer.bind_unix` + `run_unix*`. On Linux/macOS it
serves normally; on the Windows Blood 0.0.23 compiler, lowering a caller that reaches
`run_unix` hits `pkg/http`'s `serve_exchange_uring_core` BIR `UseUninit` lowering failure (the
same issue already documented for `http.serve_exchange`).
Needs: compiler fix for the io_uring lowering (or `pkg/http` split so the Poll-only path does
not lower the io_uring core on Windows).

## Remaining protocol/ecosystem pieces not yet wired
- HTTP/3 over QUIC (`pkg/quic` / `pkg/http.h3` are early) and HTTP/2 WebSocket/CONNECT
  tunneling, SSE/WebSocket streaming upgrades over HTTP/2 (HTTP/2 cleartext and TLS ALPN h2
  both serve concurrent established connections); TLS handshakes still serialize on the accept
  path.
- mTLS client-certificate identity / peer `ConnectInfo` (buffered `pkg/http` requests carry no
  peer address; `client_ip`/`real_client_ip` are header-derived).
- Rocket-style route ranking/forwarding: vein delegates matching to `pkg/http`'s router (method
  + pattern), so explicit rank attributes / guard-forwarding to lower-ranked routes need router
  support outside this package.
- Non-JSON typed managed state (Blood has no type erasure; `Engine.manage`/`Context.managed`
  are JSON-backed).
- Database pools and third-party template-engine contribs (vein ships its own template engine;
  no sqlx/Tera/Handlebars-style crates in this package).
