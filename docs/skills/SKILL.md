---
name: vein
description: Build, extend, debug or review Blood HTTP services that use the Vein web framework. Use when a task mentions vein, an Engine with routes and handlers in .blood files, vein.Context, Blood package.blood dependencies on vein, or files under a vein project.
---

# Vein web framework skill

Vein is an HTTP framework for Blood, built on `pkg/http`. This skill gives an agent
the working knowledge needed to write or change Vein code without reading every guide first.

## First steps in a Vein project

1. Find the package manifest (`package.blood`). Confirm `vein` is in `deps` and the workspace
   grants cover `http`, `schedule`, `tls` and `tls.io`.
2. Read one existing route handler to match local style. Handlers are plain functions:
   `fn name(mut c: vein.Context)`.
3. Before finishing, run:
   ```sh
   blood check
   blood test
   blood lint
   ```
   Use `blood test <file> --timeout 30` while iterating.

## Rules that prevent most mistakes

- Handlers and middleware return `()` and write with `c.json`, `c.string`, `c.html`, `c.data`,
  `c.redirect`, `c.file`, etc. There is no response return value.
- Middleware calls `c.next()` to continue. Abort with `c.abort_with_status`, `c.abort_with_json`
  or `c.abort_with_error`.
- Blood has no `let mut`. Declare `let x = ...`; pass `mut x` at call sites that mutate.
- `Engine` is linear. Consume it with `run*`, `VeinApp` / `VeinExchange` layers, or `e.close()`. Do not store
  it in a struct or capture it in a closure unless that closure is passed straight into
  `run*`/`live_serve`.
- Stored handlers are `fn` values: they cannot capture locals and cannot declare `needs`. Keep
  handler bodies in memory. Put DB/HTTP-client/file/random work in `main`, a tick hook, or a
  `fork` task in `main`.
- `Shutdown` handles are linear. Release them with `Shutdown.release(move h)`.
- Validation is opt-in: derive `vein.Validate` and use `c.bind_validated<T>()`,
  `c.validate(value)` or `vein.Validated<T>`. Rules include `required`, `min`/`max`,
  `min_len`/`max_len`/`length`, `oneof`, `email`, `url`, `http_url`, `regex`, `prefix`,
  `suffix`, `contains`, Zod-style format flags (`uuid`, `uuid_version`, `guid`, `hostname`,
  `ipv4`, `ipv6`, `ip`, `cidrv4`, `cidrv6`, `cidr`, `mac`, `base64`, `base64url`, `hex`,
  `e164`, `iso_date`, `iso_time`, `iso_datetime`, `credit_card`, `iban`, `jwt`, `hash`,
  `xid`, `ksuid`, `iso_duration`, `uppercase`, `lowercase`), numeric `multiple_of`/`positive`/
  `nonnegative`/`negative`/`nonpositive`, `unique`, `eq_field`/`ne_field`, `nested`, `custom`
  (via `vein.FieldRule`) and `message`. Add `@vein.Validate(detailed)` on the struct header to
  include `code`/`expected`/`rule` in `FieldError` JSON; `vein.ValidationMessages` plus the
  `*_with_messages` bind/validate helpers localize error messages (`en`, `fr`, `es`, `de`).
- For `@derive(vein.Form)`, struct fields are scalars by default. Mark nested structs with
  `@vein.Form(nested)` or `@vein.Form(flat)`. Header `@vein.Form(rename_all: "...", strict)`
  renames fields and rejects unknown keys; `@vein.Form(collection_format: "csv")` (or `ssv`,
  `tsv`, `psv`, `multi`) splits repeated `Vec<T>` values; `@vein.Form(trim, lowercase,
  uppercase)` transforms text before parsing. `c.bind_form_mapped_validated<F>()` and
  `vein.ValidatedForm<F>` combine mapped form binding with `Validate` rules.
- Responses and caching: `c.cache_control(value)`, `e.cache_policy(CachePolicy { ... })`,
  `e.etag()` / `e.etag_with(weak)`, `e.last_modified()` with `c.set_last_modified(...)`,
  `c.enforce_if_match(etag)`, `e.response_cache(ttl_secs)` (bounded; Cookie, Authorization and
  `vein.CACHE_BYPASS_KEY` requests bypass, including `api_keys`), `c.csp_nonce()` for CSP `{nonce}`
  values, typed config readers `c.config_u64/i64/f64/bool`, and `e.rate_limit_fixed` /
  `e.rate_limit_sliding` window limiters. Templates support filters (`trim`, `upper`, `lower`,
  `default`, `join`, `length`, `reverse`, `date`), custom `e.template_filter` functions,
  `{{#with expr}}`, and local macros (`{{#macro name}}...{{/macro}}`, `{{@name key=value}}`).
- Live testing: `live_request_bytes`, `live_post_bytes`, `live_post_multipart`, and
  `vein.live_client(srv)` (cookie jar and redirect following). `e.openapi()` exports OpenAPI
  3.0.3 and `e.openapi_31()` exports OpenAPI 3.1.0 from route metadata (tags, security,
  query/header params, request/response schemas, servers, security schemes) plus
  `e.schema<T>("Name")` JSON Schemas; `route_request_schema_of<T>` / `route_response_schema_of<T>`
  register and attach schemas in one call.
