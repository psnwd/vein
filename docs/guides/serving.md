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
`pkg/http`); `run_h2` accepts concurrent HTTP/2 prior-knowledge connections and multiplexed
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
let tls_server = fork { vein.run_tls(move tls_engine, "127.0.0.1:8443", tls_cfg) }
vein.run_on_signals(move e, "127.0.0.1:8080")?
```

The new handle gets its own copies of routes, middleware, config, catchers, lifecycle hooks,
fairings and sentinels, and shares the state store, shutdown flag, telemetry state and cron
state with the original. A shutdown request through either handle drains both servers, and
state written by a handler on one listener is visible to handlers on the other. Each handle is
linear and must be consumed by its own `run*` call (or `e.close()`).

## OpenAPI and JSON Schema export

`Engine.openapi()` (default title `Vein API`, version `1.0.0`) and
`Engine.openapi_with(title, version)` return an OpenAPI 3.0 JSON document built from the route
table and registered schemas:

```blood
e.schema<NewUser>("NewUser")        // components.schemas.NewUser from @derive(vein.Validate)
let doc: str = e.openapi_with("Users API", "1.2.0")
```

Each route contributes a path (Vein `:id` and `*rest` parameters become `{id}` and `{rest}`),
an operation with `operationId` (the route name, or a generated `method_path` id), `summary`
from `Engine.describe_route`, path `parameters` (`u64`/`uint`/`int` constraints map to
`integer`, `uuid` to `string`/`uuid`, `re:...` to `string` with `pattern`, others to `string`)
and a default `200` response. `Engine.schema<T>("Name")` stores `vein.json_schema_of<T>()`
under `components.schemas.Name`; `Engine.schema_json("Name")` reads it back. The same JSON
Schema is available directly as `vein.json_schema_of<T>()` for request/response documentation.
`vein.openapi_path("/users/:id<u64>")` exposes the path conversion helper.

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
