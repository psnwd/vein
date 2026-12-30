# Cookbook

Short recipes for common jobs; the runnable versions live in `examples/`.

## JSON API with validation and shared state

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

## Authenticating requests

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
`metrics` and `tracing` (see [Built-in middleware](middleware.md)).

## Cookie sessions

1. On `POST /login`, create a session id, store the user in the shared store
   (`c.store_set("session/$sid", SessionUser { user })`) and send
   `c.set_cookie("sid", sid, 3600u64)` (HttpOnly, SameSite=Lax, Path=/).
2. Add a middleware to the guarded group that reads `c.cookie("sid")`, loads
   `c.store_get<SessionUser>("session/$sid")`, sets `c.set("user", ...)` and calls `c.next()`
   (otherwise `c.abort_with_json(401u16, ...)`).
3. On logout, `c.store_delete("session/$sid")` and send an expired cookie
   (`c.header_add("Set-Cookie", "sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax")`).

The complete flow with tests is `examples/sessions/main.blood` + `examples/sessions/tests.blood`.

## Uploads and downloads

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

## Streaming, SSE and WebSockets

Serve with `vein.run_exchange` (or `run_exchange_on_signals`) and provide `http.SseHub` plus a
`tls.Tls` layer (`tls.Unaudited` or `tls.Disabled`):

- chunked text: `c.stream_begin(200u16, "text/plain")` then `c.stream_write(...)` /
  `c.stream_write_bytes(...)`;
- SSE: `e.sse("/events/:room", h)`, choose the topic with `c.sse_topic("room/$room")` (default:
  the route pattern), then push events from any task with `vein.publish(topic, event, data)`;
- WebSockets: `e.websocket("/ws/:room", fn(mut ws: vein.WsConn))`, handle `ws.kind()`
  (`Open`/`Text`/`Binary`/`Close`) and reply with `ws.send_text` / `send_binary` / `ping` /
  `close`; middleware runs on the upgrade request and can reject it with a normal HTTP reply.

`examples/stream/main.blood` combines all three on one server; the [streaming guide](streaming.md)
section documents subprotocols, size limits, heartbeats and concurrency.

## Static files and templates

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

## Graceful shutdown and server tuning

```blood
e.set_server_config(vein.ServerConfig { drain_ms: 10_000u64, max_conns: 256u64, ..vein.ServerConfig.default() })
provide { std.sys.Host } {
    let _ = vein.run_on_signals(move e, ":8080")            // SIGINT/SIGTERM start the drain
}
```

An external `Shutdown` handle (`let stop = e.shutdown_handle()` before `run*`) or a handler
calling `c.request_shutdown()` trigger the same drain: stop accepting, finish in-flight replies
within `drain_ms`, close SSE streams and send WebSocket sessions `1001 going away`. See
[Serving](serving.md) for every `ServerConfig` field.

## HTTPS

`Engine.run*` serves plain HTTP; `examples/tls/main.blood` wraps `VeinExchange` with `pkg/http`'s
`BoundServer.run_tls` and a `tls.Server` handle created with `tls.Tls.open_server(ServerConfig)`
while `tls.Unaudited` is provided, using a server identity loaded from PEM files (TLS 1.3 only;
Blood's TLS stack is pre-alpha and unaudited). The example's header has the `openssl` commands
for a local test CA + leaf certificate; WebSocket upgrades are not supported on that path.

## Testing your handlers

- In-memory (fast, no sockets): `provide { std.sys.Stdio.Null, std.sys.MemFs(), vein.VeinApp(move e) }`
  then `vein.get`, `vein.post_json`, `vein.request`; for streaming routes use
  `vein.VeinExchange(move e)` and `vein.xget` / `vein.xrequest`.
- Over real sockets (SSE, WebSockets, middleware on upgrades): `vein.live_serve` /
  `vein.live_serve_exchange` with `live_*`, `sse_*` and `ws_*` helpers (see
  [live server tests](testing.md#live-server-tests-ephemeral-port--ssewebsocket-clients)).
- Outbound calls: `pkg/http`'s `http.Client.Stub` answers requests in memory, and
  `http.ClientFetch` dials real hosts with `allow_http` / `allow_private_ips` enabled for tests.
