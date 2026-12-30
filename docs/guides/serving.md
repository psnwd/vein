# Serving, configuration and shutdown

```blood
vein.run(move e, ":8080")                  // all IPv4 interfaces (also "", "8080", "0.0.0.0:8080")
vein.run(move e, "127.0.0.1:8080")         // loopback only ("localhost:8080" also works)
vein.run_on_signals(move e, ":8080")       // + SIGINT/SIGTERM start a graceful drain
vein.run_with(move e, ":8080", tick)       // + tick hook every ServerConfig.tick_ms
vein.run_on_signals_with(move e, ":8080", tick)   // both
```

`run` / `e.run(addr)` need `std.sys.Net`, `std.sys.Poll`, `std.sys.Clock`, `std.sys.Stdio`, and
`std.sys.Fs` (provide `std.sys.Host` in `main`) and fail with `vein.Error` (`Error.BadAddr`,
`Error.RouteConflict`, `Error.ServeFailed`, `Error.SentinelFailed { name, message }`). The
`_on_signals` variants also need `std.sys.Signals` (also part of `std.sys.Host`) and watch
`SIGINT` + `SIGTERM`.
`Engine.run_exchange*` has the same four forms (`run_exchange`, `run_exchange_with`,
`run_exchange_on_signals`, `run_exchange_on_signals_with`) for SSE/WebSocket/streaming servers.
Exchange, TLS, Unix and HTTP/2 entry points also need a `tls.Tls` layer: provide `tls.Unaudited`
(unaudited pure-Blood TLS), `tls.awslc.Live` with `tls.awslc.Sys` for the native AWS-LC backend
(Blood 0.0.28), or `tls.Disabled` for plaintext-only services next to `Host`.
TLS server arguments are `tls.Server` handles created with
`tls.Tls.open_server(tls.ServerConfig { ... })` while `tls.Unaudited` (or another `tls.Tls`
layer) is in scope.
When providing services for `main`, `std.sys.Host` already bundles `Fs`, `Clock`, `Net`, `Env`,
`Random` and the other host services: do not also list `std.sys.MemFs()` (or `Fs`) next to it
(the compiler rejects the duplicate as `ambiguous_provider`). List only services `Host` does not
bundle (for example `http.SseHub.MemoryWithKey(...)`, `std.tasks.PoolTasks`) alongside `Host`.

Transport variants (`server/transport.blood`), all serving the same `VeinExchange` pipeline
(routing, middleware, extractors, catchers, uploads, SSE/WebSocket where the transport supports
them):

```blood
// TLS 1.3 HTTP/1.1 via BoundServer.run_tls / run_tls_on_signals (pkg/tls: pre-alpha, unaudited)
e.run_tls("127.0.0.1:8443", tls_server)?
vein.run_tls_on_signals(move e, "127.0.0.1:8443", move tls_server)?   // + SIGINT/SIGTERM drain

// Unix-domain stream socket via BoundServer.bind_unix / run_unix* (std.sys.Unix)
e.run_unix("/tmp/vein.sock")?
e.run_unix_on_signals("/tmp/vein.sock")?

// Cleartext HTTP/2 prior knowledge (h2c) via H2Socket; needs http.SseHub + std.tasks.Tasks
e.run_h2("127.0.0.1:8080")?
vein.live_serve_h2(build, |srv| ...)            // testkit helper (cancels the server task on return)

// HTTPS with TLS 1.3 + ALPN h2 via http.accept_tls + H2Socket (server requires ALPN ["h2"])
e.run_h2_tls("127.0.0.1:8443", tls_server)?
vein.live_serve_h2_tls(build, build_tls, |srv| ...)
```

They need `std.sys.Host` services plus an `http.SseHub` (`http.SseHub.None` works without SSE
routes). `run_tls*` serves HTTP/1.1 over TLS 1.3 (no WebSocket upgrade on that path, per
`pkg/http`; use `Engine.run_exchange_tls` / `vein.run_exchange_tls` for full exchange routes
including SSE and WebSocket upgrades over TLS); `run_h2` accepts concurrent HTTP/2 prior-knowledge connections and multiplexed
streams in a non-blocking accept/poll loop and dispatches each stream through
`http.call_exchange` (SSE/WebSocket upgrades are not negotiated on HTTP/2);
`run_h2_tls` negotiates ALPN `h2` with `http.accept_tls` (HTTP/1.1 negotiations are closed;
TLS handshakes run on the accept path and established connections are serviced concurrently in
the same poll loop). `run_tls_with` / `run_unix_with` (and `*_on_signals_with`) accept a plain
`fn(u64) -> http.TickAction` tick hook; all transport loops honor `Engine`'s `Shutdown` handle
(`e.shutdown_handle()` / `Context.request_shutdown()`), `SIGINT`/`SIGTERM` where wired, and task
cancellation. `run_unix*` relies on `pkg/http`'s Unix accept loop; on this Windows compiler a
call to `run_unix` hits the same `pkg/http` `io_uring` BIR lowering issue noted for
`http.serve_exchange` (Linux/macOS targets are unaffected).

