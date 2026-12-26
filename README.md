# Vein Web Framework

A Gin-style HTTP API framework for [Blood](https://github.com/anomalyco/blood), built on Blood's
`pkg/http`. Vein gives you the parts of Gin that make small REST APIs pleasant — a router with
`:params` and `*wildcards`, groups, middleware chains, a request/response `Context`, JSON/query/
form/header binding, multipart uploads, static files, templates, cookies, Basic auth, CORS,
chunked streaming, Server-Sent Events, WebSocket routes, and an in-memory test client — in
idiomatic Blood.

```blood
namespace hello

@derive(std.Json)
pub struct Pong { pub message: str }

pub fn ping(mut c: vein.Context) {
    c.json(200u16, Pong { message: "pong" })
}

pub fn main() -> u8 {
    let e = vein.default()            // logger middleware installed
    e.get("/ping", ping)
    provide { std.sys.Host } {
        let result: Result<(), vein.Error> = try vein.run(move e, ":8080")
        match result { .Ok(_) => 0, .Err(err) => { std.sys.Stdio.eprintln("vein: $err"); 1 } }
    }
}
```

`blood run examples/hello/main.blood` from this folder serves that example on `:8080`
(`PORT` overrides the address).

## Project layout

Vein uses the module layout of Gin, Axum, and Rocket adapted to Blood's package model: one
package (`vein`, namespace `vein`) with internal subfolders grouped by concern. Internal
subfolders keep the parent namespace, so public names stay `vein.<name>` and installs do not
change. `examples/` is a separate workspace package (`vein.examples`), the Blood equivalent of
a top-level `examples/` directory.

```text
vein/
├── package.blood                  manifest + batches (batch globs are relative to the repo-root workspace: `vein/core/*.blood`, ...)
├── core/                          request pipeline (Gin root / Axum routing+extract / Rocket route+request+response)
│   ├── engine.blood               Engine: routes, groups, middleware chain, static mounts, 404/405 handlers,
│   │                              trailing-slash / fixed-path redirects, config, shared state store
│   ├── context.blood              Context: request accessors, response helpers, next/abort, keys, state slots,
│   │                              JSON/query/form/uri/header binding, file/file_attachment, streaming, SSE
│   ├── extract.blood              FromRequestParts / FromRequest traits, Json/Query/FormBody/Uri/Headers/
│   │                              MappedForm/Validated extractors, Rejection, Context.extract/extract_body/reject,
│   │                              typed request extensions and Engine.manage/Context.managed state
│   ├── negotiate.blood            Accept negotiation: negotiate_media, Context.accepts/negotiate/content_type_is
│   ├── catcher.blood              Engine.catcher / catcher_default, Context.catcher_status, Context.catcher_json, layer error catchers
│   ├── lifecycle.blood            Engine.on_startup / on_shutdown hooks + Lifecycle state/config handle
│   ├── streaming.blood            Context.stream_from producers, SSE replay log
│   ├── runtime.blood              handler bridges (store persistence/snapshots, random_bytes/hex,
│   ├── cron.blood                 Engine.cron / cron_job, CronTask, CronControl (cron jobs in serving loops)
│   ├──                            ws_broadcast, Engine.job_queue / Context.enqueue_job, Context.publish_event
│   ├── http_extra.blood           ETag / If-None-Match / If-Match / 304, Idempotency-Key replay, Context.json_text
│   ├── session.blood, cookies.blood, telemetry.blood   sessions, cookies, metrics/tracing telemetry
│   └── pattern.blood              Gin-style pattern parsing (:name, *name), group path joining, path cleaning,
│                                  file path splitting
├── middleware/                    built-in middleware (like Gin's auth.go/logger.go and Axum's middleware/)
│   ├── logger.blood               logger (access log via Context.log)
│   ├── structured_logger.blood    Engine.structured_logger, JSON AccessLogRecord access log
│   ├── basic_auth.blood           Engine.basic_auth, require_basic_auth, Base64 helpers
│   ├── auth.blood                 Engine.basic_accounts (multi-account), Engine.api_keys, Engine.jwt_auth/jwt_hs256
│   ├── cors.blood                 Engine.cors, Engine.cors_with (CorsConfig), cors_guard
│   ├── compress.blood             Engine.gzip, Engine.gzip_with, gzip_guard
│   ├── rate_limit.blood           Engine.rate_limit, Engine.rate_limit_global (pkg/ratelimit)
│   ├── limits.blood               Engine.body_limit, Engine.timeout_ms
│   ├── csrf.blood                 Engine.csrf, Engine.csrf_with (double-submit cookie)
│   ├── real_ip.blood              Engine.set_trusted_proxies, Context.real_client_ip
│   ├── observability.blood        Engine.metrics (pkg/metrics), Engine.tracing (pkg/otel)
│   ├── request_id.blood           Engine.request_id, request_id_guard
│   └── secure_headers.blood       Engine.secure_headers, secure_headers_guard
├── binding/                       request binding (like gin/binding)
│   ├── binding.blood              content-type dispatch (bind / should_bind) + XML / YAML / multipart struct binding
│   ├── multipart.blood            FormPart, multipart/form-data parsing, form_file/form_files/multipart_value, save_uploaded_file
│   ├── plain.blood, toml.blood, msgpack.blood, protobuf.blood, bson.blood
│   │                              text/plain, TOML, MessagePack, protobuf wire, BSON binding (+ BSON renderer)
│   ├── form_mapping.blood         @derive(vein.Form): rich form/query/multipart/uri/header mapping, files, nested structs
│   └── validate.blood             @derive(vein.Validate): required/min/max/min_len/max_len + Context.validate/bind_validated
├── render/                        response rendering (like gin/render)
│   └── render.blood               json_ascii, json_secure, jsonp, xml, yaml, Engine.template + render_html,
│                                  html_escape
├── server/                        serving layers + test clients (like axum serve / Rocket server)
│   ├── app.blood                  VeinApp (http.App layer), Engine.run, vein.Error, request/request_json/get/post_json
│   ├── exchange.blood             VeinExchange (http.Exchange layer: SSE, chunked streams, WebSocket upgrades),
│   │                              Engine.run_exchange*, vein.publish, xrequest/xrequest_json/xget/xpost_json
│   ├── config.blood               ServerConfig (conn limits, timeouts, tick/drain), Shutdown handles, serve options,
│   │                              ConfigOptions + Engine.load_config_toml / load_config_file (TOML + profiles)
│   ├── transport.blood            Engine.run_tls*, Engine.run_unix*, Engine.run_h2 (h2c HTTP/2) + helpers
│   └── testkit.blood              live test helpers: live_serve/live_serve_exchange/live_serve_h2, live_* HTTP, sse_*, ws_* clients
├── websocket/                     WebSocket support (like axum extract/ws)
│   ├── conn.blood                 WsConn/WsEvent handler API, handshake head, RFC 6455 frame codec, blocking loop
│   └── driver.blood               non-blocking driver used by serve_exchange_poll (one poller, concurrent sessions)
├── tests/                         in-memory tests + live loopback server tests (with examples/todo/tests.blood)
│   ├── engine_tests.blood         text/JSON responses, params/query/wildcards, 404/405, JSON binding, status/headers
│   ├── middleware_tests.blood     middleware order, abort, groups, auth, cookies, forms, redirects, config, logger
│   ├── extra_tests.blood          query/form binding, json_pretty, static files, redirects, CORS, request IDs, secure headers
│   ├── more_tests.blood           multipart uploads, file responses, URI/header binding, fixed-path redirects, renderers, templates
│   ├── state_tests.blood          shared store, keys, binding variants, errors, method coverage, engine close
│   ├── exchange_tests.blood       buffered replies, chunked streams, SSE publish/subscribe, WebSocket handshake
│   ├── websocket_live_tests.blood loopback TCP WebSocket sessions (blocking loop + non-blocking driver)
│   ├── server_tests.blood         ServerConfig, Shutdown handles, tick hooks, live graceful-drain loops
│   ├── live_testkit_tests.blood   live helpers over an ephemeral-port server (HTTP, SSE, WebSocket)
│   ├── extract_catchers_tests.blood  extractors/rejections, catchers, lifecycle hooks, typed state, TOML config
│   ├── production_fixes_tests.blood  store persistence, handler randomness, SSE/WS publishing, jobs, ETag/idempotency
│   ├── parity_tests.blood         Accept negotiation, signed-cookie key ring, env config overlay, named-route check
│   └── transport_tests.blood      h2c GET/POST/concurrent connections, TLS ALPN h2, run_h2 address errors
├── bench/                         blood bench micro-benchmarks (bench/benchmarks.blood)
├── examples/                      runnable programs as nested package vein.examples (one folder each)
│   ├── README.md                  learning path + curl walkthroughs (see notes_api/)
│   ├── hello/main.blood, tests.blood
│   ├── todo/main.blood, tests.blood
│   ├── notes_api/main.blood, tests.blood
│   ├── templates/main.blood, tests.blood, public/style.css
│   ├── stream/main.blood, tests.blood
│   ├── auth/main.blood, tests.blood
│   ├── uploads/main.blood, tests.blood
│   ├── sessions/main.blood, tests.blood
│   ├── tls/main.blood
│   └── package.blood
└── README.md
```

## Using vein in a project

`vein/` is a Blood package in a workspace rooted at the repository root: the root
`workspace.blood` lists `members: ["vein", "vein/examples", ".tests_apps/taskapi",
".tests_apps/cms"]`, holds the shared grants table, and `package.lock` lives beside it.
Vein's package manifest declares its own `deps` (`http`, `tls`, `jwt`, `ratelimit`, `metrics`,
`otel`, `regex`, `toml`, `msgpack`).

Blood requires a path dependency to be a workspace member at the common ancestor of both
packages, so another project in this repo is a workspace member too (see `.tests_apps/taskapi`
and `.tests_apps/cms`). Its manifest lists `vein` by name plus the direct dependencies it names
types from (`http`, `tls`, `otel`, ...), and the root workspace grants `http`'s transitive
dependencies:

```blood
// <repo>/workspace.blood
Workspace {
    members: ["vein", "vein/examples", ".tests_apps/taskapi", ".tests_apps/cms"]
    grants: [
        Grant { via: ["http", "schedule"], caps: [.Clock] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
    ]
}

// <repo>/.tests_apps/taskapi/package.blood
Package {
    name: "taskapi"
    deps: [
        Dep { name: "vein", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "tls", source: .Blood, caps: [.Fs] }
        Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "jwt", source: .Blood }
    ]
}
```

Apps only need `http` themselves if they want to name its types directly; everything below is
reachable through `vein.*`. Production-shaped test apps and the findings they surfaced live in
`.tests_apps/` (see `.tests_apps/README.md` and `.tests_apps/FINDINGS.md`).

## Routing

```blood
let e = vein.new()

e.get("/ping", ping)
e.post("/users", create_user)
e.put("/users/:id", replace_user)
e.patch("/users/:id", patch_user)
e.delete("/users/:id", delete_user)
e.options("/users", options_user)
e.head("/health", health)
e.any("/echo", echo)                          // GET POST PUT PATCH HEAD OPTIONS DELETE TRACE CONNECT
e.handle("GET", "/chain", [auth, handler])    // per-route chain: middlewares first, handler last

e.group("/api") { mut g =>
    g.use(auth)                               // applies only to routes registered inside this block
    g.get("/items/:id", get_item)             // -> /api/items/:id
    g.group("/admin") { mut a =>
        a.basic_auth("admin", "s3cret")
        a.get("/stats", stats)                // -> /api/admin/stats (Basic auth required)
    }
}
```

- **Parameters:** `:name` captures one path segment; `*name` captures the rest of the path
  (`/files/*filepath`). Both are percent-decoded and read with `c.param("name")`.
  Route parameters in the same position may use different names on different routes
  (`/users/:id` and `/users/:uid/posts/:pid` both work).
- **Groups:** `e.group(prefix) { mut g => ... }` is a scoped block (closure passed inline). Nested
  groups compose prefixes and middleware. Middleware added with `g.use` inside the block applies
  only to routes registered inside it.
- **Middleware order:** a route's chain is the engine middleware stack at registration time,
  followed by any `handle` chain, followed by the handler. Middleware added after a route was
  registered does not apply to it (same as Gin).
- **404 / 405:** an unknown path answers `404` with `404 page not found`; a known path under
  another method answers `404` by default (like Gin). Call
  `e.set_handle_method_not_allowed(true)` to answer `405` with `Allow` and
  `405 method not allowed`. Replace the bodies with `e.no_route(h)` / `e.no_method(h)` (the
  default response is set first, so handlers override it by writing their own response).
  Engine-level middleware (added with `e.use` outside any group) also wraps `404`/`405` replies,
  so the logger logs them and CORS preflight reaches `cors_guard`; group-scoped middleware does
  not apply to unmatched requests.
- **Trailing-slash redirects:** `e.set_redirect_trailing_slash(true)` makes a missed path that
  matches with the trailing slash toggled redirect (`301` for `GET`, `307` otherwise, query kept).
  Off by default.
- **Fixed-path redirects:** `e.set_redirect_fixed_path(true)` (Gin's `RedirectFixedPath`) also
  tries the cleaned path — repeated slashes collapsed, `.`/`..` segments resolved — and its
  trailing-slash toggle, e.g. `//users//42` -> `/users/42`, `/a/../users/42` -> `/users/42`.
- **Static files:** `e.static_dir("/assets", "./public")` serves a directory under a URL prefix
  (`GET /assets/*filepath`, plus the bare `/assets` path for the index), and
  `e.static_file("/favicon.ico", "./public/favicon.ico")` serves one file at an exact path. Both
  register ordinary routes with the current middleware stack, so auth/logger/CORS/secure headers
  still run and may abort before a file is sent. `pkg/http`'s `serve_file` handles path traversal,
  symlinks, `index.html`, ETag/Last-Modified, conditional requests, `Range`/`206`, and `HEAD`.
- **HEAD:** `GET` routes automatically answer `HEAD` through the underlying router.
- **Introspection:** `e.route_list()` returns `RouteInfo` entries (`method`, `path`, `kind`,
  `name`, `host`, `summary`, `params`, `constraints`); `e.route_count()` returns the number of
  routes, and `e.route_info(name)` looks one named route up.

### Typed and regex path parameters

`:name` parameters accept a constraint written in angle brackets: `:id<u64>` (also `uint`,
`int`), `:id<uuid>`, `:slug<slug>`, `:name<alpha>`, `:code<alnum>`, or a regular expression
`:code<re:[A-Z]{2}-[0-9]+>` (whole-value match, `pkg/regex`). Plain/wildcard parameters work as
before and `c.param("name")` returns the same name without the constraint.

```blood
e.get("/users/:id<u64>", get_user)          // /users/42 -> 200, /users/abc -> 404
e.get("/codes/:code<re:[A-Z]{2}-[0-9]+>", by_code)
```

Constraints filter the matched route after routing; a value that fails is answered with the
normal `404` (engine middleware still runs). They do not re-dispatch to another route.

### Host-scoped routes

```blood
e.host("admin.example.com") { mut h =>
    h.get("/panel", panel)                  // only when Host is admin.example.com
}
e.host("*.api.example.com") { mut h => h.get("/v1/ping", ping) }
```

`Engine.host(pattern, f)` applies to routes registered inside `f` (nested groups compose). The
pattern matches the `Host` header (port stripped, case-insensitive): an exact host, a leading
`*.` wildcard for any subdomain, or `*` for any host. A request with another host gets `404`.
`vein.host_matches(pattern, host)` is exposed. Because `pkg/http`'s router keys by method+path,
two host-scoped routes with the same method and path still conflict at startup; vary the path
or prefix.

### Named routes and URL building

```blood
e.get_named("user.show", "/users/:id<u64>", show_user)
e.describe_route("user.show", "Show one user")
e.url("user.show")                                   // None (id is required)
e.url_with("user.show", [("id", "42")])              // Some("/users/42")
e.url_with("user.show", [("id", "42"), ("tab", "posts")])
// -> Some("/users/42?tab=posts")
```

`get_named`, `post_named`, `put_named`, `patch_named`, `delete_named`, `head_named`,
`options_named`, `any_named`, and `route_named(method, name, path, handlers)` register named
routes. `Engine.url_with(name, params)` substitutes `:param` / `*wildcard` segments from the
pair list (percent-encoding values and checking typed/regex constraints) and appends unused
pairs as a query string in order; it returns `None` for an unknown name, a missing parameter, or
a value failing its constraint. `Engine.route_info(name)` returns the route's metadata
(including `summary`). `Engine.validate_named_routes()` checks the route table for duplicate
non-empty names (for example after mounting) and returns `Err("duplicate route name: ...")` or
`Ok(())`; call it at startup before building URLs from route descriptors.

### Mounting a sub-Engine

```blood
let api = vein.new()
api.use(auth)
api.get("/users/:id", get_user)
e.mount("/api/v1", move api)                         // GET /api/v1/users/:id
```

`Engine.mount(prefix, move sub)` copies every route of `sub` under `prefix`, prepending the
parent's current middleware stack and merging config (the mounted route's config wins). Names,
summaries, constraints, WebSocket handlers and static mounts are kept; `sub` is consumed (its
own 404/405 handlers and server settings are not copied).

## `Context`

Handlers and middleware have the type `fn(mut Context) -> ()` — top-level functions taking the
context by `mut` borrow:

```blood
@derive(std.Json, std.Eq, std.Show)
struct User { id: str, name: str }

fn get_user(mut c: vein.Context) {
    let name: str = c.query_or("name", "anon")
    c.json(200u16, User { id: c.param("id"), name })
}
```

### Request accessors

| Method | Returns |
|---|---|
| `c.method_name()` | `"GET"`, `"POST"`, ... |
| `c.full_path()` | request path without the query |
| `c.route_pattern()` | matched pattern (`"/users/:id"`) or `""` |
| `c.param(name)` / `c.param_opt(name)` | decoded route parameter; `""` / `None` when absent |
| `c.query(key)` / `c.query_or(key, fallback)` | first query value; `None` / fallback when absent |
| `c.query_array(key)` / `c.has_query(key)` | all values for a key; presence check |
| `c.header(name)` / `c.get_header(name)` | header value; `None` / `""` when absent |
| `c.content_type()` | `Content-Type` header or `""` |
| `c.client_ip()` | first `X-Forwarded-For` entry, else `X-Real-IP`, else `""` |
| `c.raw_data()` / `c.body_str()` | raw body bytes / UTF-8 body text (`""` if not UTF-8) |
| `c.cookie(name)` | cookie value or `None` |
| `c.post_form(key)` / `c.post_form_or(key, fallback)` / `c.post_form_array(key)` | `application/x-www-form-urlencoded` body fields |

### Response helpers

| Method | Effect |
|---|---|
| `c.status(code)` | set status |
| `c.string(code, text)` | `text/plain; charset=utf-8` |
| `c.html(code, html)` | `text/html; charset=utf-8` |
| `c.json(code, value)` / `c.json_ok(value)` | JSON via `std.Json` (`application/json; charset=utf-8`) |
| `c.json_pretty(code, value)` | 2-space indented JSON (Gin's `IndentedJSON`) |
| `c.json_ascii(code, value)` | JSON with every non-ASCII character as `\uXXXX` (Gin's `AsciiJSON`) |
| `c.json_secure(code, value)` | `while(1);` followed by JSON (Gin's `SecureJSON`) |
| `c.jsonp(code, callback, value)` | `callback(json);` as `application/javascript` (Gin's `JSONP`); invalid callbacks answer `400` |
| `c.xml(code, text)` / `c.yaml(code, text)` | raw body with `application/xml` / `application/x-yaml` content types |
| `c.render_html(code, name, vars)` | registered HTML template (see below) with `{{ key }}` substitution |
| `c.data(code, content_type, bytes)` | raw bytes with the given content type |
| `c.redirect(code, location)` | status + `Location` header |
| `c.no_content()` | `204` with empty body |
| `c.header_set(name, value)` | set/replace response header |
| `c.header_add(name, value)` | append response header (for repeated `Set-Cookie`) |
| `c.set_cookie(name, value, max_age_secs)` | `Set-Cookie: HttpOnly; SameSite=Lax; Path=/` (`0` max-age = session) |
| `c.set_cookie_secure(name, value, max_age_secs, secure)` | same, with `Secure` when `secure` |
| `c.abort_with_status(code)` | set status, clear the body/content type, and stop the chain |
| `c.abort_with_json(code, value)` | JSON response and stop the chain |
| `c.abort_with_error(code, msg)` | status + recorded error + stop the chain |
| `c.file(path)` | queue serving a file from disk (Gin's `c.File`); remaining handlers skipped |
| `c.file_attachment(path, filename)` | like `c.file` with `Content-Disposition: attachment; filename="..."` |

### Middleware flow

```blood
fn stamp(mut c: vein.Context) {
    c.log("before")
    c.next()                      // run the rest of the chain
    c.header_set("X-Done", "1")   // runs on the way back out
}

fn require_token(mut c: vein.Context) {
    if c.query_or("token", "") == "letmein" {
        c.set("user", "admin")    // visible to later handlers in this request
        c.next()
    } else {
        c.abort_with_json(401u16, ErrorBody { error: "unauthorized" })
    }
}

fn me(mut c: vein.Context) {
    c.string(200u16, c.must_get("user"))   // "admin"
}
```

- `c.next()` runs the remaining handlers; code after it runs when they finish.
- `c.abort()` stops the chain; `c.is_aborted()` reports it. `abort` does not return from the
  current handler — return (or branch) as usual so the handler does not overwrite its response.
- `c.set(key, value)` / `c.get(key)` / `c.must_get(key)` store per-request string keys;
  `c.set_u64(key, n)` / `c.get_u64(key)` are decimal-text convenience wrappers.
- `c.log(line)` queues a line that the layer writes to stderr after the chain finishes.
- `c.error(msg)` / `c.errors()` / `c.error_count()` record per-request errors (Gin's
  `Context.Error` family).

### Config

`e.set_config(key, value)` stores a string on the engine. Each route captures a snapshot of the
config map when it is registered, so a group can override values for its own routes; the
previous map is restored when the group block exits. Read it with `c.config(key)` and
`Engine.config(e, key)`.

### Shared state

`c.store_set(key, value)`, `c.store_get<T>(key)`, `c.store_get_or<T>(key, move fallback)`,
`c.store_delete(key)`, and `c.store_has(key)` read and write JSON-encoded values in an
engine-wide store shared by every route and request. Any `@derive(std.Json)` type works:

```blood
@derive(std.Json, std.Eq, std.Show)
pub struct Todo { pub id: u64, pub title: str }

@derive(std.Json, std.Eq, std.Show)
pub struct TodoList { pub items: Vec<Todo> }

fn create_todo(mut c: vein.Context) {
    let .Some(input) = c.bind_json<NewTodo>() else { return }   // 400 + abort on bad JSON
    let todos: TodoList = c.store_get_or("todos", move TodoList { items: [] })
    let todo: Todo = Todo { id: todos.items.len() + 1u64, title: input.title.clone() }
    todos.items.push(todo.clone())
    c.store_set("todos", todos)
    c.json(201u16, todo)
}
```

The store lives as long as the serve call (or the `VeinApp` provide block in tests). It is
protected by a mutex for the shareable `http.App` contract; the `pkg/http` reactor runs handlers
on one thread, so read-modify-write sequences inside a single handler are not interleaved. The
store lives as long as the serve call (or the `VeinApp` provide block in tests) unless a
snapshot file is configured (below).

**Keys, counts and eviction:** `c.store_keys()` lists every key, `c.store_count()` returns the
slot count, `c.store_clear_prefix(prefix)` deletes every key starting with `prefix` (for example
`c.store_clear_prefix("session/")`), and `c.store_clear_all()` empties the store. Owner-side
equivalents: `Engine.store_keys`, `Engine.store_count`, `Engine.store_clear`.

**Persistence across restarts:** `e.set_store_file(path)` makes the serving layer
(`VeinApp` / `VeinExchange`) load the JSON snapshot at `path` when it starts and flush the store
back with `std.sys.Fs.write_atomic` when it stops. `e.set_store_autosave(true)` additionally
writes the snapshot after each request whose handler chain dirtied the store (durable state while
the server is still running; leave it off for read-heavy servers that only need shutdown
persistence). `e.store_file()` / `e.store_autosave()` read the settings back.

**Snapshots in memory:** `Engine.store_snapshot_json(e)` returns
`{"entries":[{"key":"...","value":"..."}]}` (values are the stored JSON text) and
`Engine.store_restore_json(e, text)` replaces the store with such a snapshot, returning `false`
(and leaving the store unchanged) when the text is invalid. Both work before `run*` consumes the
engine and are handy for seeding, backups and tests.

```blood
let e = vein.new()
if std.sys.Env.var("APP_STATE_FILE") is .Some(path) {
    e.set_store_file(path)
    e.set_store_autosave(true)
}
```

**Conditional requests and idempotency:** `vein.etag_quote("t-1-v2")` produces a quoted tag for
`ETag`; `c.set_etag(etag)` sets the header; `c.if_none_match(etag)` handles comma lists, weak
`W/` tags and `*`; `c.send_not_modified(etag)` writes `304` with an empty body and aborts the
chain; `c.if_match(etag)` returns `false` for stale `If-Match` values (answer `412` yourself, for
example with `c.json_text(412u16, body)`). `c.idempotency_key()` reads a 1..255-byte
`Idempotency-Key` header, `c.idempotency_replay(key, ttl_secs)` replays a stored response (status
and JSON body plus `Idempotent-Replayed: true`) and aborts the chain when a fresh record exists,
and `c.idempotency_save(key, status, json_body)` stores one. Records live in the engine store
under `v.idem.<key>`, so they share the store's persistence. `c.json_text(code, json)` writes a
status with `Content-Type: application/json; charset=utf-8` and an already-encoded body verbatim
(use it for stored/replayed bodies).

```blood
fn get_project(mut c: vein.Context) {
    let etag: str = vein.etag_quote("p-1-v2")
    c.set_etag(etag.clone())
    if c.if_none_match(etag.clone()) {
        c.send_not_modified(etag)
        return
    }
    c.json(200u16, project)
}

fn create_order(mut c: vein.Context) {
    let key: Option<str> = c.idempotency_key()
    if key is .Some(k) && c.idempotency_replay(k, 86_400u64) { return }
    // ... create the order, encode the response body ...
    if key is .Some(k) { c.idempotency_save(k, 201u16, body.clone()) }
    c.json_text(201u16, body)
}
```

**Handler randomness:** handlers cannot call `std.sys.Random` directly (see `TODO_LATER.md`), so
vein exposes an engine-wide generator seeded from it. Call `e.seed_entropy()` once in `main`
inside the `provide { std.sys.Host }` block (it draws 32 bytes from `std.sys.Random`), then
`c.random_bytes(n)` / `c.random_hex(bytes)` / `c.random_u64()` work from any plain handler. The
generator is BLAKE3 in counter mode over the seed, the request clock sample and a store counter,
so values are unique per call and unpredictable once seeded (use it for salts, refresh tokens and
ids). `e.set_entropy_seed(text)` sets a fixed seed for deterministic tests.

**Cron jobs:** `e.cron(expr, name, handler)` registers a 5-field POSIX cron expression
(`minute hour day-of-month month day-of-week`, or an `@`-preset: `@yearly`, `@annually`,
`@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly`; lists, ranges, steps, month/weekday
names are supported by `pkg/schedule`) evaluated in **UTC**. `handler` is
`fn(mut vein.CronTask) -> ()`; `CronTask` gives the job's `name()`, `expr()`, `fired_at_ms()` /
`fired_at_unix()` and handler-safe runtime bridges: `store_get` / `store_set` / `store_get_or` /
`store_delete` / `store_has` / `store_keys`, `enqueue_job(kind, payload)` / `job_count()`,
`publish_event(topic, event, data)` (delivered to SSE subscribers by `VeinExchange`), and
`ws_broadcast(topic, text)`. Registration returns `Result<(), str>`: an invalid expression
answers `.Err("invalid cron expression ...")` and leaves the engine unchanged. `e.cron_job(expr,
kind, payload)` is a convenience that enqueues a job on the engine job queue whenever the
schedule is due (no callback needed).

```blood
fn daily_cleanup(mut t: vein.CronTask) {
    t.store_set("cron.last_cleanup", t.fired_at_unix())
    let _ = t.enqueue_job("cleanup.expired", "{}")        // slow work runs in the job worker
    t.publish_event("system", "maintenance.started", "daily")
}

if e.cron("0 3 * * *", "daily-cleanup", daily_cleanup) is .Err(msg) {
    // invalid APP_CRON_EXPR etc.
}
let _ = e.cron_job("*/15 * * * *", "reports.refresh", "{}")
```

- **Automatic firing:** `Engine.run`, `run_on_signals*`, `run_exchange*` check due cron jobs on
  every reactor turn and cap their wait timer at the earliest next cron fire, so jobs run even
  while the server is idle. `VeinExchange` flushes events queued by `publish_event` through its
  `http.SseHub` (honouring `set_sse_replay`); `VeinApp` drops cron events/broadcasts (no
  transport). Callbacks run synchronously on the serving loop thread: keep them fast, and enqueue
  a job for I/O or other `needs` work (the tick hook / forked worker drains it with host services
  in scope).
- **Semantics:** UTC only (no DST/timezone database). The first tick only computes each job's
  next fire time strictly after `now`, so a freshly started `* * * * *` job fires at the next
  minute boundary. A due job fires at most once per tick; missed occurrences after a stall are
  coalesced into one run and the next fire is computed after the current time. A job with no
  future occurrence in the representable range stops firing (`next_ms` stays `None`).
- **Introspection and manual ticks:** `Engine.cron_count(e)`, `Engine.cron_list(e)` ->
  `Vec<CronInfo>` (`name`, `expr`, `kind`, `next_ms: Option<u64>`), `Engine.cron_next_ms(e)`,
  `Engine.cron_clear(mut e)`. `Engine.cron_tick(e, now_ms)` runs due jobs deterministically (tests
  call it before handing `e` to a layer); `Engine.take_cron_events(e)` and
  `Engine.take_ws_broadcasts(e)` drain what callbacks queued. The serving loops use the
  `CronControl` layer service (`tick(now_ms)`, `next_ms()`), which `VeinApp` and `VeinExchange`
  provide automatically.

**Background jobs:** `let jobs = e.job_queue()` (before `run*` consumes the engine) returns a
`JobQueue` handle. Handlers call `c.enqueue_job(kind, payload)` (payload is opaque text, often
JSON) and read `c.job_count()`; owner-side code (typically the `on_tick` hook or a forked task in
`main`, where host services like `std.sys.Fs`, `sql.Db` or `http.Client` are in scope) drains
the queue with `vein.JobQueue.pop(jobs)` -> `Option<Job>` (`id`, `kind`, `payload`, `created_at`,
`attempts`), `vein.JobQueue.retry(jobs, job)` (re-queues with `attempts + 1`) and
`vein.JobQueue.len(jobs)`, plus `JobQueue.push(jobs, kind, payload, now_unix)` /
`JobQueue.clear(jobs)`; release the handle with `vein.JobQueue.release(move jobs)` when done.
Each pending job sits in its own store slot (`v.jobs.j.<seq>`), so enqueue/pop are O(1) and jobs
persist with `Engine.set_store_file`.

```blood
let jobs: vein.JobQueue = e.job_queue()
let job_log: str = std.sys.Env.var("APP_JOB_LOG") ?? ""
let run: Result<(), vein.Error> = try vein.run_exchange_with(move e, addr, |_ms: u64| -> http.TickAction {
    match vein.JobQueue.pop(jobs) {
        .Some(job) => match try std.sys.Fs.write_atomic(job_log.clone(), std.bytes.of_str("${job.kind}\n").view_of()) {
            .Ok(_) => {},
            .Err(_) => vein.JobQueue.retry(jobs, job),
        },
        .None => {},
    }
    http.TickAction.Continue
})
vein.JobQueue.release(move jobs)
```

**Typed state:** `e.manage(key, value)`, `e.managed<T>(key)`, `c.managed<T>(key)` and
`c.set_managed(key, value)` are typed (`@derive(std.Json)`) wrappers over the same engine store,
so app setup can seed state without a `Context`:

```blood
e.manage("settings", Settings { page_size: 20u64 })
// handler:
if c.managed<Settings>("settings") is .Some(s) { c.status(s.page_size.to_u16()) }
```

**Typed request extensions:** `c.set_extension(key, value)` stores a typed value for later
handlers/middleware of the same request (JSON-encoded, separate namespace from string
`c.set` keys); read it with `c.extension::<T>(key)` (`Option<T>`) or test
`c.has_extension(key)`; `c.remove_extension(key)` clears it. Middleware can attach a typed
`User` and handlers read `c.extension::<User>("user")`.

### Binding

- `c.bind_json<T>()` decodes the body as JSON `T`; on failure it answers `400` with
  `{"error":"invalid JSON body"}`, aborts the chain, and returns `None`. Use it as
  `let .Some(v) = c.bind_json<T>() else { return }`.
- `c.should_bind_json<T>()` decodes the body without touching the response and returns `None`
  on failure.
- `c.bind_query<Q>()` / `c.bind_form<Q>()` decode the query string or an
  `application/x-www-form-urlencoded` body into `Q`, a struct with `@derive(http.Query)` (from
  `pkg/http`, which `vein` depends on). `should_bind_query<Q>()` / `should_bind_form<Q>()` are
  the non-aborting variants; the `bind_*` variants answer `400` with
  `{"error":"invalid query"}` / `{"error":"invalid form"}` and abort on failure.

```blood
@derive(std.Json, std.Eq, std.Show, http.Query)
pub struct PageQuery {
    pub page: u64 = 1u64,
    pub q: str = "",
    pub active: Option<bool> = .None,
}

fn search(mut c: vein.Context) {
    let .Some(query) = c.bind_query<PageQuery>() else { return }
    c.json(200u16, query)
}
```

- `c.bind_uri<Q>()` / `c.bind_header<Q>()` decode route parameters (`:id` -> field `id`) or
  request headers into a `Q: http.Query` struct (Gin's `ShouldBindUri` / `ShouldBindHeader`).
  Header names are normalized to lowercase snake_case (`X-Api-Key` -> `x_api_key`); the first
  occurrence of each header is used. `should_bind_*` variants return `None` instead of aborting;
  `bind_*` variants answer `400` with `{"error":"invalid uri"}` / `{"error":"invalid header"}`.

**Content-type dispatch (`c.bind<T>()` / `c.should_bind<T>()`).** `T` derives `std.Json` and
`http.Query`; the body decoder is chosen from `Content-Type`:

| `Content-Type` | Decoder / method |
|---|---|
| `application/json` (`+json`) | `bind_json` / `should_bind_json` (`std.Json`) |
| `application/x-www-form-urlencoded` | `bind_form` (or `bind_form_mapped` for rich mapping) |
| `multipart/form-data` | text fields -> `http.Query` (`bind_multipart`); text + files -> `bind_form_mapped` |
| `application/xml`, `text/xml`, `+xml` | `bind_xml` / `should_bind_xml` (XML tree -> `std.Json`) |
| `application/x-yaml`, `application/yaml`, `text/yaml`, `+yaml` | `bind_yaml` / `should_bind_yaml` (YAML subset -> `std.Json`) |
| `application/toml`, `application/x-toml`, `text/toml` | `bind_toml` / `should_bind_toml` (`pkg/toml` -> JSON -> `std.Json`) |
| `application/msgpack`, `application/x-msgpack` | `bind_msgpack` / `should_bind_msgpack` (`pkg/msgpack` -> JSON -> `std.Json`) |
| `application/bson`, `application/x-bson` | `bind_bson` / `should_bind_bson` (BSON document -> JSON -> `std.Json`) |
| `text/plain` | `bind_plain` / `should_bind_plain` -> `Option<str>` (UTF-8 body) |
| `application/x-protobuf`, `application/protobuf` | `bind_protobuf` / `should_bind_protobuf` -> `Option<ProtoMessage>` |

All `bind_*` methods answer `400` with `{"error":"invalid ... body"}` and abort the chain on
failure; `should_bind_*` return `None` without touching the response. `c.bind<T>()` also accepts
an empty `Content-Type` by sniffing a JSON object/array or `key=value` form body.

- `bind_xml` / `bind_yaml` convert through a JSON value tree: XML attributes become fields,
  repeated sibling elements become arrays; YAML covers block/flow mappings, sequences and
  scalars. `bind_toml` uses `pkg/toml` (tables, arrays of tables, inline tables, dates as
  strings). `bind_msgpack` decodes maps/arrays/strings/numbers/bools; binary payloads become
  arrays of byte numbers. `bind_bson` decodes BSON documents (double, string, document, array,
  binary bytes, ObjectId hex, bool, UTC datetime milliseconds, regex, int32/int64, timestamp,
  decimal128 hex, null); `c.bson(code, value)` renders a `std.Json` value as BSON.
- `bind_protobuf` decodes protobuf wire bytes schema-lessly into `ProtoMessage`: `field_count()`,
  `fields()`, `field_numbers()`, `has(n)`, `first(n)`, `all(n)`, `varint(n)` / `varints(n)`,
  `fixed32(n)`, `fixed64(n)`, `bytes(n)` / `bytes_all(n)`, `string(n)` / `strings(n)`,
  `packed_varints(n)`, and `to_json_text()` (object keyed by field number). `decode_protobuf`
  is the free-function form.
- `c.bind_plain()` reads the body as UTF-8 regardless of `Content-Type` (the explicit-binding
  form); `c.should_bind_plain()` returns `Some` only for `text/plain`; `should_bind_plain_text()`
  ignores the content type.

**Rich form mapping (`@derive(vein.Form)`).** For duration/time fields, uploaded files in
structs, nested structs, or custom scalar converters, derive `vein.Form` instead of
`http.Query`:

```blood
@derive(vein.Form)
pub struct Signup {
    pub name: str,                                            // required
    pub age: u64 = 18u64,                                     // default kept when absent
    pub tags: Vec<str> = [],                                  // repeated keys
    pub ttl: Option<std.time.Duration> = .None,               // 1h30m, 250ms, ...
    @vein.Form(name: "avatar") pub avatar: Option<vein.FormPart> = .None,
    @vein.Form(nested) pub address: Address = Address { city: "", zip: 0u32 },   // address.city
    @vein.Form(flat) pub extra: Extra = Extra {}              // same namespace as Signup
}

fn signup(mut c: vein.Context) {
    let .Some(s) = c.bind_form_mapped<Signup>() else { return }
    // s.address.city, s.avatar -> FormPart { filename, content_type, data }
}
```

- Sources: `bind_form_mapped` / `should_bind_form_mapped` (urlencoded or multipart text +
  files), `bind_multipart_mapped` / `should_bind_multipart_mapped` (multipart only),
  `bind_query_mapped` / `should_bind_query_mapped`, `bind_uri_mapped` / `should_bind_uri_mapped`,
  `bind_header_mapped` / `should_bind_header_mapped` (headers normalized to snake_case).
- Text scalars decode through `vein.FormValue`: `str`, `bool` (`1/0/t/f/true/false`), `u8`..`u64`,
  `i8`..`i64`, `f32`, `f64`, `std.time.Duration` (Go duration syntax, non-negative),
  `std.time.Timestamp` (RFC 3339), `std.time.Date` (`YYYY-MM-DD`). For your own type implement
  `vein.FormValue` (`fn parse_form_value(raw: str) -> Option<Self>`) — that is the custom
  converter hook. `parse_duration_ns(raw)` exposes the duration parser.
- `Option<T>` is `None` when absent (duplicates fail); `Vec<T>` collects repeated keys;
  `FormPart`, `Option<FormPart>`, `Vec<FormPart>` map uploaded file parts (`filename != ""`);
  nested structs use `<key>.<field>` with `@vein.Form(nested)` or flatten with
  `@vein.Form(flat)`; `@vein.Form(name: "...")` renames a key; `@vein.Form(skip)` skips a
  defaulted field. Missing / duplicate / invalid values answer `400` with
  `{"error":"invalid form body: ..."}`.

**Validation (`@derive(vein.Validate)`).** Validation is a separate derive so plain
`http.Query` / `std.Json` binding keeps working unchanged:

```blood
@derive(std.Json, std.Eq, std.Show, http.Query, vein.Validate)
pub struct NewUser {
    @vein.Validate(required, min_len: 2, max_len: 40) pub name: str,
    @vein.Validate(required, min: 1, max: 120) pub age: u64 = 18u64,
    @vein.Validate(max: 100) pub score: i64 = 0i64,
    @vein.Validate(max_len: 50) pub bio: Option<str> = .None,
    @vein.Validate(required, min_len: 1) pub tags: Vec<str>,
}

fn create_user(mut c: vein.Context) {
    let .Some(user) = c.bind_validated<NewUser>() else { return }   // bind + validate
    c.json(201u16, user)
}
```

- Rules: `required` (non-empty `str` / `Vec`, `Some` for `Option`, non-zero numbers),
  `min` / `max` (numeric range; `0` leaves a bound unset), `min_len` / `max_len` (length of
  `str`, `Vec<T>`, or `Option` of them). Fields without attributes are not checked. Defaults
  declared on the struct are applied by binding before validation runs.
- `c.validate(value)` runs `Validate.validate()` and, when any rule fails, answers `400` with
  `{"error":"validation failed","fields":[{"field":"...","message":"..."}]}`, aborts the chain,
  and returns `false`; valid values return `true` untouched. `c.bind_validated<T>()` does
  `c.bind<T>()` followed by validation (Gin's `Bind` + default validator); `value.validate()`
  returns `Vec<FieldError>` directly (the `FieldError { field, message }` shape).
- The derived trait is `vein.Validate` (`fn validate(value: Self) -> Vec<FieldError>`), and
  custom types can implement `vein.FieldCheck` (`fc_required`, `fc_range`, `fc_len`) to control
  how a field type is checked.

Apps that name `@derive(http.Query)` (or any `http.*` type) need `http` as a direct dependency:

```blood
Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
```

`bind_toml` / `bind_msgpack` use Blood's `pkg/toml` and `pkg/msgpack` (declared as dependencies
of `vein`), and `bind_form_mapped` / validation need no extra dependencies.

### Typed extractors and rejections

Instead of adding another fixed `bind_*` method, implement `vein.FromRequestParts` (request
parts/headers/auth/state; never the body) or `vein.FromRequest` (body-consuming) for your own
guard type and read it with `c.extract` / `c.extract_body`:

```blood
pub struct BearerToken { pub token: str }

impl vein.FromRequestParts for BearerToken {
    fn from_request_parts(c: vein.Context) -> Result<BearerToken, vein.Rejection> {
        match c.header("Authorization") {
            .Some(v) if v.starts_with("Bearer ") => .Ok(BearerToken { token: v[7..].trim().clone() }),
            .Some(_) => .Err(vein.Rejection.unauthorized("bad bearer token")),
            .None => .Err(vein.Rejection.unauthorized("missing bearer token")),
        }
    }
}

fn me(mut c: vein.Context) {
    let .Some(auth) = c.extract::<BearerToken>() else { return }   // 401 + abort on rejection
    c.string(200u16, auth.token)
}
```

- `vein.Rejection { status, error, fields, headers }` (constructors `.bad_request`,
  `.unauthorized`, `.forbidden`, `.not_found`, `.too_large`, `.unsupported_media`,
  `.unprocessable`, `.internal`, `.new(status, msg)`, builders `.with_field`, `.with_fields`,
  `.with_header`). `c.reject(rej)` writes `status` with JSON (`{"error":"..."}`, plus
  `"fields":[...]` when present), applies headers, and aborts the chain. Error catchers still run.
- `c.try_extract::<E>()` / `c.try_extract_body::<E>()` return `Result<E, Rejection>` without
  touching the response; `c.extract::<E>()` / `c.extract_body::<E>()` write the rejection,
  abort, and return `Option<E>`.
- Built-in wrappers (all with a `pub value: T` field):
  - `vein.Json<T>` — JSON body (`@derive(std.Json)`), `extract_body`;
  - `vein.Query<T>` — query string (`@derive(http.Query)`);
  - `vein.FormBody<T>` — urlencoded body (`@derive(http.Query)`), `extract_body`;
  - `vein.Uri<T>` — route parameters (`@derive(http.Query)`);
  - `vein.Headers<T>` — headers normalized to lowercase snake_case (`@derive(http.Query)`);
  - `vein.MappedForm<F>` — `@derive(vein.Form)` urlencoded or multipart body including files,
    `extract_body`;
  - `vein.Validated<T>` — JSON body plus `@derive(vein.Validate)` rules; invalid input is
    rejected `422` with `{"error":"validation failed","fields":[...]}`.
  - Typed header guards: `vein.BearerToken` (`Authorization: Bearer ...`; `401` with
    `WWW-Authenticate: Bearer`), `vein.BasicCredentials` (`user`/`password` from Basic auth;
    `401` with a realm challenge), `vein.HostHeader`, `vein.AcceptHeader`,
    `vein.ContentTypeHeader` (base media type; `400` when missing). `vein.parse_basic_credentials(header)`
    parses a Basic header to `(user, password)` for custom middleware.
- Custom guard rejections integrate with the catcher/lifecycle system below.

### Content negotiation

`c.accepts(media)` reports whether the request's `Accept` header allows a media type (true when
`Accept` is absent); `c.negotiate(offers)` returns the first server-preferred offer accepted,
honoring `q=` values, `q=0` exclusions, `type/*` and `*/*` wildcards (no `Accept` header or an
empty one picks the first offer; no acceptable offer returns `None`).
`c.content_type_is(media)` compares the request `Content-Type`'s base media type ignoring
parameters and case. Browserless helper: `vein.negotiate_media(accept, offers)`.

```blood
let kind: str = c.negotiate(["application/json", "text/html"]) ?? "application/json"
if c.content_type_is("application/json") { let .Some(body) = c.extract_body<vein.Json<NewTodo>>() else { return } }
```

### Error catchers

`e.catcher(status, h)` registers a handler for one `4xx`/`5xx` status; `e.catcher_default(h)`
covers any status `>= 400` without an exact catcher. The most recent catcher for a status wins.
Catchers run on both `VeinApp` and `VeinExchange` after the handler chain (or a rejection) and
before the response is built, for buffered replies and unmatched 404/405 replies. Before the
catcher runs the body and `Content-Type` are cleared (headers and status stay); the catcher can
read the triggering status with `c.catcher_status()` and write a new response with any `Context`
helper. Use `c.catcher_json(value)` to answer with `c.catcher_status()` and the JSON body, so one
catcher shared by `404` and `405` (or other statuses) keeps the triggering status instead of
overwriting it:

```blood
fn not_found(mut c: vein.Context) {
    c.catcher_json(NotFound { error: "no such route", status: c.catcher_status(), path: c.full_path() })
}
e.catcher(404u16, not_found)
e.catcher(405u16, not_found)
e.catcher_default(server_error)     // other statuses >= 400
```

### Lifecycle hooks

`e.on_startup(h)` / `e.on_shutdown(h)` register plain `fn(mut vein.Lifecycle)` hooks that run
once (in registration order) when the `VeinApp` / `VeinExchange` layer starts and after it stops,
in live servers and in-memory tests. Hooks cannot declare `needs`; the `Lifecycle` handle gives
them `l.set(key, value)` / `l.get::<T>(key)` / `l.remove(key)` on the shared store (visible to
handlers through `c.managed::<T>(key)`) and `l.config(key)` for the engine config snapshot.
`e.startup_hook_count()` / `e.shutdown_hook_count()` expose the registered counts. Startup
hooks run after the store snapshot (`Engine.set_store_file`) is loaded; shutdown hooks run before
the final store flush, so state they write is persisted.

```blood
fn boot(l: vein.Lifecycle) { l.set("started", "yes") }
e.on_startup(boot)
```

### Config files (TOML)

`e.apply_config_options(opts)` applies a `vein.ConfigOptions` value; `e.load_config_toml(text,
profile = "")` and `e.load_config_file(path, profile = "")` (needs `std.sys.Fs`) parse TOML
into it. Non-zero numeric fields update the pending `ServerConfig` (and `max_body`, `tick_ms`,
`method_not_allowed`, `ws_max_message`); `[config]` entries are merged into `e.cfg`; when
`profile` is non-empty the matching `[profiles.<profile>]` table is applied on top. Unknown
fields are ignored; malformed TOML or unknown profiles return `.Err(message)`. Both loaders
return `Result<(), str>` directly (match on the result; do not wrap the call in `try`, because the
compiler rejects `try` on a non-failing call).

```toml
max_body = 12345
max_conns = 64
[config]
app_name = "demo"
[profiles.production]
max_body = 99999
[profiles.production.config]
app_name = "prod"
```

`e.apply_env_config()` (needs `std.sys.Env`) overlays `VEIN_*` variables on the engine:
`VEIN_MAX_BODY`, `VEIN_MAX_CONNS`, `VEIN_DRAIN_MS`, `VEIN_IDLE_MS`, `VEIN_READ_PROGRESS_MS`,
`VEIN_WRITE_MS`, `VEIN_LINGER_MS`, `VEIN_LINGER_MAX_BYTES`, `VEIN_MAX_REQUESTS`,
`VEIN_MAX_CHUNKED_WIRE`, `VEIN_TICK_MS`, `VEIN_QUEUE_AT_CAP`, `VEIN_METHOD_NOT_ALLOWED`,
`VEIN_WS_MAX_MESSAGE` (unset/malformed ignored). Apply TOML first, then env, for standard
file < environment precedence. `vein.Engine.method_not_allowed_enabled(e)` reads the flag.

### File uploads (`multipart/form-data`)

`c.form_file(name)` returns the first uploaded file part named `name`, `c.form_files(name)`
returns all of them, and `c.post_form(name)` / `c.post_form_array(name)` / `c.multipart_value(name)`
read plain text fields of a multipart body (as well as urlencoded forms). A part is a `FormPart`:

```blood
pub struct FormPart {
    pub name: str,          // form field name
    pub filename: str,      // client file name ("" for plain fields)
    pub content_type: str,  // part Content-Type or ""
    pub data: Vec<u8>,      // raw bytes
}

fn upload(mut c: vein.Context) {
    let .Some(file) = c.form_file("avatar") else {
        c.string(400u16, "avatar is required")
        return
    }
    let saved_as: str = "uploads/${file.filename}"
    let declared_type: str = file.content_type.clone()
    c.save_uploaded_file(move file, saved_as.clone())   // layer writes the file after the chain
    c.json(201u16, Uploaded { path: saved_as, content_type: declared_type })
}
```

`c.save_uploaded_file(move file, dest_path)` queues the write; the `VeinApp` layer performs all
queued writes (through `std.sys.Fs.write`) after the handler chain finishes. If a write fails the
layer replaces the response with `500` and `failed to save uploaded file`. The multipart parser
is self-contained in `binding/multipart.blood` (boundary splitting, quoted boundaries, `filename`/`name`
parameters, per-part headers); malformed bodies yield the parts parsed so far.

**Streaming uploads to disk (`c.save_uploads`).** For large files, queue a post-chain upload plan
instead of copying parts into memory. After the handler chain returns (so `basic_auth`/CORS/etc.
middleware that aborts prevents any disk write), the layer scans the multipart body and writes
selected file parts to disk in 64 KiB chunks through a temp file and atomic rename, then answers
with JSON metadata:

```blood
fn upload(mut c: vein.Context) {
    c.save_uploads(201u16, vein.UploadConfig {
        dir: "uploads",                  // created recursively when missing
        fields: ["avatar"],              // empty = every file part
        max_file_bytes: 5_000_000u64,    // 0 = no per-file cap (server max_body still applies)
        keep_filenames: true,            // false = upload-<n>.bin
        prefix: "",                      // optional saved-name prefix
    })
}
```

The response body is `UploadBatch { files: Vec<UploadedFile> }`, each file carrying
`{ field, filename, path, content_type, size }`. Client file names are reduced to their base
name, unsafe characters become `_`, and collisions get a `-<n>` suffix before the extension.
Errors answer `400` `invalid multipart body`, `413` `uploaded file too large` (any file already
written in that batch is removed), or `500` `failed to save uploaded file`. This works on both
`VeinApp` and `VeinExchange`. Because `pkg/http` 0.0.23 still buffers the raw request body before
`Exchange.handle` (`BodyPlan.Spool` / `CompletedBody.Spooled` are reserved in this compiler),
vein no longer copies whole parts but the initial socket read is still buffered by `pkg/http`.

### Serving files from handlers (`c.file`)

`c.file(path)` (Gin's `c.File`) and `c.file_attachment(path, filename)` queue a file to be served
by the layer through `http.serve_file`: `HEAD`, `Range`, `ETag`/`If-None-Match`, content sniffing
and `404` for a missing file all behave like static mounts, and headers/Content-Disposition set
by the handler or middleware are kept. The layer needs `std.sys.Fs` (already required by
`VeinApp`; `std.sys.MemFs()` in tests).

### Cookies: attributes, signing and sessions

`c.set_cookie` / `c.set_cookie_secure` keep the fixed `HttpOnly; SameSite=Lax; Path=/` shape.
For full control build a `vein.Cookie` and call `c.set_cookie_with` (returns `false` for a
malformed name/value/attribute without touching the response):

```blood
c.set_cookie_with(vein.Cookie {
    name: "pref", value: "dark",
    path: "/app", domain: "example.com",
    max_age_secs: 3600i64,                 // < 0 -> Max-Age=0 + epoch Expires, 0 -> omit
    expires: "Wed, 21 Oct 2026 07:28:00 GMT",
    secure: true, http_only: true, same_site: .Strict, partitioned: true,
})
c.delete_cookie("pref", "/app", "example.com")   // Max-Age=0 + epoch Expires
```

`SameSite` is `.Default` (omit), `.Lax`, `.Strict` or `.None`; `vein.format_cookie(cookie)`
returns the header text for your own use.

**Signed cookies** use a BLAKE3 keyed MAC (constant-time compare) and hex-encode the value so
the cookie stays header-safe: `c.set_cookie_signed(name, value, secret, max_age_secs, secure)`,
`c.set_cookie_signed_with(cookie, secret)` and `c.cookie_signed(name, secret)` (which returns
`None` when the cookie is missing, tampered with, or signed using another secret). Free
functions: `vein.sign_cookie_value(value, secret)`, `vein.verify_cookie_value(signed, secret)`,
`vein.hex_encode(bytes)` / `vein.hex_decode(text)`.

**Key rotation:** `c.set_cookie_signed_ring(name, value, secrets, max_age_secs, secure)` signs
with `secrets[0]`; `c.cookie_signed_ring(name, secrets)` accepts a cookie signed by any secret in
the ring (current first, then previous keys); `vein.verify_cookie_value_ring(signed, secrets)`
is the free function. Rotate by putting the new secret first and keeping old secrets while
existing cookies age out.

**Encrypted (private) cookies** use ChaCha20-Poly1305 with a BLAKE3-derived key:
`c.set_cookie_private(name, value, secret, max_age_secs, secure)` generates a unique per-engine
nonce (counter + request clock sample) and writes hex `nonce || ciphertext || tag`;
`c.cookie_private(name, secret)` decrypts or returns `None` on tamper/wrong key. Ring versions:
`c.set_cookie_private_ring`, `c.cookie_private_ring`; raw helpers: `vein.seal_cookie_value(value,
secret, nonce12)`, `vein.open_cookie_value(sealed, secret)`. (TLS/crypto are pre-alpha and
unaudited; callers needing CSPRNG nonces can pass one to `seal_cookie_value` directly.)

**Sessions** are built in: `e.sessions(opts)` installs middleware (group-scoped like any other
middleware and snapshotted into routes registered after it). A session is a small string map
stored in the engine's shared store under an opaque 32-hex id carried in a cookie; with a
`secret` the cookie is signed, and tampered / expired / foreign cookies are ignored.

```blood
e.sessions(vein.SessionOptions {
    cookie_name: "app_sid", max_age_secs: 3600u64,
    path: "/", same_site: .Strict, secure: true, secret: "change-me",
    idle_timeout_secs: 1800u64,        // 0 disables idle expiry
})

fn login(mut c: vein.Context) {
    c.session_set("user", "ada")       // creates the session + cookie on demand
    c.session_regenerate()             // new id after login (the old one dies)
    c.string(200u16, "welcome")
}

fn me(mut c: vein.Context) {
    let user: str = c.session_get("user") ?? "anon"
    c.string(200u16, "hello $user")
}

fn logout(mut c: vein.Context) {
    c.session_destroy()                // deletes the data and sends Max-Age=0
}
```

Handler API: `session_get(key)`, `session_set(key, value)`, `session_remove(key)`,
`session_clear()`, `session_regenerate()`, `session_destroy()`, `session_id()`,
`session_is_new()`, `session_active()`. Routes without the middleware ignore these calls. The
cookie is emitted only when a session is created or regenerated.

### HTML templates

`e.template(name, html)` registers a template string (stored as route config, snapshotted per
route like `set_config`). `c.render_html(code, name, vars)` renders it with
`text/html; charset=utf-8` from a `Map<str, str>`; `c.render_template(code, name, data)` renders
from a rich `TemplateData` context. A missing template answers `500` `template not found: <name>`;
a parse/render error answers `500` `template error in <name>`.

| Tag | Meaning |
|---|---|
| `{{ key }}` | HTML-escaped value; dotted paths (`{{ user.name }}`) work; missing -> empty |
| `{{{ key }}}` | raw, unescaped value (trusted HTML) |
| `{{#if key}}...{{else}}...{{/if}}` | truthy branch (`false`, `0`, empty string/list/map are false); `{{else}}` optional |
| `{{#unless key}}...{{/unless}}` | inverted conditional |
| `{{#each items}}...{{/each}}` | iterate a list; `{{this}}`, item fields, `{{@index}}`, `{{@first}}`, `{{@last}}`; outer variables stay visible |
| `{{> name}}` | include another registered template with the current context (a missing partial is a render error) |
| `{{! comment }}` | ignored |

```blood
let data = vein.TemplateData.new()
data.text("title", "Todos")
data.list("todos", [
    vein.TemplateValue.object([("title", "Ship it"), ("done", "false")]),
    vein.TemplateValue.object([("title", "Write docs"), ("done", "true")]),
])
c.render_template(200u16, "todos", data)
```

`TemplateData` is an ordered map of names to `TemplateValue` (`Null`, `Str`, `Bool`, `Num`,
`List`, `Map`); setters: `text`, `number`, `flag`, `list`, `rows`, `set`; constructors:
`TemplateData.new()`, `TemplateData.from_map(vars)`, `TemplateValue.object(pairs)`,
`TemplateValue.strings(items)`. Re-assigning a key with a value of the same kind replaces it;
assigning a different kind to the same key (for example `data.text("error", "msg")` then
`data.flag("error", true)`) is recorded as a conflict (`data.conflicts()` lists the keys) and
`c.render_template` answers `500` `template error: conflicting template data for variable
'error' ...` instead of silently rendering the wrong branch. Plain `c.render_html(200u16, "index",
vars)` keeps working for flat string maps.

**Layouts:** `e.template_layout(name, layout)` renders `name`, places its output in `body`, and
renders `layout` with the same data (use `{{{ body }}}` in the layout); layouts can nest.

**Loading from disk** (`provide { std.sys.Host }` in `main`):

```blood
e.load_templates("templates")              // recursive; .html / .htm / .tmpl
e.load_template_glob("templates/*.html")   // one directory, * and ? wildcards
e.load_template_glob("templates/**/*.html")// recursive
e.template_layout("index", "base")
```

Template names are relative paths minus the extension (`templates/pages/about.html` ->
`pages/about`), so `{{> partials/nav}}` resolves naturally. `e.reload_templates()` re-reads
files into the engine config; `e.enable_template_reload(true)` makes the `VeinApp` /
`VeinExchange` layers re-read file-backed templates at the start of every request (development
auto-reload; call it before registering routes). `vein.html_escape(text)` is exposed for your
own rendering.

### Structured renderers

Typed values (`@derive(std.Json)`) can be rendered in other formats:

| Method | Content-Type | Shape |
|---|---|---|
| `c.xml_value(code, "root", value)` | `application/xml; charset=utf-8` | object fields -> elements, arrays -> repeated `<item>`, `null` -> empty element; escaped |
| `c.yaml_value(code, value)` | `application/x-yaml; charset=utf-8` | block-style YAML; nested maps/lists, JSON-printable scalars |
| `c.toml(code, value)` | `application/toml; charset=utf-8` | top-level keys, nested `[table]` sections, arrays of objects -> `[[table]]` |
| `c.csv(code, value)` | `text/csv; charset=utf-8` | array of objects -> header + rows (or array of arrays -> raw rows), RFC 4180 quoting, CRLF |
| `c.msgpack(code, value)` | `application/msgpack` | MessagePack binary (ints, floats, strings, arrays, maps) |
| `c.protobuf(code, bytes)` | `application/x-protobuf` | pre-encoded protobuf bytes (`pkg/proto` codecs); no schema-less struct serializer |

`c.xml(code, text)` / `c.yaml(code, text)` remain the raw-text helpers. Format conversion goes
through the same JSON value tree used by XML/YAML binding: `vein.xml_to_json(xml)` and
`vein.yaml_to_json(yaml)` parse into JSON text (`None` for malformed input). XML conventions:
attributes and child elements become fields, a wrapper whose children all share one tag name is
a list, scalar text is coerced to number/boolean when it matches JSON grammar, and the root
element name is dropped. YAML covers block mappings/sequences, flow `[]`/`{}` collections,
quoted and plain scalars, comments and `---`/`...` markers (not anchors, tags or multi-line
block scalars). CSV rendering expects an array of objects (or arrays) at the top level, and
TOML expects an object.

## Built-in middleware

- `vein.logger` — access logger; `vein.default()` installs it for you. It measures the chain with
  `std.perf.now_ns` and logs `[vein] METHOD PATH -> STATUS (Nus)` through the layer's stderr
  flush.
- `e.basic_auth(user, password)` — adds HTTP Basic auth to the current (group-scoped) middleware
  stack. Accepted requests get the username in `c.must_get("user")` (Gin's `AuthUserKey`);
  failures answer `401` with `WWW-Authenticate: Basic realm="Authorization Required"`.
- `e.cors(allow_origins)` — CORS middleware. `allow_origins` is a comma-separated list of allowed
  origins or `"*"`. Allowed `Origin` requests get `Access-Control-Allow-Origin` (and
  `Vary: Origin` for explicit lists); `OPTIONS` preflight requests (carrying
  `Access-Control-Request-Method`) get allowed methods, the requested headers echoed back,
  `Access-Control-Max-Age: 600`, and are answered `204` without running the handler. Use it at
  engine level so preflight for every path (including unknown ones) is answered.
- `e.request_id()` — echoes a valid incoming `X-Request-ID` (1..=128 bytes) or assigns
  `req-<n>`, sets it as the `X-Request-ID` response header, and stores it under the
  `"request_id"` context key.
- `e.secure_headers()` — sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and
  `Referrer-Policy: no-referrer` unless the handler already set each header.
- `e.gzip()` / `e.gzip_with(level, min_size)` — gzip response compression (`std.compress.gzip`).
  Compresses buffered responses only when the client accepts gzip (`Accept-Encoding: gzip`, honoring
  `q=0` and `*`), the body is at least `min_size` bytes (default `512`), the content type is
  compressible, and no `Content-Encoding` is already set. Adds `Content-Encoding: gzip` and
  `Vary: Accept-Encoding`; `HEAD`, `204`/`304`, `c.file`, and chunked streams are left alone.
- `e.body_limit(bytes)` — per-route/per-group request body limit. Requests whose
  `Content-Length` or buffered body exceeds `bytes` get `413` `{"error":"request body too large"}`
  without running the handler. The server-level `Engine.set_max_body` limit still applies first.
- `e.timeout_ms(ms)` — cooperative request timeout: if the handler chain runs longer than `ms`,
  the buffered response is replaced with `504` `{"error":"request timeout"}`. Handlers run
  synchronously on the reactor thread and cannot be preempted mid-run, so a slow handler finishes
  and its result is discarded. The budget is stored under `timeout_ms`; handlers can check
  `c.timeout_remaining_ms()`.
- `e.rate_limit(requests_per_second, burst)` / `e.rate_limit_global(...)` — token-bucket rate
  limiting backed by `pkg/ratelimit`, keyed by `c.real_client_ip()` (or one global bucket).
  Rejected requests get `429`, `Retry-After`, and `{"error":"rate limit exceeded"}`. Limiter state
  lives in the engine's shared telemetry table and is capped at 4096 buckets (cleared when full).
  When no trusted proxy is configured `c.real_client_ip()` returns `""`, so forwarding headers
  cannot be rotated to open fresh buckets; all such requests share the limiter's `"unknown"`
  bucket. Configure `set_trusted_proxies` when (and only when) the server sits behind proxies that
  overwrite/append `X-Forwarded-For` and cannot be reached directly by clients.
- `e.basic_accounts([BasicAccount { user, password }, ...])` — HTTP Basic auth that accepts any
  configured account; sets `"user"` and `"auth_method": "basic"`. `e.basic_auth(user, password)`
  still guards a single account.
- `e.api_keys([...])` / `e.api_keys_header(header_name, [...])` — API-key auth (`X-API-Key` by
  default), constant-time key comparison; failures answer `401` `{"error":"unauthorized"}`.
  Accepted requests get `"api_key"` and `"auth_method": "api_key"`.
- `e.jwt_hs256(secret, issuer, audience)` / `e.jwt_auth(JwtAuthConfig { ... })` — JWT Bearer auth
  backed by `pkg/jwt` (HMAC `HS256`/`HS384`/`HS512` or `EdDSA` with a Base64 Ed25519 public key).
  Verifies signature, algorithm allowlist, `exp`, optional `iss`/`aud`/`typ`, and leeway; sets
  `"user"` (the `sub`), `"jwt.sub"`, `"jwt.iss"`, `"jwt.aud"`, `"jwt.jti"`, and
  `"auth_method": "bearer"`. Failures answer `401` with a `WWW-Authenticate: Bearer ...` challenge.
  JWT verification uses the wall-clock time sampled when the request started (`c.now_unix()`).
- `e.csrf()` / `e.csrf_with(CsrfConfig { ... })` — double-submit-cookie CSRF protection. Safe
  methods (`GET`/`HEAD`/`OPTIONS`/`TRACE`) ensure a token cookie (readable by JavaScript,
  `SameSite=Lax`) and expose it through `c.csrf_token()`. Unsafe methods must echo the cookie in
  the configured header (`X-CSRF-Token` by default) or form field (`_csrf`); otherwise they get
  `403` `{"error":"invalid csrf token"}`.
- `e.set_trusted_proxies("127.0.0.1,10.0.0.0/8")` - configures trusted proxy IPs/CIDRs (IPv4 and
  IPv6, or `"*"`). `c.real_client_ip()` walks `X-Forwarded-For` right to left and returns the first
  address that is not a trusted proxy, so client-spoofed leftmost entries are ignored (falling
  back to `X-Real-IP` when `X-Forwarded-For` is absent). **Without trusted proxies
  `c.real_client_ip()` returns `""`** and ignores forwarding headers completely, because they are
  client-controlled. `c.client_ip()` still returns the leftmost `X-Forwarded-For` entry (or
  `X-Real-IP`) for display/legacy use; do not key security decisions on it when directly
  exposed. (`pkg/http`'s buffered request has no peer address, so resolution is header-derived:
  configure trusted proxies only when the service sits behind them and is not directly
  reachable.)
- `e.structured_logger()` — JSON access log through `c.log`: one `AccessLogRecord` per request
  (`ts_unix_ms`, `method`, `path`, `route`, `status`, `duration_us`, `duration_ms`, `client_ip`,
  `request_id`, `user`, `user_agent`, `bytes`). `vein.access_log_record(c, elapsed_ns)` builds the
  record for custom sinks.
- `e.metrics("/metrics")` — Prometheus metrics via `pkg/metrics`: instrumented routes (registered
  after `e.metrics`) record `http_requests_total{method,route,status}` and
  `http_request_duration_seconds{method,route}`; `GET /metrics` serves Prometheus text exposition
  (`text/plain; version=0.0.4; charset=utf-8`). `e.metrics_middleware()` adds instrumentation
  without the scrape route; `e.metrics_text()` and `c.metrics_scrape()` expose the text directly.
- `e.tracing("service-name")` — OpenTelemetry server spans via `pkg/otel`: extracts W3C
  `traceparent`/`tracestate`, starts a `.Server` span `"METHOD route"` with HTTP attributes, sets
  `.Error` on `5xx` (else `.Ok`), writes the finished span's `traceparent` to the response, and
  buffers spans in an in-memory `otel.BatchProcessor` (`Engine.take_spans` / `Context.take_spans`
  drain them for tests or a custom OTLP exporter).
- `e.cors_with(CorsConfig { ... })` — full CORS policy: `allow_origins`, `allow_methods`
  (default `GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS`, or `["*"]`), `allow_headers` (default
  echoes `Access-Control-Request-Headers`, fallback `Content-Type, Authorization`; `["*"]` echoes),
  `expose_headers`, `allow_credentials` (wildcard origins are reflected as the request `Origin`
  when credentials are enabled), and `max_age_secs` (`0` omits `Access-Control-Max-Age`). Disallowed
  preflight methods answer `204` without CORS headers. `e.cors(origins)` remains the shorthand with
  default methods/headers.
- **Recovery has no counterpart.** Blood runtime traps (bounds, overflow, ...) are not
  recoverable and exit the process; handlers have no `fails` clause, so vein avoids trapping on
  request data and answers `4xx` responses instead (`bind_json`, `param`, ...).

Writing your own middleware is just a function `fn(mut c: vein.Context)` passed to `e.use(...)`,
`g.use(...)`, or `e.handle(method, path, [mw, ..., handler])`.

## Serving

```blood
vein.run(move e, ":8080")                  // all IPv4 interfaces (also "", "8080", "0.0.0.0:8080")
vein.run(move e, "127.0.0.1:8080")         // loopback only ("localhost:8080" also works)
vein.run_on_signals(move e, ":8080")       // + SIGINT/SIGTERM start a graceful drain
vein.run_with(move e, ":8080", tick)       // + tick hook every ServerConfig.tick_ms
vein.run_on_signals_with(move e, ":8080", tick)   // both
```

`run` / `e.run(addr)` need `std.sys.Net`, `std.sys.Poll`, `std.sys.Clock`, and `std.sys.Stdio`
(provide `std.sys.Host` in `main`) and fail with `vein.Error` (`Error.BadAddr`,
`Error.RouteConflict`, `Error.ServeFailed`). The `_on_signals` variants also need
`std.sys.Signals` (also part of `std.sys.Host`) and watch `SIGINT` + `SIGTERM`.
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

### Server configuration (`ServerConfig`)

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

### Graceful shutdown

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

## Streaming, SSE and WebSocket (Exchange layer)

`VeinApp` wraps `pkg/http`'s buffered `http.App` layer. Chunked responses, live Server-Sent
Events and WebSocket upgrades need the streaming-capable `http.Exchange` layer, so vein ships a
second layer — `VeinExchange` — over the same `Engine`/`Context` pipeline, served by
`Engine.run_exchange`:

```blood
let e = vein.new()
e.use(vein.logger)
e.sse("/events/:room", sse_events)          // live text/event-stream
e.websocket("/ws/:room", ws_echo)           // RFC 6455 WebSocket
e.get("/stream", stream_lines)              // chunked Outcome.Pull response

provide {
    std.sys.Host,
    std.tasks.PoolTasks,
    http.SseHub.MemoryWithKey(key, http.SseHubConfig {}),   // or http.SseHub.Memory(...)
} {
    let port: str = std.sys.Env.var("PORT") ?? ":8080"
    vein.run_exchange(move e, port)?
}
```

`run_exchange` needs the caller to provide an `http.SseHub` (`http.SseHub.None` works when no
SSE routes are used; `MemoryWithKey` is infallible, `Memory` draws a key from `std.sys.Random` -
part of `std.sys.Host` - and may fail `std.sys.IoError`). It also needs `Net`, `Poll`, `Clock`,
`Stdio`, `Fs`, `Random`, `TlsRoots` and `Dns` - all provided by `std.sys.Host`. Under the hood
`run_exchange` drives `pkg/http`'s poll reactor itself (`Reactor.dispatch_exchange_sockets`,
`flush`, `take_detached`), wires `http.PipeLane.Live` (with `http.DnsLookup` and the proxy
default from `default_proxy_pipe_config`, or `Engine.set_pipe_config`) so reverse-proxy routes
work through `Outcome.Pipe`, and builds and runs without the Linux-only `io_uring` path.

Everything from `VeinApp` works unchanged on `VeinExchange`: routing, groups, middleware, config,
state store, static files, `c.file`, uploads, redirects, 404/405 handling (and renders as
`Outcome.Reply`).

### Reverse proxying (`Context.proxy` + `Outcome.Pipe`)

A handler can splice an upstream HTTP response back through the server's shared poller instead
of buffering it in the handler:

```blood
fn proxy_api(mut c: vein.Context) {
    let id: str = c.param("id")
    c.proxy("http://127.0.0.1:9000/api/items/$id")       // same method/body, forwarded headers
}

fn proxy_custom(mut c: vein.Context) {
    c.proxy_with(vein.ProxyRequest {
        url: "http://127.0.0.1:9000/audit",
        method: Option.Some(http.Method.Post),
        headers: [("X-Source", "gateway")],              // merged over forwarded headers
        body: Option.Some(std.bytes.of_str("{}")),       // replaces the incoming body
        forward_headers: true,
        forward_body: false,
    })
}

e.get("/api/items/:id", proxy_api)
e.post("/audit", proxy_custom)
```

- `c.proxy(url)` forwards the incoming method, end-to-end headers and body. `c.proxy_with` takes
  a `ProxyRequest` for a custom method/headers/body or selective forwarding.
- Hop-by-hop and transport headers are always dropped from forwarded requests: `Host`,
  `Connection`, `Keep-Alive`, `Proxy-*`, `TE`, `Trailer`, `Transfer-Encoding`, `Upgrade`,
  `Content-Length`, `Expect`, `Accept-Encoding`. Extra `headers` replace forwarded ones with the
  same name (case-insensitively). An invalid header name/value or empty URL answers
  `502 invalid proxy request`.
- `VeinExchange` returns `Outcome.Pipe { upstream, flight }`; under `Engine.run_exchange*`
  `http.PipeLane.Live` streams the upstream response (status, end-to-end headers, body) back
  with backpressure and upstream keep-alive pooling. The upstream response fully owns the reply:
  headers/status set on `Context` after `c.proxy` are not merged onto the spliced response.
  Under `VeinApp` (buffered layer) or `PipeLane.None` (for example `http.call_exchange` tests) a
  queued proxy answers `501`.
- `default_proxy_pipe_config()` allows plain `http://` and private-IP upstreams (a reverse proxy
  usually targets localhost / a private service) with `pkg/http`'s default in-flight limit. Call
  `e.set_pipe_config(http.PipeConfig { client: http.ClientReactorConfig { allow_http: true,
  allow_private_ips: false }, max_in_flight: 64u64 })` (any field omitted keeps its default) when
  proxying client-influenced targets, and `e.pipe_config()` reads the setting back.

### Chunked responses (`c.stream_begin` / `c.stream_write`)

```blood
fn feed(mut c: vein.Context) {
    c.stream_begin(200u16, "text/plain; charset=utf-8")   // status + Content-Type
    c.stream_write("first ")
    c.stream_write("second ")
    c.stream_write_bytes(b"third")
}
```

`VeinExchange` answers with `Outcome.Pull`: each queued chunk is written as its own HTTP chunk
(HTTP/1.1 `Transfer-Encoding: chunked`), and headers set on `c` are sent on the response head.
On the buffered `VeinApp` layer such routes simply answer with an empty body.

**Producer routes (lazy chunks).** When chunks should be produced only as the client pulls,
register a route-level producer callback:

```blood
fn chunks(step: u64, mut sink: vein.StreamSink) -> bool {
    if step >= 3u64 { return false }
    let line: str = ""
    line.push("chunk ")
    line.push_u64(step)
    line.push(";")
    sink.write(line)
    true
}

e.get_stream("/lazy", 200u16, "text/plain; charset=utf-8", chunks)
e.route_stream("POST", "/export", 200u16, "text/plain", chunks)
```

The middleware chain runs per request (auth / CORS still apply and may abort). The producer is
called by `Exchange.pull` with step `0`, `1`, ... and a fresh `StreamSink` (`write(text)`,
`write_bytes(data)`, `is_empty()`, `take()`); return `true` to continue or `false` to finish
(returning `false` with bytes written flushes that final chunk). Nothing is queued until pulled.
Producers are top-level function pointers (they cannot capture locals), so keep per-connection
state in the step index or the engine store. Status `code` and default `Content-Type` come from
the registration; middleware headers and content type set before the response are preserved.

### Server-Sent Events (`Engine.sse` + `vein.publish`)

```blood
fn sse_events(mut c: vein.Context) {
    let room: str = c.param("room")
    c.sse_topic("room/$room")              // default topic: the route pattern
    c.header_set("X-Stream", "yes")        // copied onto the SSE response head
}

// From any task that holds the SseHub service (main, a ticker task, a handler-free publisher):
let delivered: u64 = vein.publish("room/demo", "tick", "42")
```

- Each connection runs the route's middleware chain + handler once. If the chain aborts or
  answers a non-`200` status that response is returned as usual (for example `basic_auth`
  rejecting with `401`). Otherwise `SseHub.subscribe(conn, topic)` is called and the connection
  switches to a live stream with `Content-Type: text/event-stream` (no-cache). Per-connection
  tuning: `c.sse_heartbeat(millis)` enables keep-alive comment heartbeats, and
  `c.sse_queue_limit(bytes)` bounds unsent buffered bytes before the client is disconnected
  (default 256 KiB).
- `vein.publish(topic, event, data)` queues one SSE frame for every subscriber on `topic` and
  returns how many accepted it. Frames are flushed by the reactor loop (the hub's wake handle
  wakes it, so publishing from another task works immediately). Slow clients are disconnected by
  the hub's queue bound.
- **Publishing from handlers:** `c.publish_event(topic, event, data)` queues a frame on the
  request (`c.published_event_count()` reports how many). `VeinExchange` publishes queued frames
  after the handler chain and catchers finish, before the response is built, through
  `vein.publish` (or with numeric ids and `Last-Event-ID` replay when `e.set_sse_replay(n)` is
  enabled). Handlers need no `SseHub` service for this; `VeinApp` (buffered layer) discards the
  events.
- **Event ids and `Last-Event-ID` replay:** `e.set_sse_replay(n)` (before registering routes)
  retains the last `n` events per topic. Publish through a publisher created with
  `let pub = e.event_publisher()`: `pub.publish(topic, event, data)` assigns the next numeric id
  for the topic, retains the event, sends a frame `{ id, event, data }`, and returns the id.
  Share it across tasks with `pub.share()` and release each handle with `pub.release()` (linear,
  like `Shutdown`). When an SSE request carries `Last-Event-ID: <n>`, the Exchange layer
  subscribes and immediately queues every retained event of the resolved topic with an id
  greater than `n`, in order. `vein.publish` keeps sending id-less frames and leaves the replay
  log untouched.
- Because SseHub is mutex-guarded and wakes the poll loop, a background task can publish on a
  timer while the server runs — see `examples/stream/main.blood`:

```blood
let feed = fork {
    let n: u64 = 0u64
    loop {
        match try std.tasks.sleep(std.time.millis(1000i64)) { .Ok(_) => {}, .Err(_) => break }
        n += 1u64
        let msg: str = ""; msg.push_u64(n)
        let _ = vein.publish("room/demo", "tick", msg)
    }
}
let run_res: Result<(), vein.Error> = try vein.run_exchange(move e, port)
let _ = std.tasks.Task.cancel(move feed)
```

### WebSocket (`Engine.websocket` + `WsConn`)

```blood
fn ws_echo(mut ws: vein.WsConn) {
    if ws.kind() is .Open {                        // handshake completed
        let room: str = ws.param("room")
        ws.send_text("welcome to $room")
    } else if ws.kind() is .Text {
        let t: str = ws.text()
        if t == "bye" {
            ws.send_text("goodbye")
            ws.close(1000u16, "done")
        } else {
            ws.send_text("echo:$t")
        }
    } else if ws.kind() is .Binary {
        let d: [u8] = ws.data()
        let n: u64 = d.len
        ws.send_text("bin:$n")
    }
}
```

- **Handshake:** engine middleware (and any group middleware) runs first during the upgrade
  request; aborting or answering a non-`200` status rejects the upgrade as a normal HTTP reply
  (`basic_auth` -> `401`). A request without a valid WebSocket upgrade (`Upgrade: websocket`,
  `Connection: upgrade`, valid 24-char `Sec-WebSocket-Key`) answers `400 invalid websocket
  handshake`. On success the layer answers `101 Switching Protocols` with
  `Sec-WebSocket-Accept` computed from the client key (via `pkg/http`'s
  `websocket_accept_key`).
- **Handler:** `fn(mut ws: WsConn)` is called once with `WsEvent.Open`, then once per complete
  text or binary message, and finally with `WsEvent.Close` when the peer initiates the close
  handshake (`ws.close_code()` / `ws.close_reason()` report the peer's status code and reason;
  `1005` when the close frame had no code). Outgoing frames are queued with `ws.send_text`,
  `ws.send_binary`, `ws.ping`, and `ws.close(code, reason)` (queued sends before `close` are
  flushed first; a registered close reply skips the automatic code echo).
- **Subprotocols and size limits:** `e.websocket_protocol(path, "chat.v1", h)` selects the
  subprotocol from the client's `Sec-WebSocket-Protocol` offer and returns
  `Sec-WebSocket-Protocol: chat.v1` on the `101` head when offered (otherwise no subprotocol).
  `e.set_websocket_max_message(bytes)` changes the 1 MiB per-message limit (larger messages close
  with `1009`).
- **Compression (`permessage-deflate`, RFC 7692):** `e.set_websocket_deflate(true)` makes
  WebSocket handshakes accept a client's `Sec-WebSocket-Extensions: permessage-deflate` offer and
  answer `permessage-deflate; server_no_context_takeover; client_no_context_takeover` (offers
  constraining `server_max_window_bits` are declined; the extension is disabled by default). Both
  directions are per-message raw DEFLATE (`std.compress.deflate`) with no context takeover:
  compressed incoming frames (RSV1 set on the start frame, including fragmented messages) are
  inflated under the configured `max_message` limit and text payloads are re-validated as UTF-8;
  outgoing text/binary messages are compressed when that makes them smaller (RSV1 set) and sent
  uncompressed otherwise. Control frames are never compressed. Invalid compressed data or invalid
  UTF-8 closes with `1007 invalid payload`; RSV1 without negotiation closes with `1002`.
  `ws.deflate_enabled()` reports whether the current connection negotiated compression. This works
  in both the blocking and non-blocking WebSocket session loops.
- **Request snapshot accessors on `WsConn`:** `ws.param(name)`, `ws.query(key)` /
  `ws.query_or(key, fallback)`, `ws.header(name)`, `ws.key(key)` / `ws.must_key(key)` (context
  keys set by middleware during the handshake, e.g. `"user"` after `basic_auth`),
  `ws.config(key)`, `ws.path()`, `ws.route_pattern()`, plus the shared state store
  (`ws.store_get<T>`, `ws.store_set<T>`) so sessions can persist data across connections.
- **Topics and broadcasts:** `ws.subscribe(topic)` / `ws.unsubscribe(topic)` /
  `ws.subscribed_topics()` manage this session's broadcast subscriptions (stored with the session,
  surviving across events). `ws.broadcast(topic, text)` queues a text message for every session
  subscribed to `topic`, and `c.ws_broadcast(topic, text)` does the same from an ordinary HTTP
  handler (no `WsConn` needed). The Exchange poll loop delivers queued broadcasts on its next
  turn as text frames to each subscribed live session (permessage-deflate aware) and drops
  topics with no subscribers; sessions that are closing are skipped.
  ```blood
  // in a WebSocket handler:
  if ws.kind() is .Open { ws.subscribe("project/${ws.param("id")}") }
  if ws.kind() is .Text && ws.text() == "ping" { ws.broadcast("lobby", "pong") }
  // in an HTTP handler:
  c.ws_broadcast("project/${project.id}", "task.created ${task.id}")
  ```
- **Frame handling:** client frames must be masked (else close `1002`); pings get an automatic
  pong; fragmented text/binary messages are reassembled across continuation frames; messages
  above 1 MiB close with `1009`; malformed frames close with `1002`; the client close frame is
  answered and the session ends.
- **Concurrency:** `VeinExchange.on_upgrade` hands each upgraded socket to the poll loop in
  `serve_exchange_poll`, which drives it **non-blockingly** from its own `std.sys.Poller`
  (`websocket/driver.blood`): non-blocking reads/writes, per-connection inboxes for partial frames,
  pending-output buffers with write interest, and handlers invoked synchronously on the reactor
  thread through `WsControl.invoke` for each event (`Open`, each complete message, `Close`).
  Many WebSocket sessions, SSE streams and ordinary HTTP requests therefore run concurrently on
  one `run_exchange` server. While any WebSocket session is open, the reactor wait is capped at a
  few milliseconds so the socket poller is serviced promptly; normal reactor events (HTTP, SSE
  publishes) still wake it immediately. As with HTTP handlers, a WebSocket handler must not block
  — it is called on the reactor thread and returns quickly after queueing its replies.

### Testing Exchange routes in memory

Provide `VeinExchange` (plus the layer's needs) and use the `x*` request helpers, which run
through `http.call_exchange`:

```blood
test "stream" {
    let e = vein.new()
    e.get("/stream", feed)
    e.sse("/events/:room", sse_events)
    provide { std.sys.Stdio.Null, std.sys.MemFs(), std.sys.Clock.Live, std.sys.Net.Live, http.SseHub.None, vein.VeinExchange(move e) } {
        let r = vein.xget("/stream")
        assert r.text() == "first second third"
        let s = vein.xget("/events/abc")
        assert s.header("Content-Type") == .Some("text/event-stream")
    }
}
```

| Helper | Meaning |
|---|---|
| `vein.xget(target)` | `GET` via `call_exchange` |
| `vein.xrequest(method, target, opts)` | any method; `RequestOptions { headers, body }` via labels |
| `vein.xrequest_json(method, target, json)` / `vein.xpost_json(target, json)` | JSON body |

SSE subscribe/publish can be checked directly: with `http.SseHub.MemoryWithKey(...)` provided,
call `Exchange.handle` for an SSE route and then assert `http.SseHub.subscriber_count(topic)`,
`vein.publish(topic, event, data)`, and `http.SseHub.drain_pending()` (see
`tests/exchange_tests.blood`). WebSocket handshakes cannot complete under single-shot `call_exchange`
(it reports `IncompleteResponse`); `tests/websocket_live_tests.blood` drives `run_ws_session` over a
loopback TCP pair instead (open, echo, binary, state, ping/pong, fragmented message, close), and
also exercises the non-blocking driver (`websocket/driver.blood`).

## Testing in memory

Every test in this package drives the real router, `Context`, middleware, and `http` request
parser/serializer without sockets:

```blood
test "ping" {
    let e = vein.new()
    e.get("/ping", ping)
    provide { std.sys.Stdio.Null, std.sys.MemFs(), std.sys.Clock.Live, vein.VeinApp(move e) } {
        let r = vein.get("/ping")
        assert r.status == 200
        assert r.text() == "pong"
    }
}
```

Inside the `provide` block the engine (and its state store) persists, so multi-request flows
share state; `std.sys.Stdio.Null` silences log output, `std.sys.Clock.Live` feeds the wall-clock
time each request samples for JWT expiry, structured logs, and tracing (any clock layer works,
for example `std.sys.Clock.Fixed`), and `std.sys.MemFs()` provides the filesystem the `VeinApp`
layer needs for static routes (use `std.sys.Host` / `std.sys.SystemFs` when you want the real
disk). In a static-file test the same `MemFs` is visible to the test body,
so files are created with `std.sys.Fs.make_dir_all("/pub")?` and
`std.sys.write_text("/pub/hello.txt", "hello")?` before calling `vein.get("/assets/hello.txt")`.

Request helpers (need the provided `http.App`, i.e. `vein.VeinApp`):

| Helper | Meaning |
|---|---|
| `vein.get(target)` | `GET` request |
| `vein.post_json(target, json)` | `POST` with `Content-Type: application/json` |
| `vein.request(method, target, opts)` | any method; `opts: RequestOptions { headers, body }` via labels |
| `vein.request_json(method, target, json)` | any method with a JSON body |

```blood
let r = vein.request(
    "POST", "/form",
    headers: "Content-Type: application/x-www-form-urlencoded",
    body: "name=Ada+Lovelace&tag=a&tag=b",
)
```

`TestResponse` fields: `status: u16`, `headers: Vec<(str, str)>`, `body: Vec<u8>`,
`error: Option<str>`. Methods: `r.text()`, `r.json<T>()`, `r.header(name)`, `r.ok()`,
`r.is(status)`.

### Live server tests (ephemeral port + SSE/WebSocket clients)

`server/testkit.blood` drives a real server over loopback sockets when the in-memory helpers are
not enough (chunked bodies, SSE fan-out, WebSocket framing, middleware on the upgrade request).
Pass a free function that builds the engine (`fn() -> Engine`) plus a closure that runs against
the started server:

```blood
fn build_app() -> vein.Engine {
    let e = vein.new()
    e.get("/ping", ping)
    e.websocket("/ws/:room", ws_echo)
    e
}

test "live ping and websocket" {
    provide {
        std.sys.Host,
        std.tasks.PoolTasks,
        http.SseHub.MemoryWithKey(std.crypto.SipKey.from_bytes([7u8; 16]), http.SseHubConfig {}),
    } {
        let ok = vein.live_serve_exchange(build_app, |srv: vein.LiveServer| -> bool {
            if vein.live_get(srv, "/ping").status != 200u16 { return false }
            let .Ok(ws) = vein.ws_dial(srv, "/ws/demo") else { return false }
            defer vein.ws_close(move ws, 1000u16, "done")
            vein.ws_send_text(mut ws, "hi")
            vein.ws_recv_text(mut ws, 2_000u64) == .Some("echo:hi")
        })
        assert ok == .Some(true)
    }
}
```

- `vein.live_serve(build, body)` serves the buffered `VeinApp` layer (`Engine.run_with`; needs
  `{ std.sys.Host, std.tasks.PoolTasks }`); `vein.live_serve_exchange(build, body)` serves
  `VeinExchange` (`Engine.run_exchange_with`; also needs an `http.SseHub`).
- Both pick a free `127.0.0.1` port, wait until the listener accepts connections, run `body` in
  the caller's task (`@inline`, so assertions and local state work), then signal the server's
  tick hook to stop, join the server task, and return `Option<T>` (`None` if no port could be
  bound or the listener never became ready).
- The engine is built inside the server task by the `fn() -> Engine` builder, because a
  non-`Copy` `Engine` cannot be moved into a `fork` job.

| Helper | Meaning |
|---|---|
| `srv.port`, `srv.addr()`, `srv.url(target)`, `srv.ws_url(target)` | ephemeral port and URL strings (`127.0.0.1:<port>`, `http://...`, `ws://...`) |
| `vein.live_get(srv, target)` / `vein.live_post_json(srv, target, json)` | live HTTP requests (`Connection: close`) |
| `vein.live_request(srv, method, target, headers, body)` | any method; `headers: Vec<(str, str)>`, `body: str`; chunked replies are decoded |
| `LiveResponse` | `status: u16`, `headers`, `body`, `error: Option<str>`; `.text()`, `.json<T>()`, `.header(name)`, `.ok()`, `.is(status)` (mirrors `TestResponse`) |
| `vein.sse_open(srv, target)` / `vein.sse_open_with(srv, target, headers)` | open `GET` with `Accept: text/event-stream` and read the response head; returns `Option<SseClient>` whose `status`/`headers` expose non-`200` replies such as `401` |
| `vein.sse_next(mut sse, timeout_ms)` | next `http.SseEvent` (`event`, `data`, `id`, `retry`) within the timeout; `None` on timeout, EOF or a rejected handshake |
| `vein.sse_close(move sse)` / `sse.header(name)` | close the connection; first header named `name` |
| `vein.ws_dial(srv, target, protocol?, headers?)` | `Result<http.WsConn, http.WsConnError>` from `pkg/http`'s WebSocket client (host resolved locally; cleartext loopback allowed); rejected upgrades surface as `Err(WsConnError.Protocol(WsError.BadUpgrade { status, .. }))` |
| `vein.ws_send_text(mut ws, text)` / `ws_send_binary(mut ws, data)` / `ws_send_ping(mut ws, data)` | send one masked frame; `true` on success |
| `vein.ws_next(mut ws, timeout_ms)` | next `http.WsEvent` (`Message`, `Ping`, `Pong`, `Closed`) |
| `vein.ws_recv_text` / `ws_recv_binary` / `ws_recv_close` | next text message (`Option<str>`), binary message (`Option<Vec<u8>>`), or close `(code, reason)` (`1005` no status, `1006` abnormal EOF) |
| `vein.ws_close(move ws, code, reason)` | closing handshake with `code`/`reason` (falls back to `1000`) and socket close |

The returned `http.WsConn` is the live client from `pkg/http` (`next_event(deadline)`,
`send_text`, `close`, `abort`, `protocol_cloned()`), so protocol details such as subprotocols and
ping/pong stay available beyond the convenience helpers. `tests/live_testkit_tests.blood` covers
the whole set: buffered + exchange servers, chunked responses, SSE auth rejection and publish,
WebSocket subprotocols, rejected upgrades and two concurrent sockets; the lower-level
`tests/websocket_live_tests.blood` keeps exercising the frame codec and poll driver directly.

## Examples

- `examples/hello/main.blood` - `/ping` (JSON) and `/hello/:name` (text) with a custom 404 handler;
  served with `vein.run_on_signals` so Ctrl-C drains cleanly.
- `examples/todo/main.blood` - JSON REST CRUD over the shared store: list, create, read, update,
  delete, with validation and the logger middleware.
- `examples/notes_api/main.blood` - **reference production-shaped API**: typed extractors
  (`BearerToken`, `Query`, `Uri`, `Validated<NewNote>`/`Validated<UpdateNote>`), typed rejections,
  404 catcher, startup lifecycle hook + typed engine state, auth middleware, pagination/tag
  filtering, JSON/text negotiation, and the full middleware stack (request id, structured log,
  secure headers, CORS, gzip, body limit, rate limit, Prometheus metrics, tracing). See
  `examples/README.md` for curl walkthroughs and `examples/notes_api/tests.blood`.
- `examples/templates/main.blood` - server-rendered HTML with a layout, partial, loop/conditional,
  escaped vs raw values, and a static CSS asset through `e.static_dir`.
- `examples/stream/main.blood` - `run_exchange_on_signals_with` server with an SSE room
  (`/events/:room`, one `tick` event per second from the tick hook), an echo WebSocket
  (`/ws/:room`), a chunked `/stream` response, and `/shutdown` for a graceful stop (WebSocket
  sessions receive `1001 going away`).
- `examples/auth/main.blood` - Basic-auth group (`/admin/stats`), Bearer-token middleware (`/me`),
  API-key middleware (`/secret`), and `POST /login` issuing `token-<user>`.
- `examples/uploads/main.blood` - `POST /files` multipart upload saved with `c.save_uploaded_file`,
  a store-backed listing, and inline/attachment downloads through `c.file` /
  `c.file_attachment` (`?download=1`).
- `examples/sessions/main.blood` - cookie sessions over the shared store: `POST /login` sets an
  HttpOnly `sid` cookie, `require_session` guards the `/account` group, `POST /account/logout`
  revokes the session and expires the cookie.
- `examples/tls/main.blood` - HTTPS via `pkg/http`'s `BoundServer.run_tls` + `pkg/tls` (TLS 1.3
  only; pre-alpha and unaudited). Loads `TLS_CERT` / `TLS_KEY` PEM files (see the file header
  for the `openssl` commands), serves `VeinExchange` with `run_tls_on_signals`; buffered replies
  and chunked streams work, WebSocket upgrades are not supported on this path (`501`).

Every example folder with behavior beyond the obvious has in-memory tests (`hello/`, `todo/`,
`notes_api/`, `templates/`, `stream/`, `auth/`, `uploads/`, `sessions/` each ship `tests.blood`).

```sh
blood test                      # whole workspace (vein + vein.examples)
blood check && blood lint
blood bench                     # micro-benchmarks in bench/benchmarks.blood
blood build vein.examples.todo.main -o todo.exe
PORT=:8080 ./todo.exe
blood build vein.examples.stream.main -o stream.exe
PORT=:8080 ./stream.exe         # curl -N http://localhost:8080/events/demo
```

## Benchmarks

`bench/benchmarks.blood` holds `blood bench` micro-benchmarks for vein's pure hot paths. `blood
bench` functions cannot declare `needs`, so the layer-based request path (`VeinApp` /
`VeinExchange` + `http.call_req`) is not benchmarked; instead the suite covers the work handlers
and setup do around routing:

| Benchmark | What it measures |
|---|---|
| `bench_route_register` | building an engine and registering 100 routes |
| `bench_group_register` | building an engine with 10 groups of 4 routes |
| `bench_route_list` | `Engine.route_list()` over 100 routes |
| `bench_pattern_to_router` | translating `:param` / `*wildcard` patterns to router form |
| `bench_pattern_join` | joining a group prefix and route path |
| `bench_clean_path` | collapsing `//`, `.` and `..` segments |
| `bench_decode_segment` | percent-decoding a path segment |
| `bench_method_lookup` | `method_from_name("GET")` |
| `bench_json_encode` / `bench_json_decode` | `std.json` encode / decode of a small struct |
| `bench_context_handler` | building a `Context` and running one `c.json` handler |
| `bench_context_middleware` | a `Context` through three middleware around a handler |
| `bench_context_param_query` | `Context` with a `:id` route param and query lookups |

```sh
blood bench                     # run every bench_* function
blood bench -k context          # filter by name
blood bench --save base         # save a baseline, then:
blood bench --compare base      # fails (exit 2) when instructions/allocations/copies rise
```

Sample run on Windows x86-64 (`blood bench`, `-O3`, median ns/iter): `bench_context_handler`
~170 ns, `bench_context_middleware` ~285 ns, `bench_context_param_query` ~172 ns,
`bench_json_encode` ~15 ns, `bench_json_decode` ~23 ns, `bench_pattern_to_router` ~163 ns,
`bench_clean_path` ~164 ns, `bench_method_lookup` ~11 ns, `bench_route_register` ~46 us,
`bench_group_register` ~18 us, `bench_route_list` ~2.2 us. Numbers depend on the machine;
compare runs on the same host with `--save`/`--compare`.

## Cookbook

Short recipes for common jobs; the runnable versions live in `examples/`.

### JSON API with validation and shared state

```blood
@derive(std.Json, std.Eq, std.Show)
pub struct NewTodo { pub title: str }

pub fn create_todo(mut c: vein.Context) {
    let .Some(input) = c.bind_json<NewTodo>() else { return }   // 400 + abort on bad JSON
    let title: str = input.title.trim().clone()
    if title.len() == 0u64 {
        c.abort_with_json(422u16, ErrorBody { error: "title is required" })
        return
    }
    let items: TodoList = c.store_get_or("todos", move TodoList { items: [] })
    let todo: Todo = Todo { id: items.items.len() + 1u64, title, done: false }
    items.items.push(todo.clone())
    c.store_set("todos", items)                                  // JSON in the engine-wide store
    c.json(201u16, todo)
}
```

`c.store_*` is shared by every route and request handled by the engine (and by WebSocket
handlers through `ws.store_get`/`ws.store_set`). Full CRUD, 404/422 handling and updates are in
`examples/todo/main.blood`.

### Authenticating requests

```blood
// Built-in Basic auth on a group; accepted requests see c.must_get("user").
e.group("/admin") { mut g =>
    g.basic_auth("admin", "s3cret")
    g.get("/stats", admin_stats)
}

// Per-route chain: your own middleware calls c.next() or aborts.
fn require_bearer(mut c: vein.Context) {
    if c.get_header("Authorization").starts_with("Bearer ") {
        c.set("user", "ada")
        c.next()
    } else {
        c.abort_with_json(401u16, ErrorBody { error: "bearer token required" })
    }
}
e.handle("GET", "/me", [require_bearer, me])
```

`examples/auth/main.blood` adds a login endpoint and an API-key middleware. Beyond these basics the
middleware folder ships `basic_accounts`, `api_keys`, `jwt_hs256`/`jwt_auth`, `csrf`,
`rate_limit`, `body_limit`/`timeout_ms`, `cors_with`, trusted proxies, `structured_logger`,
`metrics` and `tracing` (see [Built-in middleware](#built-in-middleware)).

### Cookie sessions

1. On `POST /login`, create a session id, store the user in the shared store
   (`c.store_set("session/$sid", SessionUser { user })`) and send
   `c.set_cookie("sid", sid, 3600u64)` (HttpOnly, SameSite=Lax, Path=/).
2. Add a middleware to the guarded group that reads `c.cookie("sid")`, loads
   `c.store_get<SessionUser>("session/$sid")`, sets `c.set("user", ...)` and calls `c.next()`
   (otherwise `c.abort_with_json(401u16, ...)`).
3. On logout, `c.store_delete("session/$sid")` and send an expired cookie
   (`c.header_add("Set-Cookie", "sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax")`).

The complete flow with tests is `examples/sessions/main.blood` + `examples/sessions/tests.blood`.

### Uploads and downloads

```blood
pub fn upload_file(mut c: vein.Context) {
    let .Some(file) = c.form_file("file") else {
        c.abort_with_json(400u16, ErrorBody { error: "file part is required" })
        return
    }
    let name: str = safe_file_name(file.filename)          // strip directories, allow [A-Za-z0-9._-]
    let size: u64 = file.data.len()
    let content_type: str = file.content_type.clone()
    let dest: str = "uploads/$name"                        // create the directory before serving
    c.save_uploaded_file(move file, dest)                  // written after the handler chain
    c.json(201u16, Uploaded { name, size, content_type })
}

pub fn get_file(mut c: vein.Context) {
    let path: str = "uploads/${c.param("name")}"
    if c.query_or("download", "") == "1" {
        c.file_attachment(path, "report.txt")              // Content-Disposition: attachment
    } else {
        c.file(path)                                       // HEAD, Range, ETag, 404 handled
    }
}
```

`c.form_files(name)` returns every part with that name, and `c.multipart_value(name)` /
`c.post_form(name)` read plain text fields. `examples/uploads/main.blood` is the runnable version.

### Streaming, SSE and WebSockets

Serve with `vein.run_exchange` (or `run_exchange_on_signals`) and provide `http.SseHub`:

- chunked text: `c.stream_begin(200u16, "text/plain")` then `c.stream_write(...)` /
  `c.stream_write_bytes(...)`;
- SSE: `e.sse("/events/:room", h)`, choose the topic with `c.sse_topic("room/$room")` (default:
  the route pattern), then push events from any task with `vein.publish(topic, event, data)`;
- WebSockets: `e.websocket("/ws/:room", fn(mut ws: vein.WsConn))`, handle `ws.kind()`
  (`Open`/`Text`/`Binary`/`Close`) and reply with `ws.send_text` / `send_binary` / `ping` /
  `close`; middleware runs on the upgrade request and can reject it with a normal HTTP reply.

`examples/stream/main.blood` combines all three on one server; the [Exchange layer](#streaming-sse-and-websocket-exchange-layer)
section documents subprotocols, size limits, heartbeats and concurrency.

### Static files and templates

```blood
fn index(mut c: vein.Context) {
    let vars: Map<str, str> = Map.new()
    vars.insert("name", c.query_or("name", "world"))
    c.render_html(200u16, "index", vars)
}

e.static_dir("/assets", "./public")                         // GET /assets/*filepath + /assets index
e.static_file("/favicon.ico", "./public/favicon.ico")
e.template("index", "<h1>Hello {{ name }}</h1>")
e.get("/", index)
```

Static mounts are ordinary routes: the middleware stack at registration time applies (auth,
CORS, logger) and may abort before a file is served.

### Graceful shutdown and server tuning

```blood
e.set_server_config(vein.ServerConfig { drain_ms: 10_000u64, max_conns: 256u64, ..vein.ServerConfig.default() })
provide { std.sys.Host } {
    let _ = vein.run_on_signals(move e, ":8080")            // SIGINT/SIGTERM start the drain
}
```

An external `Shutdown` handle (`let stop = e.shutdown_handle()` before `run*`) or a handler
calling `c.request_shutdown()` trigger the same drain: stop accepting, finish in-flight replies
within `drain_ms`, close SSE streams and send WebSocket sessions `1001 going away`. See
[Serving](#serving) for every `ServerConfig` field.

### HTTPS

`Engine.run*` serves plain HTTP; `examples/tls/main.blood` wraps `VeinExchange` with `pkg/http`'s
`BoundServer.run_tls` and a `pkg/tls` server identity loaded from PEM files (TLS 1.3 only;
Blood's TLS stack is pre-alpha and unaudited). The example's header has the `openssl` commands
for a local test CA + leaf certificate; WebSocket upgrades are not supported on that path.

### Testing your handlers

- In-memory (fast, no sockets): `provide { std.sys.Stdio.Null, std.sys.MemFs(), vein.VeinApp(move e) }`
  then `vein.get`, `vein.post_json`, `vein.request`; for streaming routes use
  `vein.VeinExchange(move e)` and `vein.xget` / `vein.xrequest`.
- Over real sockets (SSE, WebSockets, middleware on upgrades): `vein.live_serve` /
  `vein.live_serve_exchange` with `live_*`, `sse_*` and `ws_*` helpers (see
  [Live server tests](#live-server-tests-ephemeral-port--ssewebsocket-clients)).
- Outbound calls: `pkg/http`'s `http.Client.Stub` answers requests in memory, and
  `http.ClientFetch` dials real hosts with `allow_http` / `allow_private_ips` enabled for tests.


## Differences from Gin

| Gin | Vein |
|---|---|
| `gin.Default()` / `gin.New()` | `vein.default()` / `vein.new()` |
| `e.GET("/users/:id", h)` | `e.get("/users/:id", h)` (lowercase, Blood style) |
| `e.Group("/api")` returning `*RouterGroup` | `e.group("/api") { mut g => ... }` scoped block |
| `e.Use(mw...)` | `e.use(mw)` or `e.use_all([...])` |
| `gin.H{"k": v}` | `@derive(std.Json)` structs (typed JSON) |
| `c.JSON`, `c.String`, `c.Data`, `c.Redirect`, `c.Status`, `c.Header` | `c.json`, `c.string`, `c.data`, `c.redirect`, `c.status`, `c.header_set` / `c.header_add` |
| `c.Param`, `c.Query`, `c.DefaultQuery`, `c.GetHeader`, `c.PostForm`, `c.Cookie` | `c.param`, `c.query`, `c.query_or`, `c.get_header`, `c.post_form`, `c.cookie` |
| `c.Set` / `c.Get` (`any` value) | `c.set` / `c.get` (string values; `set_u64`/`get_u64` helpers) |
| `c.ShouldBindJSON` / `c.BindJSON` | `c.should_bind_json<T>()` / `c.bind_json<T>()` |
| `c.ShouldBindQuery` / `c.ShouldBind` (form) | `c.should_bind_query<Q>()` / `c.should_bind_form<Q>()` (and `bind_query` / `bind_form`) with a `@derive(http.Query)` struct |
| `c.ShouldBindUri` / `c.ShouldBindHeader` | `c.bind_uri<Q>()` / `c.bind_header<Q>()` (`@derive(http.Query)`; headers normalized to snake_case) |
| `c.ShouldBind` / `c.Bind` (content type) | `c.should_bind<T>()` / `c.bind<T>()` for `T: std.Json + http.Query` (JSON, form, multipart, XML, YAML, TOML, MessagePack, BSON) |
| `c.ShouldBindXML` / `XML`, `YAML`, `TOML`, `MsgPack`, `BSON` | `c.bind_xml<T>()`, `c.bind_yaml<T>()`, `c.bind_toml<T>()`, `c.bind_msgpack<T>()`, `c.bind_bson<T>()` (and `should_bind_*`) |
| `c.ShouldBindPlain` (plain binding) | `c.bind_plain()` / `c.should_bind_plain()` -> `Option<str>` (UTF-8 body) |
| `c.ShouldBindWith(&proto.Message)` (protobuf) | `c.bind_protobuf()` / `decode_protobuf(bytes)` -> schema-less `ProtoMessage` field accessors + JSON projection |
| `binding.Binding.Validator` / `default_validator` | `@derive(vein.Validate)` (`required`, `min`, `max`, `min_len`, `max_len`), `c.validate(value)`, `c.bind_validated<T>()` |
| `form_mapping.go` / multipart file fields | `@derive(vein.Form)` + `c.bind_form_mapped<F>()` (typed text via `FormValue`, `std.time.Duration`/`Timestamp`/`Date`, uploaded `FormPart` fields, nested/flat structs, custom converters) |
| `c.FormFile` / `c.SaveUploadedFile` / `c.MultipartForm` | `c.form_file(name)` / `c.form_files(name)` -> `FormPart`, `c.save_uploaded_file(file, path)`, `c.multipart_value(name)`, `c.post_form(name)` |
| `c.File` / `c.FileAttachment` | `c.file(path)` / `c.file_attachment(path, filename)` |
| `c.IndentedJSON` / `c.AsciiJSON` / `c.SecureJSON` / `c.JSONP` | `c.json_pretty` / `c.json_ascii` / `c.json_secure` / `c.jsonp` |
| `c.Stream` / `c.SSEvent` (streaming) | `c.stream_begin` + `c.stream_write` (`Outcome.Pull` on `VeinExchange`); SSE via `e.sse(path, h)` + `c.sse_topic(topic)` + `vein.publish(topic, event, data)` |
| WebSocket handlers (gorilla/gin-contrib) | `e.websocket(path, fn(mut ws: WsConn))` — `ws.kind()` (`Open`/`Text`/`Binary`), `ws.text()`, `ws.data()`, `ws.send_text`, `ws.send_binary`, `ws.ping`, `ws.close` |
| `e.Run(":8080")` for streaming routes | `vein.run_exchange(move e, ":8080")` with a provided `http.SseHub` (plus `run_exchange_with`, `run_exchange_on_signals`, `run_exchange_on_signals_with`) |
| `srv.Shutdown(ctx)` + `signal.Notify` | `e.set_server_config(...)`, `e.shutdown_handle()` / `c.request_shutdown()` / `run_on_signals` / tick `Stop`, draining within `ServerConfig.drain_ms` (`http.Server` timeouts map to `ServerConfig` fields) |
| `c.XML` / `c.YAML` (rendering) | `c.xml(code, text)` / `c.yaml(code, text)` (raw text; no struct serializer in std) |
| `e.LoadHTMLGlob` + `c.HTML` | `e.template(name, html)` + `c.render_html(code, name, vars)` (`{{ key }}` placeholders, HTML-escaped) |
| `c.AbortWithStatusJSON` | `c.abort_with_json` |
| `c.SetCookie` | `c.set_cookie` / `c.set_cookie_secure` |
| `e.Static` / `e.StaticFS` / `e.StaticFile` | `e.static_dir(prefix, dir)` / `e.static_file(url_path, file_path)` |
| `e.RedirectTrailingSlash` (on by default) | `e.set_redirect_trailing_slash(true)` (off by default) |
| `e.RedirectFixedPath` | `e.set_redirect_fixed_path(true)` (off by default) |
| `e.NoRoute`, `e.NoMethod` | `e.no_route(h)`, `e.no_method(h)` + `e.set_handle_method_not_allowed(true)` |
| `gin.BasicAuth(accounts)` | `e.basic_auth(user, password)` (group-scoped) |
| `gin.Logger()` | `vein.logger` / `vein.default()` |
| (gin-contrib CORS, RequestID, secure headers) | `e.cors(origins)`, `e.request_id()`, `e.secure_headers()` |
| `e.Routes()` | `e.route_list()` |

Not implemented in this version (outside-vein blockers are tracked in
[`TODO_LATER.md`](TODO_LATER.md): async/resumable handlers, socket-level request streaming,
Tower-style layers, trap recovery/load shedding, and others):

- **HTTP/2 edges:** HTTP/2 is served as cleartext prior knowledge (`Engine.run_h2`, concurrent
  connections + multiplexed streams) and over TLS 1.3 with ALPN `h2` (`Engine.run_h2_tls`,
  concurrent established connections; handshakes serialize on the accept path); SSE/WebSocket
  streaming upgrades, HTTP/2 WebSocket/CONNECT tunnels and HTTP/3 (`pkg/http.h3`) are not wired
  in yet. `pkg/tls` is pre-alpha and unaudited.
- **TLS path:** `Engine.run_tls*` serves HTTP/1.1 over TLS 1.3; WebSocket upgrades are not
  supported on that path (per `pkg/http`'s `BoundServer.run_tls`).
- **Unix `run_unix` on this Windows compiler** hits `pkg/http`'s `io_uring` BIR lowering issue
  (see `TODO_LATER.md`).
- **WebSocket extensions beyond `permessage-deflate`** - permessage-deflate is implemented with
  `server_no_context_takeover; client_no_context_takeover`; context takeover and other
  extensions are not negotiated, and compression is opt-in via `e.set_websocket_deflate(true)`.
- **Piped responses and `Context` headers** - `Context.proxy` hands the response fully to the
  upstream through `Outcome.Pipe`; headers/status set on `Context` after queuing a proxy are not
  merged onto the spliced reply, and `VeinApp` / `PipeLane.None` contexts answer `501`.
- **XML / YAML edge coverage:** the vein-owned XML/YAML binding + renderer parsers cover the
  common subset described above (XML attributes/elements/repeated tags; YAML block + flow
  collections, comments, quoted scalars); `bind_toml` / `bind_msgpack` / `bind_bson` /
  `bind_protobuf` and the codec bundle live in `binding/` (see the Binding section).
- **Gin middleware that needs captured state** — stored closures in Blood cannot capture values,
  so parameterized middleware is configured through engine config or methods like `basic_auth`,
  `cors`; `Recovery` has no counterpart because Blood traps are fatal and uncatchable.
- **`http.serve_exchange` on this compiler:** Blood 0.0.23 fails to lower `pkg/http`'s Linux
  `io_uring` exchange loop on Windows (`BIR ... UseUninit`), which is why `run_exchange` drives
  the poll reactor itself.