- API contracts and versioning: `group_versioned`, `api_version`, `version_headers`,
  `require_api_version`, `route_deprecated`, `contract_snapshot` and `check_contract`.
- Reliability: `RetryPolicy` exponential backoff and shared `CircuitBreaker` handles; shareable
  fixed-window limits via `RateLimitBackend` + `Engine.rate_limit_shared`, or atomic external
  stores via `RateLimitStore.check_and_increment` + `rate_limit_store_check`; WebSocket
  namespace helpers `Hub.*_ns` and origin policy via `Engine.set_websocket_allowed_origins`
  (same-origin default; `["*"]` allows any browser origin).
- Contract checks are directional for requests vs responses and understand `$ref`, `oneOf`/
  `anyOf`/`allOf`, and `readOnly`/`writeOnly`; `Engine.openapi()` downgrades nullable schemas for
  OpenAPI 3.0.3 (prefer `Engine.openapi_31()` for full JSON Schema 2020-12).
- OpenTelemetry: `c.traceparent()` / `tracestate()` / `trace_headers()` /
  `inject_trace_context(...)`, child spans with `trace_start_child` / `trace_finish_child`, and
  `Engine.flush_otlp(exporter)` for OTLP/HTTP export.
- Type arguments attach directly: `c.extract<E>()`, `c.extract_body<E>()`, `c.extension<T>(key)`.
- `Engine.share(e)` returns a second linear `Engine` over the same state for another listener.
  Named fairings use `e.attach_fairing(vein.Fairing.new("name").with_request(h)...)`, and
  preflight checks use `e.sentinel("name", check)`.

## Quick reference

```blood
let e = vein.new()                 // no middleware
let e = vein.default()             // logger installed

e.get("/users/:id", handler)
e.post("/users", handler)
e.group("/api") { mut g =>
    g.use(vein.logger)
    g.get("/items", list_items)
}
e.mount("/admin", admin_engine)
e.no_route(not_found)
e.use(middleware_fn)
```

```blood
// Request
c.param("id")                  c.query("page")              c.query_or("page", "1")
c.get_header("Authorization")  c.header("Accept")           c.cookie("sid")
c.raw_data()                   c.body_str()                  c.method_name()
c.full_path()                  c.route_pattern()             c.client_ip()

// Response
c.json(200u16, value)          c.json_ok(value)              c.json_pretty(200u16, value)
c.string(200u16, "ok")         c.html(200u16, "<h1>hi</h1>")
c.data(200u16, "application/octet-stream", bytes)
c.redirect(302u16, "/login")   c.no_content()
c.file("public/a.txt")         c.file_attachment("report.pdf", "report.pdf")
c.set_cookie("sid", value, 3600u64)
```

```blood
// Binding
let .Some(v) = c.bind_json<Body>() else { return }
let .Some(v) = c.bind_query<Query>() else { return }
let .Some(v) = c.bind_form<Form>() else { return }
let .Some(v) = c.bind_validated<Input>() else { return }    // content-type dispatch + validate
let .Some(v) = c.extract_body<vein.Json<Input>>() else { return }
let .Some(v) = c.extract<vein.BearerToken>() else { return }
let .Some(v) = c.extract_body<vein.JsonLines<Input>>() else { return }
```

```blood
// State
c.store_set("key", value)          // JSON slot on the engine
let v = c.store_get<Value>("key")
c.managed<Value>("key")            // typed managed value
c.set("request_id", id)            // per-request key
```

```blood
// Testing in memory
test "ping" {
    let e = vein.new()
    e.get("/ping", ping)
    provide { std.sys.Stdio.Null, std.sys.MemFs(), std.sys.Clock.Live, vein.VeinApp(move e) } {
        let r = vein.get("/ping")
        assert r.is(200u16)
    }
}
```

For SSE, WebSockets, chunked responses or real sockets, use the live testkit (`vein.live_serve`,
`vein.live_serve_exchange`, `vein.ws_dial`, `vein.sse_open`) and see
`references/quick-reference.md`.

## Serving cheat sheet

| Need | Call |
|---|---|
| Plain HTTP | `vein.run(move e, ":8080")` |
| Drain on SIGINT/SIGTERM | `vein.run_on_signals(move e, ":8080")` |
| Periodic work / stop hook | `vein.run_with(move e, ":8080", tick_fn)` |
| SSE + WebSocket | `vein.run_exchange*` with an `http.SseHub` and a `tls.Tls` layer (`tls.Unaudited`/`tls.Disabled`) |
| Graceful stop from a route | `c.request_shutdown()` |
| External stop | `let stop = e.shutdown_handle(); Shutdown.request(stop)` |
| Timeouts, conn limits | `e.set_server_config(vein.ServerConfig { ... })` |
| HTTPS / Unix / HTTP/2 | `e.run_tls`, `e.run_unix`, `e.run_h2`, `e.run_h2_tls` (need `tls.Tls`; TLS takes a `tls.Server` from `tls.Tls.open_server`) |
| Several listeners, one app | `let e2 = vein.Engine.share(e)` then serve both |

## Reference files

- `references/quick-reference.md`: fuller API list for routing, binding, extractors,
  middleware, cookies/sessions, templates, streaming and serving.
- `references/troubleshooting.md`: common Blood and Vein compile/runtime errors and fixes.
- Full guides live in [`docs/`](../README.md) (start at [`llm-guide.md`](../reference/llm-guide.md)).