## Server configuration (`ServerConfig`)

`e.set_server_config(vein.ServerConfig { ... })` tunes the next `run*` call. Every field starts at
the `pkg/http` default; set only what you change (or spread `..vein.ServerConfig.default()`):

| Field | Default | Meaning |
|---|---|---|
| `max_conns` | `0` (1024) | Maximum simultaneous open connections |
| `drain_ms` | `5000` | How long in-flight replies and WebSocket sessions may finish after shutdown begins (`0` closes everything at once) |
| `tick_ms` | `None` | Tick-hook interval in ms (`None` or `Some(0)` = once per reactor wakeup) |
| `max_body` | `0` -> `Engine.set_max_body` -> 1 MiB | Largest accepted request body in bytes |
| `max_chunked_wire` | `0` | Max wire bytes for a chunked request body (`0` = `max_body * 2 + 65536`) |
| `idle_ms` | `60000` | How long a whole request may take to arrive, from connect / last answer |
| `read_progress_ms` | `0` | Max gap between arriving request chunks (`0` = off; clamped to `idle_ms`) |
| `write_ms` | `30000` | How long the peer may take to read a turn's answers |
| `linger_ms` | `2000` | How long a closing connection waits for the peer to close |
| `linger_max_bytes` | `0` | Max unread peer bytes drained while closing (`0` = unlimited) |
| `max_requests` | `0` | Max requests answered on one keep-alive connection (`0` = unlimited) |
| `queue_at_cap` | `false` | Pause accepting at `max_conns` instead of closing excess connections |

`e.server_config()` returns the stored config. `e.set_max_body(bytes)` still works and is used
when `ServerConfig.max_body` is `0`.

## Graceful shutdown

A running server drains instead of exiting abruptly when any of these happens:

- an external `Shutdown` handle requests it: `let stop = e.shutdown_handle()` before `run*`
  consumes the engine, then `Shutdown.request(stop)` from any thread/task. Hand out more handles
  with `Shutdown.share` and release each (including the original) with `Shutdown.release(move h)`;
- a handler calls `c.request_shutdown()` (the current response is still sent), e.g. a
  `POST /shutdown` route; `c.is_shutdown_requested()` and `e.is_shutdown_requested()` query it;
- the tick hook passed to `run_with` / `run_exchange_with` returns `http.TickAction.Stop`. The
  hook is called with monotonic milliseconds and may capture locals such as an atomic counter
  (`examples/stream/main.blood` uses it to publish an SSE tick every second);
- `SIGINT` or `SIGTERM` arrives on the `_on_signals` variants.

Drain stops accepting new connections, lets in-flight replies finish within `drain_ms` (marking
keep-alive responses `Connection: close`), closes SSE streams, and closes every WebSocket session
with `1001 going away` (a handshake that finishes after the drain began gets the close frame
without running its `Open` handler; sessions still open after `drain_ms` are force-closed). The
`run*` call then returns `Ok(())`; the engine and its shared store / shutdown flag are released.
While idle the loop sleeps at most ~50 ms at a time so an external `Shutdown` request is noticed
promptly; while WebSocket sessions are live it services them every few milliseconds.

Route-table errors (duplicate routes, ambiguous patterns, malformed patterns) surface when the
`VeinApp` layer compiles the router at startup: `run` returns `Error.RouteConflict`; in tests
the request returns status `500` with `TestResponse.error` set to the `RouteConflict` text.

## Startup sentinels

Sentinels are named preflight checks that run before a server binds its address:

```blood
fn check_database() -> Option<str> {
    if std.sys.Env.var("DATABASE_URL") is .None { .Some("DATABASE_URL is not set") } else { .None }
}

e.sentinel("database", check_database)
```

