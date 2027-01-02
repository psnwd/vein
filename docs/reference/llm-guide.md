# Vein for LLMs and coding agents

This page is a practical guide for AI assistants working on a codebase that uses Vein. It is
short on purpose: read this first, then open the specific guide you need from
[`docs/README.md`](../README.md). For an installable agent skill, see
[`skills/SKILL.md`](../skills/SKILL.md). For a compact link index, see
[`llms.txt`](../../llms.txt).

## The 60 second version

Vein is an HTTP framework for Blood, built on `pkg/http`. One package, namespace `vein`.
You build an `Engine`, register routes and middleware, and serve it.

```blood
namespace hello

@derive(std.Json)
pub struct Pong { pub message: str }

pub fn ping(mut c: vein.Context) {
    c.json(200u16, Pong { message: "pong" })
}

pub fn main() -> u8 {
    let e = vein.default()
    e.get("/ping", ping)
    provide { std.sys.Host } {
        let result: Result<(), vein.Error> = try vein.run(move e, ":8080")
        match result {
            .Ok(_) => 0,
            .Err(err) => {
                std.sys.Stdio.eprintln("vein: $err")
                1
            },
        }
    }
}
```

Things worth knowing before you write code:

- Handlers are plain functions: `fn name(mut c: vein.Context)`. They return nothing. Write the
  response with `c.json`, `c.string`, `c.html`, `c.data`, or one of the other helpers.
- Middleware is the same signature. It calls `c.next()` to continue the chain, or aborts with
  `c.abort...` helpers.
- `@derive(std.Json)` gives you typed request and response bodies. `@derive(http.Query)` gives
  you query, form, uri and header structs. `@derive(vein.Form)` adds files, durations, custom
  converters and nested structs. `@derive(vein.Validate)` adds validation rules.
- Engine state is JSON. Use `c.store_set` / `c.store_get` for the shared store,
  `e.manage` / `c.managed` for typed values, and `c.set` / `c.get` for per-request keys.
- There is no `async`/`await` in Blood 0.0.30, and stored handlers cannot declare `needs`. Keep
  handlers synchronous and in-memory. Work that needs host services belongs in `main`, a
  middleware layer configured at startup, a tick hook, or a `fork` task in `main`.
- Serving entry points (`run_exchange*`, `run_tls*`, `run_unix*`, `run_h2*`, threaded runners)
  need a `tls.Tls` layer: provide `tls.Unaudited` (unaudited pure-Blood TLS),
  `tls.awslc.Live` with `tls.awslc.Sys` (native AWS-LC backend, Blood 0.0.30), or
  `tls.Disabled` for plaintext-only services in `main`/test scope. TLS server arguments are
  `tls.Server` handles created with `tls.Tls.open_server(tls.ServerConfig { ... })`. The JWT
  middleware uses the pure-Blood `crypto.Unaudited` layer internally because handler values
  cannot carry `needs`; application code can provide `crypto.awslc.Live` with `crypto.awslc.Sys`
  for native crypto.
- Serving ends gracefully on `c.request_shutdown()`, a `Shutdown` handle, a tick hook returning
  `http.TickAction.Stop`, or SIGINT/SIGTERM with `run_on_signals`.

## Adding Vein to a project

`vein` is a Blood package fetched from Git. Install the current release tag:

```sh
blood pkg add github:psnwd/vein@v0.2.3
blood pkg lock
```

To track unreleased `main` instead, use `blood pkg add github:psnwd/vein --branch main`. The
manifest it writes (or the equivalent by hand) looks like this; put `grants` in
`workspace.blood` when the project has a workspace:

