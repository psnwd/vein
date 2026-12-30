# Testing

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

## Live server tests (ephemeral port + SSE/WebSocket clients)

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
        tls.Unaudited,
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
  `VeinExchange` (`Engine.run_exchange_with`; also needs an `http.SseHub` and a `tls.Tls` layer
  such as `tls.Unaudited`). The `ws_*` client helpers also need a `tls.Tls` layer.
  `vein.live_serve_exchange_workers(build, body)` serves `Engine.run_exchange_workers_with` and
  additionally needs an `http.WorkerHandler` layer (worker routes dispatch to it by
  `meta.route_id`; see [Serving](serving.md#worker-routes-os-thread-offload)).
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
| `vein.live_request_bytes(srv, method, target, headers, body)` | same with a raw `[u8]` body (`Content-Length` added automatically); `vein.live_post_bytes(srv, target, content_type, body)` is the `POST` shorthand |
| `vein.live_post_multipart(srv, target, boundary, fields, files)` / `vein.live_multipart_body(...)` | builds and sends a multipart form from `(name, value)` text fields and `vein.LiveFile { field, filename, content_type, data }` entries (`LiveFile` values JSON-style copy) |
| `vein.live_client(srv)` / `LiveClient` | stateful client with a cookie jar and redirect following (up to `max_redirects`, default 5); `.get`, `.post_json`, `.request`, `.request_bytes`, `.post_multipart`; `.cookie(name)`, `.set_cookie(name, value)`, `.clear_cookies()`, `.cookie_count()`. Cookies from `Set-Cookie` are stored and sent on later calls, deletions (`Max-Age=0`) remove them, `303` (and `301`/`302` on non-GET) switches to `GET`, and `307`/`308` preserve method and body |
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

## Production-readiness suite

`tests/production_readiness_tests.blood` is kept separate from ordinary unit tests and can be run
on its own:

```sh
blood test tests/production_readiness_tests.blood --timeout 60
```

It covers concurrent `RateLimitBackend` check/increment and snapshot/merge, concurrent
`CircuitBreaker` half-open probes and success/failure races, deterministic limiter clock
boundaries and rollback, and parent-child W3C trace identity. The components take explicit
timestamps (`now_ms` / `now_ns`) rather than reading a real clock, so boundary tests do not use
sleeps.