A check returns `.None` to pass or `.Some(message)` to fail. Sentinels run in registration
order; re-registering the same name replaces the check in place. `e.check_sentinels()` returns
the first failure as `Option<vein.SentinelFailure { name, message }>` (or `.None`), and
`e.sentinel_count()` reports how many are registered. Every `run*` variant (app, exchange, TLS,
Unix, HTTP/2) runs the checks before binding and fails with
`Error.SentinelFailed { name, message }` without starting the server. Checks are plain
`fn() -> Option<str>` values, so effectful checks that need services must run in `main` and
store their result before registration, or be called from a tick hook.

## Sharing one engine across listeners

`Engine.share(e)` creates a second linear `Engine` handle for the same application:

```blood
let tls_engine = vein.Engine.share(e)
let tls_task = fork { vein.run_tls(move tls_engine, "127.0.0.1:8443", tls_server) }
vein.run_on_signals(move e, "127.0.0.1:8080")?
```

The new handle gets its own copies of routes, middleware, config, catchers, lifecycle hooks,
fairings and sentinels, and shares the state store, shutdown flag, telemetry state and cron
state with the original. A shutdown request through either handle drains both servers, and
state written by a handler on one listener is visible to handlers on the other. Each handle is
linear and must be consumed by its own `run*` call (or `e.close()`).

## Multi-threaded serving (Exchange shards)

`run_exchange_threads*` serves one reactor chain per CPU core in a single process. A single
shared non-blocking listener is accepted by N independent `VeinExchange` shards scheduled on
`std.tasks.PoolTasks`; each shard owns its reactor, exchange session, WebSocket poller and, for
worker variants, its own `http.WorkerPool`. `threads == 0` selects `std.tasks.Tasks.width()`
(CPU parallelism, capped at 64).

Blood handlers are plain `fn(mut Context)` values and an `Engine` is neither `Portable` nor
`Shareable`, so a built `Engine` cannot be moved or borrowed into a worker thread. The threaded
API therefore takes a builder closure `(mut Engine) -> ()` instead of an `Engine` value:

```blood
pub fn main() -> u8 {
    provide {
        std.sys.Host,
        tls.Unaudited,
        std.tasks.PoolTasks,
        vein.SseHubThreaded(http.SseHubConfig {}),
    } {
        let cfg: SiteConfig = load_settings()
        let ws_cfg: vein.WebSocketConfig = vein.WebSocketConfig { ping_interval_ms: 30_000u64 }
        let ticks: std.sync.Atomic<u64> = std.sync.Atomic.new<u64>(0u64)
        let res: Result<(), vein.Error> = try vein.run_exchange_threads_on_signals_with(
            |mut e: vein.Engine| -> () {
                configure_engine(mut e, cfg.clone())
                e.get("/healthz", health)
                e.sse("/events/:room", sse_events)          // needs a multi-reactor SSE hub
                e.websocket("/ws/:room", ws_chat)
                e.set_websocket_config(ws_cfg)
                e.set_server_config(vein.ServerConfig { drain_ms: 5_000u64 })
                e.set_worker_pool(vein.WorkerPoolConfig {   // worker variants only
                    workers: 2u64,
                    max_in_flight: 32u64,
                })
            },
            "0.0.0.0:8080",
            0u64,                                           // 0 = CPU count
            |_ms: u64, _jobs: vein.JobQueue| -> http.TickAction {  // optional tick hook
                let _n: u64 = ticks.fetch_add(1u64, std.sync.Ordering.AcqRel) + 1u64
                http.TickAction.Continue
            },
        )
        let _ticks: u64 = std.sync.Atomic.into_inner<u64>(move ticks)
        match res {
            .Ok(_) => 0,
            .Err(err) => { std.sys.Stdio.eprintln("$err"); 1 },
        }
    }
}
```

Entry points (top-level in `vein`; `Engine` has no threaded method forms):

| Function | Tick hook | Signals | Worker pools |
|---|---|---|---|
| `run_exchange_threads(build, addr, threads)` | no | no | no |
| `run_exchange_threads_with(build, addr, threads, tick)` | yes | no | no |
| `run_exchange_threads_on_signals(build, addr, threads)` | no | SIGINT/SIGTERM | no |
| `run_exchange_threads_on_signals_with(build, addr, threads, tick)` | yes | SIGINT/SIGTERM | no |
| `run_exchange_workers_threads` / `_with` / `_on_signals` / `_on_signals_with` | as above | as above | one `http.WorkerPool` per shard |
| `run_exchange_tls_threads(build, addr, threads, tls_server)` and `_with` / `_on_signals` / `_on_signals_with` | as above | as above | no |
| `run_exchange_tls_workers_threads` / `_with` / `_on_signals` / `_on_signals_with` | as above | as above | one `http.WorkerPool` per shard |