```blood
Package {
    name: "my_app"
    deps: [
        Dep { name: "vein",
              source: .Git { url: "https://github.com/psnwd/vein.git", tag: "v0.2.3" },
              caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
    ]
    grants: [
        Grant { source: .Blood, via: ["vein", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { source: .Blood, via: ["vein", "otel"], caps: [.Clock, .Env, .Random] }
        Grant { source: .Blood, via: ["vein", "otel.http"], caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
        Grant { source: .Blood, via: ["vein", "otel.http", "log"], caps: [.Clock, .Env, .Fs, .Stdio] }
        Grant { source: .Blood, via: ["vein", "schedule"], caps: [.Clock] }
        Grant { source: .Blood, via: ["vein", "tls"], caps: [.Fs] }
        Grant { source: .Blood, via: ["vein", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

`vein` already depends on `http`, `toml`, `msgpack`, `regex`, `jwt`, `ratelimit`, `metrics`
and `otel`; you usually do not need to list those yourself unless your own code names their
types directly.

## Core pieces

| Piece | What it does | Start here |
|---|---|---|
| `Engine` | Routes, groups, middleware, catchers, config, state, lifecycle | `e.get`, `e.post`, `e.group`, `e.use`, `e.mount` |
| `Context` | Request data and response writing | `c.param`, `c.query`, `c.bind*`, `c.json` |
| Binding | JSON, form, multipart, XML, YAML, TOML, MessagePack, BSON, protobuf, plain, NDJSON | [binding.md](../guides/binding.md) |
| Extractors | Typed guards with rejections (`Json<T>`, `Query<T>`, `Validated<T>`, custom), `Option`/`Either`/tuples/`WithRejection`, metadata guards, `CookieJar` | [extractors.md](../guides/extractors.md) |
| Middleware | Logger, CORS, auth, JWT, API keys, CSRF, limits, rate limit, compression and request decompression, secure header policy, flash messages, metrics, tracing | [middleware.md](../guides/middleware.md) |
| State | Shared JSON store, managed state, extensions, jobs, persistence | [context.md](../guides/context.md) |
| Errors and lifecycle | Catchers, startup/shutdown hooks, named fairings, startup sentinels, TOML config, `VEIN_*` env | [errors-lifecycle-config.md](../guides/errors-lifecycle-config.md) |
| Serving | `run*`, TLS, Unix sockets, HTTP/2, `Engine.share`, `ServerConfig`, shutdown | [serving.md](../guides/serving.md) |
| Streaming | Chunked responses, SSE with replay, WebSockets, reverse proxy | [streaming.md](../guides/streaming.md) |
| Renderers | JSON variants, HTML, XML, YAML, TOML, CSV, MessagePack, templates | [templates-and-renderers.md](../guides/templates-and-renderers.md) |
| Sessions and cookies | Signed, encrypted and key-ring cookies, server-side sessions | [cookies-and-sessions.md](../guides/cookies-and-sessions.md) |
| Testing | In-memory requests and live loopback test helpers | [testing.md](../guides/testing.md) |

## Common tasks

### JSON endpoint with validation

```blood
@derive(std.Json, std.Eq, std.Show, http.Query, vein.Validate)
pub struct NewUser {
    @vein.Validate(required, min_len: 2, max_len: 40) pub name: str,
    @vein.Validate(required, min: 1, max: 120) pub age: u64 = 18u64,
}

