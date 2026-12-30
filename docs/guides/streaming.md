# Streaming, SSE, WebSockets and proxying

`VeinApp` wraps `pkg/http`'s buffered `http.App` layer. Chunked responses, live Server-Sent
Events and WebSocket upgrades need the streaming-capable `http.Exchange` layer, so vein ships a
second layer, `VeinExchange`, over the same `Engine`/`Context` pipeline, served by
`Engine.run_exchange`:

```blood
let e = vein.new()
e.use(vein.logger)
e.sse("/events/:room", sse_events)          // live text/event-stream
e.websocket("/ws/:room", ws_echo)           // RFC 6455 WebSocket
e.get("/stream", stream_lines)              // chunked Outcome.Pull response

provide {
    std.sys.Host,
    tls.Unaudited,                                          // or another tls.Tls layer
    std.tasks.PoolTasks,
    http.SseHub.MemoryWithKey(key, http.SseHubConfig {}),   // or http.SseHub.Memory(...)
} {
    let port: str = std.sys.Env.var("PORT") ?? ":8080"
    vein.run_exchange(move e, port)?
}
```

`run_exchange` needs the caller to provide an `http.SseHub` (`http.SseHub.None` works when no
SSE routes are used; `MemoryWithKey` is infallible, `Memory` draws a key from `std.sys.Random` -
part of `std.sys.Host` - and may fail `std.sys.IoError`) and a `tls.Tls` layer (provide
`tls.Unaudited`, or `tls.Disabled` for plaintext-only services). It also needs `Net`, `Poll`,
`Clock`, `Stdio`, `Fs`, `Random`, `TlsRoots` and `Dns` - all provided by `std.sys.Host`. Under the hood
`run_exchange` drives `pkg/http`'s poll reactor itself (`Reactor.dispatch_exchange_sockets`,
`flush`, `take_detached`), wires `http.PipeLane.Live` (with `http.DnsLookup` and the proxy
default from `default_proxy_pipe_config`, or `Engine.set_pipe_config`) so reverse-proxy routes
work through `Outcome.Pipe`, and builds and runs without the Linux-only `io_uring` path.

Everything from `VeinApp` works unchanged on `VeinExchange`: routing, groups, middleware, config,
state store, static files, `c.file`, uploads, redirects, 404/405 handling (and renders as
`Outcome.Reply`).

## Reverse proxying (`Context.proxy` + `Outcome.Pipe`)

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

## Chunked responses (`c.stream_begin` / `c.stream_write`)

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
On the buffered `VeinApp` layer such routes simply answer with an empty body. With
`Engine.compress` / `compress_with` installed, queued `stream_write` chunks are compressed as
one body in the negotiated encoding (brotli, zstd, gzip or deflate); lazy producer routes built with
`stream_from` / `route_stream` are left untouched.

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

## Server-Sent Events (`Engine.sse` + `vein.publish`)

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
- **Multi-threaded servers:** `run_exchange_threads*` shards share one SSE hub. Provide
  `vein.SseHubThreaded(http.SseHubConfig {})` instead of `http.SseHub.Memory` when SSE routes
  exist: each shard claims it for its own reactor, connections are tagged by the owning shard
  thread, and `vein.publish` / `Context.publish_event` / `EventPublisher.publish` fan frames out
  to every subscriber shard and wake the owner reactors. Standard `http.SseHub.Memory` is
  single-reactor and fails closed for multi-shard SSE. The event id and `Last-Event-ID` replay
  log live in the shared engine store, so replay works across shards too. See
  [Serving](serving.md#multi-threaded-serving-exchange-shards).
- Because SseHub is mutex-guarded and wakes the poll loop, a background task can publish on a
  timer while the server runs; see `examples/stream/main.blood`:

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

## WebSocket (`Engine.websocket` + `WsConn`)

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
  publishes) still wake it immediately.
- **Multi-threaded servers:** `run_exchange_threads*` (and `run_exchange_workers_threads*`)
  runs one reactor and WebSocket poller per shard over a shared listener and a shared
  `vein.ws.Hub`. Rooms, pub/sub topics, presence, recovery sessions and `ClusterNode` federation
  therefore span shards; `WsConn.subscribe` / `Context.ws_broadcast` also mirror legacy
  broadcast subscriptions through the shared Hub so broadcasts reach sessions on every shard.
  See [Serving](serving.md#multi-threaded-serving-exchange-shards).
- As with HTTP handlers, a WebSocket handler must not block:
  the framework invokes it synchronously on the reactor thread and it returns quickly after
  queueing its replies. Blood worker threads and structured tasks created in `main` are separate
  and can be used for background work, but the handler contract itself has no await or resume
  step.

## Testing Exchange routes in memory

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