They need the Exchange services from `std.sys.Host`, `std.tasks.PoolTasks` (or another
concurrent `std.tasks.Tasks` layer), an `http.SseHub`, and `http.WorkerHandler` for the worker
variants. Provide `vein.SseHubThreaded(http.SseHubConfig {})` (from `server/sse_threaded.blood`)
whenever SSE routes exist. A single-reactor hub such as `http.SseHub.Memory` or
`http.SseHub.MemoryWithKey` fails closed (`Error.ServeFailed`) for SSE routes on more than one
shard; `http.SseHub.None` is fine when the app has no SSE routes.

For TLS 1.3, the matching `vein.run_exchange_tls_threads(build, addr, threads, tls_server)`,
`_with`, `_on_signals`, `_on_signals_with` and `run_exchange_tls_workers_threads*` entry points
run `threads` TLS front-proxy shards plus `threads` internal Exchange shards over the same shared
store, shutdown flag, cron state and partitioned WebSocket Hub. The TLS front shards share one
configured `tls.Server` (closed when the run exits), accept on one external listener, and
forward decrypted plaintext to a shared internal loopback listener. They need the same services
as the cleartext threaded entry points plus `std.sys.Random`; provide `std.sys.Host` (which
includes it). The single-reactor `Engine.run_exchange_tls` / `vein.run_exchange_tls` remain
available.

How the builder and shared state work:

- The runner creates one shared state set (state store, shutdown flag, telemetry, cron state
  and the `vein.ws.Hub`) and calls `build` once on a lifecycle `Engine` in the supervisor
  (options, sentinels, store load, startup hooks) and once per shard on that shard's task.
  Register routes, middleware, config, templates, cron jobs and server/WebSocket tuning inside
  the builder; the same closure body must run identically on every call. Each shard gets its
  own config map, templates and route table from the builder.
- Startup hooks, store load/flush and shutdown hooks run once for the server, not once per
  shard (`VeinExchange` skips them for shard engines). Builder code that mutates the shared
  store (for example demo seeding) must therefore be idempotent, or run in a startup hook.
- Captured values are used from the supervisor and shard tasks. Prefer plain `Copy` settings
  (for example `WebSocketConfig`, `ServerConfig`, `WorkerPoolConfig`, cloned strings) and
  atomics such as `std.sync.Atomic`; create per-shard resources inside the builder. Avoid
  capturing linear handles (`Shutdown`, `EventPublisher`, `std.sync.Shared` handles) in the
  builder or tick closure.
- `Engine.websocket_config()` / `Engine.set_websocket_config(cfg)` carry a loader Engine's
  WebSocket tuning (`WebSocketConfig`) into each shard; `Engine.server_config()` /
  `Engine.worker_pool_config()` expose the other tuning structs.
- Responses and HTTP state are shard-local except for the shared store: a value written by any
  handler with `c.store_set` / `Store` helpers is visible to every shard. Because the store is
  mutex-guarded, read-heavy handlers that load many keys should use `Context.store_get_many`
  (one lock per small batch, JSON decoding outside the lock) instead of calling `store_get` in
  a loop; `store_get`/`store_set` are atomic individually, but multi-call read-modify-write
  sequences need application-level coordination. Use `Context.store_incr_u64` /
  `Context.store_push_u64` for concurrent counters and id lists, `Context.store_set_raw` /
  `Context.store_get_raw` for cached response bodies or other opaque text,
  `Context.store_get_many_raw` for mixed raw batch reads, and
  `Context.write_store_prefixed` to serve a version-prefixed cached body directly from its slot.
  The request-id middleware uses a lock-free shared atomic counter, and the JWT middleware shares
  a bounded verified-token cache across shards.
- A `Shutdown` request (from a signal, `Context.request_shutdown()`, the external `Shutdown`
  handle, or a tick hook returning `http.TickAction.Stop`) drains every shard; the run call
  returns `Ok(())` after all shards and the ticker have stopped. The tick hook
  `|ms: u64, jobs: vein.JobQueue| -> http.TickAction` runs once per due interval on the
  supervisor task, not once per shard, and receives a `JobQueue` handle over the server's shared
  store (so it can drain `Context.enqueue_job` jobs with `vein.JobQueue.pop`, `retry`, `push`).
  The `_with` structured signatures declare this `|u64, vein.JobQueue|` callback type.