fn create_user(mut c: vein.Context) {
    let .Some(user) = c.bind_validated<NewUser>() else { return }
    c.json(201u16, user)
}
```

`bind_validated` writes a `400` response and aborts when binding or validation fails.

### Reading a body in a custom handler

```blood
fn create(mut c: vein.Context) {
    let .Some(input) = c.extract_body<vein.Json<NewUser>>() else { return }
    // ... store input ...
    c.json(201u16, input.value)
}
```

`extract_body` rejects with `422` for validation failures (`Validated<T>`) and `400` for decode
failures. `c.try_extract` and `c.try_extract_body` return a `Result` if you want to handle the
rejection yourself.

### Auth middleware

```blood
let e = vein.default()
e.api_keys(["secret-one", "secret-two"])
e.jwt_hs256("my-secret", "issuer", "audience")
```

Available built-ins include `basic_auth`, `basic_accounts`, `api_keys`, `jwt_auth`/`jwt_hs256`,
`csrf`, `cors`/`cors_with`, `gzip`/`compress`, `request_decompression`, `body_limit`,
`timeout_ms`, `rate_limit`, `request_id`, `secure_headers`/`secure_headers_with`, `flash`,
`structured_logger`, `metrics` and `tracing`. Routes can also use the `BearerToken` and
`BasicCredentials` extractors directly. `Engine.compress` negotiates brotli, zstd, gzip and
deflate from `Accept-Encoding`; `Engine.request_decompression` decodes br, zstd, gzip or deflate
request bodies before handlers and binding read them. Other built-ins: `etag` / `etag_with`,
`last_modified` with `c.set_last_modified`, `cache_control` / `cache_policy` and
`response_cache` for response caching, `rate_limit_with` for API-key / user / session / route /
header buckets, `rate_limit_fixed` / `rate_limit_sliding` for window-based limits,
`rate_limit_shared` with `RateLimitBackend` for shareable fixed windows (or `RateLimitStore` with
`rate_limit_store_check` for atomic external stores),
`allowed_hosts` for Host allowlists, `maintenance` / `maintenance_with` for 503 mode, and
`structured_logger_with` for sampling and field redaction (`user`, `client_ip`, `user_agent`,
`path`, `request_id`). `e.auto_options()` adds automatic `OPTIONS` + `Allow` replies;
`e.openapi()` / `e.openapi_31()` and `e.schema<T>("Name")` export OpenAPI 3.0.3 or 3.1.0 /
JSON Schema, and `route_tags` / `route_security` / `route_query_param` / `route_header_param` /
`route_request_schema` / `route_response_schema` / `route_request_schema_of<T>` /
`route_response_schema_of<T>` / `openapi_security` / `openapi_server` / `openapi_tag` document
named routes. API versioning uses `api_version`, `group_versioned`, `version_headers`,
`require_api_version`, `route_deprecated`, `route_api_version`; `contract_snapshot` and
`check_contract` diff route contracts. Tracing adds `Context.trace_headers` /
`inject_trace_context` / `trace_start_child`, `Engine.flush_otlp`, and reliability helpers are
`RetryPolicy` and `CircuitBreaker`. Security policy CSP values replace `{nonce}` with
`c.csp_nonce()`; typed config reads use `c.config_u64`, `config_i64`, `config_f64` and
`config_bool`. Validation errors carry optional `code` / `expected` / `rule` metadata when the
struct uses `@vein.Validate(detailed)`, and `vein.ValidationMessages` localizes messages
(`en`, `fr`, `es`, `de`). Template filters include `date:"%Y-%m-%d"`, custom filters register
with `e.template_filter("name", fn(str, str) -> str)`, and templates support local macros
(`{{#macro name}}...{{/macro}}` plus `{{@name key=value}}`).

### File upload

```blood
fn upload(mut c: vein.Context) {
    let .Some(file) = c.form_file("avatar") else {
        c.string(400u16, "avatar is required")
        return
    }
    c.save_uploaded_file(move file, "uploads/avatar.png")
    c.string(201u16, "saved")
}
```

For larger or multi-file uploads, `c.save_uploads(config)` streams parts to a directory in
chunks. See [uploads-and-files.md](../guides/uploads-and-files.md).

### Server-sent events and WebSockets

Use the exchange server for SSE and WebSocket routes:

```blood
let e = vein.new()
e.sse("/events/:room", sse_handler)         // handler calls c.sse_topic("room/<name>")
e.websocket("/ws/:room", ws_handler)        // ws_handler is fn(mut ws: vein.WsConn)

provide {
    std.sys.Host,
    tls.Unaudited,
    http.SseHub.MemoryWithKey(std.crypto.SipKey.from_bytes([4u8; 16]), http.SseHubConfig {}),
} {
    vein.run_exchange_on_signals(move e, ":8080")?
}
```

Publish to SSE from anywhere with `vein.publish(topic, event, data)`. Inside a WebSocket
handler, check `ws.kind()` for `.Open`, `.Text`, `.Binary` or `.Close`. See
[streaming.md](../guides/streaming.md).

### Graceful shutdown and tick hooks

```blood
fn shutdown(mut c: vein.Context) {
    c.request_shutdown()
    c.string(200u16, "bye")
}

fn setup() -> vein.Engine {
    let e = vein.new()
    e.get("/shutdown", shutdown)
    e.set_server_config(vein.ServerConfig { tick_ms: Option.Some(1000u64), drain_ms: 2_000u64 })
    e
}
```

Then serve with `vein.run_on_signals_with(move e, port, tick_fn)`. The tick hook has type
`|u64| -> http.TickAction` and returns `http.TickAction.Stop` when it wants the server to
drain.

### Testing

In-memory tests drive the real router without sockets:

```blood
test "ping" {
    let e = vein.new()
    e.get("/ping", ping)
    provide { std.sys.Stdio.Null, std.sys.MemFs(), std.sys.Clock.Live, vein.VeinApp(move e) } {
        let r = vein.get("/ping")
        assert r.status == 200u16
        assert r.text() == "pong"
    }
}
```

For SSE, WebSockets, chunked bodies or anything that needs real sockets, use the live testkit:
`vein.live_serve`, `vein.live_serve_exchange`, `vein.live_get`, `vein.sse_open`, `vein.ws_dial`.
See [testing.md](../guides/testing.md) and `server/testkit.blood`.

## Gotchas

- **`Engine` is linear.** It must be consumed by `run*`, `VeinApp`, `VeinExchange`, or
  `e.close()`. Do not copy it around.
- **No `let mut`.** Blood locals are mutable by default. Write `let x = ...`, and pass `mut x`
  at call sites that need mutable borrows.
- **No closures in stored handlers.** Handlers and middleware are `fn` values, so they cannot
  capture locals. Inline closures passed to `run_with`, `live_serve`, etc. can capture.
- **`Shutdown` handles are linear.** Call `Shutdown.release(move handle)` when done. Use
  `Shutdown.share(handle)` to make another handle.
- **Handler code cannot call services.** A handler has no `needs` row, so it cannot call
  `sql.Db`, `http.Client`, filesystem APIs or randomness services directly. Vein provides
  bridges for common cases: `c.random_bytes`, `c.publish_event`, `c.enqueue_job`, `c.now_unix`,
  the shared store, and `Lifecycle`. Put other effectful work in `main`, a tick hook, or a
  worker task that drains `Engine.job_queue()`.
- **Validation is a separate derive.** Plain binding does not validate. Use
  `c.bind_validated<T>()`, `c.validate(value)`, or `vein.Validated<T>`. Alongside range, length,
  text and nested rules, fields accept Zod-style flags (`uuid`, `guid`, `hostname`, `http_url`,
  `ipv4`/`ipv6`/`ip`, `cidrv4`/`cidrv6`/`cidr`, `mac`, `base64`/`base64url`, `hex`, `e164`,
  `iso_date`/`iso_time`/`iso_datetime`, `credit_card`, `iban`, `jwt`, `hash`, `uppercase`,
  `lowercase`), numeric `multiple_of` and sign rules, collection `unique`, and `custom` for a
  newtype implementing `vein.FieldRule`. See [binding.md](../guides/binding.md).
- **`@derive(vein.Form)` nested structs need `@vein.Form(nested)`** (or `flat`). Other
  struct-typed fields are treated as scalar `FormValue` types. `@vein.Form(name: "...")` renames
  a field and `@vein.Form(skip)` skips a defaulted field. On the struct header,
  `@vein.Form(rename_all: "camelCase", strict)` renames every field and rejects unknown keys;
  on a `Vec<T>` field, `@vein.Form(collection_format: "csv")` (also `ssv`/`space`, `tsv`,
  `psv`/`pipe`, `multi`) reads several values from one key.
- **Extractor type arguments attach directly.** Write `c.extract<E>()` and
  `c.extract_body<E>()`, not Rust-style `<E>`. The same applies to `c.extension<T>(key)`.
- **Fairings and sentinels are hook registries, not async hooks.** `e.attach_fairing(
  vein.Fairing.new("name").with_request(h).with_response(h).with_catcher(h))` adds named
  synchronous hooks; `e.sentinel("name", check)` adds a preflight `fn() -> Option<str>` that
  aborts `run*` with `Error.SentinelFailed`. Request-body fairings (`on_data`) do not exist.
- **One engine can serve several listeners with `Engine.share(e)`.** It returns a second linear
  `Engine` sharing store, shutdown, telemetry and cron state; each handle must still be consumed
  by its own serve call.
- **No async handlers.** Keep handlers short and synchronous. For streaming, return chunks with
  `c.stream_from`, SSE, or a WebSocket.
- **`client_ip` is derived from headers.** Peer address (`ConnectInfo`) and mTLS identity are
  not exposed by the buffered `pkg/http` requests.
- **Some features are blocked outside this package.** That covers async resumable handlers,
  socket-level request streaming, generic composable layers, HTTP/3, mTLS peer info and route
  ranking/forwarding.

## Where to look in the code

- `core/engine.blood`: routes, groups, hooks, config on `Engine`.
- `core/context.blood`: request accessors, response helpers, store, keys.
- `core/extract.blood`: `FromRequestParts`, `FromRequest`, built-in extractors, `Rejection`.
- `core/catcher.blood`, `core/lifecycle.blood`, `core/session.blood`, `core/cookies.blood`,
  `core/cron.blood`, `core/runtime.blood`, `core/telemetry.blood`, `core/http_extra.blood`,
  `core/negotiate.blood`, `core/streaming.blood`, `core/routing.blood`, `core/extract_extra.blood`
  (composed extractors, metadata guards, `CookieJar`), `core/fairing.blood`, `core/sentinel.blood`,
  `core/flash.blood`, `core/negotiate_extra.blood` (language/charset negotiation).
- `binding/`: every decoder plus `form_mapping.blood`, `validate.blood`, `validate_formats.blood`
  (string format validators), `validate_schema.blood` (JSON Schema generation) and `jsonl.blood`.
- `middleware/`: each built-in has its own file (including `cache.blood`, `hosts.blood` and
  `maintenance.blood`).
- `render/`: renderers, formats and the template engine.
- `server/`: `app.blood` (`VeinApp`), `exchange.blood` (`VeinExchange`), `config.blood`
  (`ServerConfig`, `Shutdown`), `transport.blood` (TLS, Unix, HTTP/2), `proxy.blood`,
  `static_ext.blood` (static options, dynamic compression, SPA fallback, listings),
  `openapi.blood` (OpenAPI export) and `testkit.blood`.
- `websocket/`: connection handler API and the non-blocking driver.
- `examples/`: runnable apps. `examples/notes_api/` is the best reference for a
  production-shaped service.

## Checking your work

Run these from the `vein/` directory after changes:

```sh
blood check
blood test
blood lint
```

For a single file, `blood test tests/binding_codecs_tests.blood --timeout 30` is faster. Live
server tests use `@timeout(ms: 5000)` so a hang fails instead of blocking forever.