- Duplicate/ambiguous routes surface as `Error.RouteConflict` from shard compilation; sentinel
  failures return `Error.SentinelFailed` without serving; invalid worker-pool settings return
  `Error.ServeFailed` without leaving shard pools running.
- Cron jobs are stored per shard from the builder and share one schedule table, so each due job
  fires once across the server; register the same cron jobs in the same order on every build.
- **SSE:** `vein.SseHubThreaded` tags subscriptions by the owning shard thread, fans
  `vein.publish` / `Context.publish_event` / `EventPublisher.publish` out into per-shard pending
  queues and wakes each owner reactor. Subscribers on every shard receive frames; the event id
  and `Last-Event-ID` replay log live in the shared store.
- **WebSocket:** the route `vein.ws.Hub` is shared, so `hub_*` rooms, pub/sub topics, presence,
  recovery sessions and `ClusterNode` federation span shards. For multi-process federation,
  call `e.set_websocket_cluster(bind_port, vein.ws.ClusterConfig { node_id, auth_token, reconnect_ms, ... }, peers)`
  from the builder (use `vein.ws.ClusterNode` peer `(addr_bits, port)` tuples): the supervisor
  thread binds the cluster listener on loopback, dials each peer and polls the node alongside
  the shards, so local broadcasts/publishes cross to peer processes and remote events apply once
  to local connections. Both the cleartext and `run_exchange_tls_threads*` runners poll this
  supervisor cluster node. The Hub is partitioned into
  `vein.ws.HUB_PARTITIONS` (16) independent locks: connections live in id-selected partitions,
  rooms/topics/presence/sessions in hash-owned partitions, and publishes snapshot targets before
  fanning out to recipient partitions without holding two locks. Shards register reactor wakers
  with the Hub so cross-shard deliveries wake promptly. Legacy `WsConn.subscribe` /
  `WsConn.unsubscribe` also mirror the subscription through the shared Hub under a reserved
  internal topic prefix, so `WsConn.broadcast` / `Context.ws_broadcast` reach subscribed sessions
  on every shard.
- **Worker variants:** each shard creates its own bounded `http.WorkerPool` and claims the
  worker lane; total worker carriers are `threads * WorkerPoolConfig.workers`, so size pools
  with the shard count in mind. Admission, `503` + `Retry-After`, response/request caps and drain
  semantics are the same as the single-reactor worker path. For blocking handlers (database
  queries, file or network I/O), worker tasks and reactor shards share the same `PoolTasks`
  carrier budget: too many workers per shard multiply across shards, crowd reactors and can
  reduce both HTTP and WebSocket throughput under mixed load. Tune the product
  `threads * workers` against the carrier limit and keep headroom for reactors; a modest shard
  count with several workers per pool often beats many shards with one or two workers each.
  Admission is per shard as well (`threads * max_in_flight` total).
- **Connection caps on a shared listener:** when more than one shard shares the listener,
  Vein forces `Config.queue_at_cap` so a full shard pauses its own listener registration
  instead of accepting and immediately closing new connections. Waiting connections remain in
  the OS backlog for shards with spare capacity. Threaded listeners use a 32,768 backlog.
  `max_conns` is the cap for each shard's pre-upgrade HTTP connections; upgraded WebSocket
  sessions leave the reactor slab. On Windows, unpaced connection floods can still overflow
  loopback/AFD acceptance; pace large batches or use a front proxy.
- **Supervisor heap trimming:** `Engine.set_heap_trim_interval(ms)` calls best-effort
  `std.mem.trim_heap()` on the supervisor task at that interval (`0` disables). It runs outside
  reactors. Whether the OS allocator returns retained pages is platform/allocator dependent
  (Windows `HeapCompact` did not reduce Blood runtime RSS in local testing).
- **Transport limits:** `run_exchange_tls` (single-reactor TLS termination), `run_tls`,
  `run_unix`, `run_h2`, `run_h2_tls` and the buffered `run*` family remain single-reactor. Use
  `run_exchange_threads*` for cleartext HTTP, SSE and WebSocket routes, `run_exchange_tls_threads*`
  for sharded TLS routes, or put a TLS proxy in front of a threaded server.

## Worker routes (OS-thread offload)

`Engine.run_exchange_workers*` adds an `http.WorkerPool` to an Exchange server so selected
routes can run on Blood worker threads (`std.tasks.PoolTasks`) while normal routes, SSE and
WebSocket sessions stay on the reactor. Register worker routes with the same route builder as
normal routes (`get_worker`, `post_worker`, `put_worker`, `patch_worker`, `delete_worker`,
and the matching `*_worker_named` variants including `put_worker_named`, `patch_worker_named`,
`head_worker`, `any_worker`, `worker_route`, and their `*_named` forms):

```blood
pub fn report_inline(mut c: vein.Context) { c.string(200u16, "inline fallback") }

// Blood 0.0.24: the application supplies the worker handler layer.
pub layer ReportsWorker: http.WorkerHandler needs { std.sys.Clock } {
    fn handle(meta: http.RequestMeta, mut req: http.Request, _body: http.CompletedBody) -> http.Outcome {
        if meta.route_id == 0u32 {                  // route id from Engine.worker_routes(e)
            let id: str = req.param(0u64) ?? ""
            let r: http.Response = http.Response.text(200u16, "report:$id")
            http.Outcome.Reply(http.Response.with_header(move r, "X-Worker", "1"))
        } else {
            http.Outcome.Reply(http.Response.text(404u16, "no worker route"))
        }
    }
}

let e = vein.new()
e.get_worker_named("report_get", "/reports/:id", report_inline)
e.set_worker_pool(vein.WorkerPoolConfig {
    workers: 4u64,
    max_in_flight: 64u64,
    retry_after_secs: Option.Some(1u64),
})
provide {
    std.sys.Host,
    tls.Unaudited,
    http.SseHub.Memory(http.SseHubConfig {}),
    std.tasks.PoolTasks,
    ReportsWorker,
} {
    vein.run_exchange_workers_on_signals(move e, ":8080")?
}
```

Worker routes reuse Vein's route table: path params, host/constraint matching (`:id<int>`),
route names, metadata helpers, OpenAPI export (with `"x-vein-execution":"worker"` on the
operation) and `Engine.route_list` all work as usual. Matching and host/constraint checks stay in
Vein; the route is offloaded only after `VeinExchange.check_head` accepts it (a constraint
mismatch answers `404` before the body is read). Worker routes dispatch by stable route id
(`meta.route_id`), not by re-matching raw URLs; `Engine.worker_routes(e)` returns
`WorkerRouteInfo { id, name, method, path, summary, params }` and
`Engine.worker_route_id(e, name)` looks one up by name.

Execution and ownership rules:

- `run_exchange_workers`, `_with`, `_on_signals`, `_on_signals_with` (and top-level
  `vein.run_exchange_workers*`) create one `http.WorkerPool` for that Exchange reactor and
  provide `http.WorkerLane.FromPool(pool)`. One pool belongs to one reactor; do not share it
  across reactors. `vein.live_serve_exchange_workers(build, body)` starts the same path in
  tests.
- Without a worker lane (`Engine.run_exchange*`), worker routes run their registered handler
  inline on the reactor. Buffered `Engine.run*` / `VeinApp` servers always run them inline;
  the worker flag only affects Exchange worker servers.
- **Middleware and authorization:** Vein's middleware chain does not run on worker threads. The
  application `http.WorkerHandler` owns worker-side middleware, authentication and validation;
  `Engine.route_security` and related metadata describe the route but do not enforce it.
- `WorkerPoolConfig` fields: `workers` (`0` picks up to 4, capped by
  `http.WorkerPool.max_workers()`), `max_in_flight` (must be `>= 1`; admission cap for queued
  plus running worker requests), `retry_after_secs` (`Retry-After` seconds on `503` overload
  replies), `max_response_bytes` (`0` uses pkg/http's default) and `max_request_bytes`
  (`None` inherits the server body limit, `Some(n)` passes a tighter cap to
  `http.BodyPlan.Worker`; oversized bodies get `413`).
- When `max_in_flight` is saturated, Exchange answers `503 Service Unavailable` with
  `Retry-After` where configured, through the normal Exchange reply path; the reactor keeps
  serving other connections. A worker handler returning a `500` reply does not affect the reactor
  or other worker requests.
- Graceful shutdown waits for in-flight worker replies to finish (new worker submissions during
  that window answer `503`), then drains the reactor; SSE/WebSocket routes remain reactor-only.
  A blocked worker handler can hold shutdown indefinitely; see
  [Worker execution limitations](#worker-execution-limitations).
- A `http.WorkerHandler` layer can declare `needs` for shareable services (for example `Clock`,
  database or HTTP client services), so worker handlers can perform effectful work. Blood
  0.0.24's shareable-layer rules still apply to its captured state.
- Run the pool under `std.tasks.Tasks` with enough carriers, normally `std.tasks.PoolTasks`
  (part of the `provide` set above). `WorkerPool.new` fails when `workers` exceeds the carrier
  cap, and `run_exchange_workers*` reports that as `Error.ServeFailed` without leaving workers
  running.

### Worker execution limitations

Three boundaries of the Phase 1 worker lane are upstream dependencies, not unfinished Vein
features that ordinary framework changes can close. They are kept separate because they affect
different parts of the execution model:

| Limitation | Impact on Vein | Current workaround |
|---|---|---|
| **Handler shareability** | Existing `fn(mut Context)` handlers and middleware cannot be generically transferred to worker threads under Blood 0.0.24's `Portable + Shareable` restrictions. | App-provided `http.WorkerHandler` with its own shareable dispatch and services. |
| **Worker observability** | Queue wait durations and saturation counters are unavailable. | Expose what is actually available: the admission-limit configuration via `Engine.worker_pool_config()`; `http.WorkerPool.in_flight()` is only reachable by an application that owns its own pool (for example a custom Exchange setup) and is an admitted in-flight count, not a queue depth or saturation metric. |
| **Shutdown cancellation** | An indefinitely blocked worker can prevent graceful shutdown from completing. | Require worker handlers to use bounded operations and timeouts where supported. |

**Handler shareability (upstream P0).** Vein's existing route handlers and middleware are plain
`fn(mut Context)` values stored in the route table. Blood 0.0.24 rejects function values as
`Portable + Shareable` service state (even inside `Mutex`), so a generic `VeinWorkerHandler` layer
cannot carry them to worker threads. Worker routes therefore dispatch by route id to an
application-provided `http.WorkerHandler` layer. Running ordinary Vein handler and middleware
chains on workers stays tracked in [TODO_LATER.md](../../../TODO_LATER.md) at the workspace root
as a Blood dependency.

**Worker observability (upstream P1).** Vein does not report queue depth, queue wait duration,
saturation ratio, per-worker utilization or refusal counters. Do not present
`WorkerPool.in_flight()` as any of those: it counts admitted jobs (queued, running, or awaiting
reactor drain), and the pool created by `run_exchange_workers*` is internal, so that count is not
exposed through Vein's run API. What is available today is the configured admission ceiling
(`Engine.worker_pool_config().max_in_flight`), the worker and body/response limits, and the
`503 Service Unavailable` + optional `Retry-After` overload reply. The missing measurements wait
on `pkg/http` / Blood worker-pool metrics.

**Shutdown cancellation (upstream P1).** Graceful shutdown waits for active worker handlers to
return and then closes the pool; it cannot forcibly interrupt an indefinitely blocked operation.
Timeouts and shutdown deadlines are not guaranteed cancellation: a framework-level timeout can
stop waiting for a reply, but it cannot terminate a blocked worker unless Blood provides a
cancellation mechanism. Require worker handlers to use bounded operations and their own service
timeouts where supported.

**Upstream roadmap.** P0: Blood shareable function values or a thread-safe handler abstraction
(unblocks generic Vein handler execution). P1: worker queue wait-time and saturation metrics.
P1: cooperative worker cancellation or interruptible shutdown. See
[TODO_LATER.md](../../../TODO_LATER.md) at the workspace root for the tracked dependency list.

## OpenAPI and JSON Schema export

`Engine.openapi()` (default title `Vein API`, version `1.0.0`) and
`Engine.openapi_with(title, version)` return an OpenAPI 3.0.3 JSON document built from the route
table and registered schemas. `Engine.openapi_31()` / `Engine.openapi_31_with(title, version)`
emit OpenAPI 3.1.0 with `jsonSchemaDialect` set to JSON Schema 2020-12, which matches the
nullable type arrays generated by `@derive(vein.Validate)`. The 3.0 exporter downgrades those
component schemas for OpenAPI 3.0 (nullable type arrays and nullable `anyOf`/`oneOf` wrappers
become `nullable: true`, `const` becomes a one-item `enum`, numeric `exclusiveMinimum` /
`exclusiveMaximum` become the 3.0 boolean form); `vein.openapi_30_schema(json)` exposes the
converter directly:

```blood
e.schema<NewUser>("NewUser")        // components.schemas.NewUser from @derive(vein.Validate)
let doc30: str = e.openapi_with("Users API", "1.2.0")
let doc31: str = e.openapi_31_with("Users API", "1.2.0")
e.route_request_schema_of<NewUser>("create_user", "NewUser")   // schema + route attachment
```

Each route contributes a path (Vein `:id` and `*rest` parameters become `{id}` and `{rest}`),
an operation with `operationId` (the route name, or a generated `method_path` id), `summary`
from `Engine.describe_route`, path `parameters` (`u64`/`uint`/`int` constraints map to
`integer`, `uuid` to `string`/`uuid`, `re:...` to `string` with `pattern`, others to `string`)
and a default `200` response. `Engine.schema<T>("Name")` stores `vein.json_schema_of<T>()`
under `components.schemas.Name`; `Engine.schema_json("Name")` reads it back. The same JSON
Schema is available directly as `vein.json_schema_of<T>()` for request/response documentation.
`vein.openapi_path("/users/:id<u64>")` exposes the path conversion helper. Worker routes
registered with `Engine.*_worker` add `"x-vein-execution":"worker"` to their operation.

Named routes accept extra documentation metadata:

```blood
e.post_named("create_user", "/users", create_user)
e.route_request_schema("create_user", "NewUser")
e.route_response_schema("create_user", "User")
e.route_tags("create_user", ["users"])
e.route_query_param("create_user", vein.OpenApiParam { name: "dry_run", ty: "boolean", description: "Validate only" })
e.route_header_param("create_user", vein.OpenApiParam { name: "X-Trace", ty: "uuid", required: true })
e.route_security("create_user", ["bearerAuth"])
e.openapi_security("bearerAuth", vein.OpenApiSecurityScheme { ty: "http", scheme: "bearer", bearer_format: "JWT" })
e.openapi_security("apiKeyAuth", vein.OpenApiSecurityScheme { ty: "apiKey", header_name: "X-API-Key" })
e.openapi_server("https://api.example.com", "Production")
e.openapi_tag("users", "User operations")
```

- `Engine.route_request_schema(name, schema)` and `Engine.route_response_schema(name, schema)`
  attach JSON request body and `200` response `$ref` schemas to routes named `name`.
- `Engine.route_tags(name, tags)` and `Engine.route_security(name, schemes)` set the operation
  tags and security requirement names (each scheme is emitted as `{"scheme":[]}`).
- `Engine.route_query_param(name, param)` and `Engine.route_header_param(name, param)` document
  query or header parameters; re-adding a parameter with the same name replaces it.
  `vein.OpenApiParam` has `name`, `ty` (`"string"`, `"integer"`, `"number"`, `"boolean"`,
  `"uuid"`, `"date"` or `"date-time"`, mapped to the matching schema type/format), `required`
  and `description`.
- `Engine.openapi_security(name, scheme)` registers an HTTP bearer/basic or header API-key
  scheme under `components.securitySchemes`; `Engine.openapi_security_json(name, json)` stores a
  raw scheme object (for example OAuth2 or OpenID Connect). All registered schemes are emitted,
  including ones not referenced by any route.
- `Engine.openapi_server(url, description = "")` adds a top-level `servers` entry and
  `Engine.openapi_tag(name, description = "")` registers a top-level tag description.

Parameters without a reference schema are emitted for every documented param. Nothing in the
metadata helpers changes routing or validation; they only feed the exported document.

### API versioning and contract checks

Version metadata is snapshotted into route config at registration time, so call
`Engine.version_headers()` and `Engine.require_api_version([...])` before registering routes:

```blood
e.version_headers()                      // adds X-API-Version / Deprecation / Sunset / Link
e.group_versioned("/v1", "1.0", |mut g| {
    g.get_named("list_users_v1", "/users", list_users)
})
e.route_deprecated("list_users_v1", "Wed, 31 Dec 2026 23:59:59 GMT", "https://api.example/v2/users")
```

- `Engine.api_version(version)` sets the version on routes registered afterwards;
  `Engine.route_api_version(name, version)` updates an existing named route.
- `Engine.require_api_version(versions, header_name = "X-API-Version", required = true)` rejects
  missing or unsupported request versions with `400` `{"error":"..."}`.
- `Engine.contract_snapshot()` serializes each route's method, path, version, request/response
  schemas, parameter signatures, security and deprecation to JSON. `Engine.check_contract(json)`
  returns `ContractCheck { compatible, changes }` and flags removed routes, changed schemas or
  security, removed parameters and newly required parameters. Component schemas are compared
  recursively and directionally: requests treat newly required fields and removed enum values
  as breaking while responses treat removed required fields, removed properties and added enum
  values as breaking. The diff also covers `$ref` changes, `oneOf`/`anyOf`/`allOf` branches,
  nullable/composite keywords, and skips `readOnly` properties for requests and `writeOnly`
  properties for responses. Added routes and optional parameters are compatible.
