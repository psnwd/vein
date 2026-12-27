# WebSocket engine (`vein.ws`)

Pure-Blood WebSocket engine built into Vein under the `vein.ws` namespace, implementing RFC 6455.
It has no Go code and only needs Blood's `std` library (it does not depend on `pkg/http`).

The engine is split into layers so applications can use only what they need:

| Layer | Files | Responsibility |
| --- | --- | --- |
| Protocol | `websocket/frame.blood`, `websocket/handshake.blood`, `websocket/compression.blood` | Frame codec, incremental parser, message reassembly, RFC 6455 handshake, optional `permessage-deflate` |
| Connection | `websocket/queue.blood`, `websocket/connection.blood` | Bounded outbound queue, backpressure policy, connection state machine, heartbeat and close handshake |
| Hub | `websocket/hub.blood` | Shared registry of connections, rooms, prepared broadcast payloads and metrics |
| Server | `websocket/server.blood` | Poll-reactor adapter over `std.sys.Net` / `std.sys.Poll` that drives a `Hub` for you |
| Tests | `tests/ws_engine_*_tests.blood` | Protocol, connection and live loopback server tests |

## Protocol support

- Frame parsing/encoding: FIN, RSV1 (when deflate is negotiated), opcodes, 7/16/64-bit payload
  lengths, masking and unmasking, strict control-frame rules.
- Fragmented messages across arbitrary byte chunks with interleaved control frames.
- Strict UTF-8 validation for text and close reason payloads (skipped on compressed frames until
  after decompression).
- Close validation: code ranges, no-status close, payload length, echo of peer close frames,
  protocol error close codes (1002/1007/1009).
- Handshake: `parse_upgrade_head`, `parse_http_head`, `validate_upgrade`, `build_upgrade_response`,
  `handshake_error_response`, `accept_upgrade`, `Sec-WebSocket-Accept` calculation, version/origin
  validation, subprotocol negotiation.
- `permessage-deflate`: disabled by default; enable with `HandshakeConfig.enabled_deflate` and
  negotiate through `negotiate_deflate` (no-context-takeover response).
- No HTTP dependency: HTTP parsing is limited to the upgrade request head.

## Connection engine

`Connection` is transport-independent. The caller feeds received bytes with timestamps and drains
encoded server frames to write to a socket:

```blood
let cfg: vein.ws.ConnectionConfig = vein.ws.ConnectionConfig {
    ping_interval_ms: 0u64,
    max_queue_messages: 256u64,
    max_queue_bytes: 1_048_576u64,
    backpressure: .DropOldest,
}
let conn: vein.ws.Connection = vein.ws.Connection.new(1u64, cfg, 0u64)

let events: Vec<vein.ws.ConnEvent> = vein.ws.Connection.feed_rx(mut conn, rx_bytes, 500u64)
for ev in move events {
    match ev {
        .Message { message } => { /* text via vein.ws.Message.text(message) */ },
        .Ping { payload } => { /* pong is queued automatically; event is informational */ },
        .Close { code, reason, peer } => { /* close echo/ack already queued */ },
        .Error { error } => { /* close frame with the mapped code is queued */ },
        .Closed { reason } => { /* remove from transport and hub */ },
        _ => {},
    }
}
let out: Vec<u8> = vein.ws.Connection.next_outbound(mut conn, 0u64)
let ticks: Vec<vein.ws.ConnEvent> = vein.ws.Connection.tick(mut conn, 1000u64)
```

Defaults (`ConnectionConfig`):

| Setting | Default | Notes |
| --- | --- | --- |
| `expect_masked` | `true` | Server-side connections expect masked client frames |
| `max_message` | 1 MiB | Reassembled message cap, closes with 1009 |
| `max_frame` | `0` | Uses `max_message` when zero |
| `deflate` | `false` | Enabled only when negotiated |
| `deflate_min_size` | 128 | Smaller payloads are sent uncompressed |
| `max_queue_messages` / `max_queue_bytes` | 256 / 1 MiB | Bounds per connection; `0` is unlimited |
| `backpressure` | `.DisconnectSlowClient` | See below |
| `ping_interval_ms` | 30000 | `0` disables periodic pings |
| `pong_timeout_ms` | 10000 | Close with 1001 `pong timeout` after a missed pong |
| `close_timeout_ms` | 5000 | Bound on the close handshake |
| `idle_timeout_ms` | `0` | Disabled by default |
| `max_lifetime_ms` | `0` | Disabled by default |

### Backpressure policies

`OutboundQueue` bounds both message count and total encoded bytes. `Connection.send_*` returns an
`EnqueueOutcome`:

| Policy | Behavior when full |
| --- | --- |
| `.DisconnectSlowClient` | Returns `.Disconnect`; connection moves to `.Closed` with `.QueueOverflow` |
| `.DropNewest` | Drops the incoming message, returns `.DroppedNewest`, connection stays open |
| `.DropOldest` | Removes oldest queued frames until the incoming one fits; returns `.DroppedOldest { messages, bytes }` |
| `.BlockWithTimeout` | Returns `.WouldBlock` so the caller can wait or close the slow client |

Ping and close frames use forced control enqueueing so handshakes can complete even when the data
queue is full. Queue/send counters are exposed through `OutboundQueue` and `Connection` accessors.

### Heartbeat and timeouts

`Connection.tick(mut conn, now_ms)` sends periodic pings, enforces `pong_timeout_ms`, idle
timeouts, maximum lifetime and the close handshake deadline. All close paths go through
`start_close` and queue a close frame (when still open) plus emit a `.Close` event and eventually a
`.Closed { reason }` event. Close reasons: `.Normal`, `.PeerClose`, `.LocalClose`, `.ProtocolError`,
`.InvalidPayload`, `.MessageTooBig`, `.QueueOverflow`, `.PongTimeout`, `.IdleTimeout`,
`.MaxLifetime`, `.CloseTimeout`, `.TransportError`.

## Hub

`Hub` wraps `Shared<Mutex<HubState>>`. Clone handles with `Hub.share(hub)` and release every handle
with `Hub.release(handle)`. Connections are registered by id:

```blood
let hub: vein.ws.Hub = vein.ws.Hub.new()
let id: u64 = vein.ws.Hub.open(hub, cfg, now_ms)
let _ = vein.ws.Hub.join_room(hub, id, "lobby")

let events: Vec<vein.ws.ConnEvent> = vein.ws.Hub.feed(hub, id, rx_bytes, now_ms)
let _ = vein.ws.Hub.tick_all(hub, now_ms)

// Encode once, enqueue into each recipient's queue.
let prepared: vein.ws.PreparedMessage = vein.ws.prepare_text("hello room")
let report = vein.ws.Hub.broadcast_prepared(hub, prepared, now_ms)
let room_report = vein.ws.Hub.broadcast_prepared_room(hub, "lobby", prepared, now_ms)
let except_report = vein.ws.Hub.broadcast_prepared_except(hub, prepared, id, now_ms)
let bytes: Vec<u8> = vein.ws.Hub.next_outbound(hub, id, 0u64)
```

`broadcast_*` returns a `BroadcastReport` (`recipients`, `enqueued`, `dropped`, `disconnected`)
and updates `Hub.stats(hub)` (`HubStats` plus per-connection `ConnectionSnapshot`). Connections that
close, are removed, or are disconnected by backpressure are dropped from rooms automatically.

## Server adapter

`Server` owns a non-blocking listener, a poller, a `Hub` and per-socket state:

```blood
provide { std.sys.Host, std.tasks.PoolTasks } {
    let config: vein.ws.ServerConfig = vein.ws.ServerConfig {
        handshake: vein.ws.HandshakeConfig { subprotocols: ["chat"] },
        connection: vein.ws.ConnectionConfig { ping_interval_ms: 30_000u64 },
    }
    let .Ok(srv) = vein.ws.Server.bind_loopback(8080u16, config) else { return }
    loop {
        let events: Vec<vein.ws.ServerEvent> = vein.ws.Server.poll(mut srv, 50u64)
        for ev in move events {
            match ev {
                .Connected { id, target: _, subprotocol: _, deflate: _ } => {
                    let _ = vein.ws.Server.join_room(mut srv, id, "lobby")
                },
                .Conn { id, event } => match event {
                    .Message { message } => {
                        if message.opcode is .Text {
                            let text: str = vein.ws.Message.text(message)
                            let _ = vein.ws.Server.broadcast_text_room(mut srv, "lobby", "echo:$text")
                        }
                    },
                    _ => {},
                },
                _ => {},
            }
        }
    }
}
```

`Server.poll(mut srv, timeout_ms)` accepts sockets, completes handshakes (responding with 101 or the
HTTP error for rejected upgrades), feeds frames into the hub, runs hub ticks and flushes queued
bytes using write-interest registration. `Server.hub_handle(srv)` returns a shared `Hub` for
sending/broadcasting from other tasks. Close the server with `Server.close(srv)`.

## Tests

```sh
blood check vein
blood test vein
```

The engine tests cover protocol framing/handshake/deflate, every queue backpressure policy,
connection lifecycle/timeouts/close handshake, hub rooms/broadcasts/shared handles, and live
loopback server tests (handshake, echo, ping/pong, close, deflate negotiation and rejected
upgrades).

## Engine in Vein routes

`Engine.websocket*` routes use the engine through the exchange layer:

- Handshake validation and negotiation (`vein.ws.validate_upgrade`, subprotocols,
  permessage-deflate) come from `websocket/handshake.blood`.
- Blocking sessions (`run_ws_session`) and the non-blocking poll driver
  (`websocket/driver.blood`) own a `vein.ws.Connection` per socket for framing, fragmentation,
  strict UTF-8/close validation, deflate, pong/close queueing and outbound queue limits.
- Handler outgoing frames are encoded by the engine codec and queued through
  `Connection`, so slow-client backpressure and close state apply to route sessions too.
- The `WsConn` handler API (`Engine.websocket`, `WsConn.send_text`, `subscribe`, `broadcast`, ...)
  is unchanged.

Hub rooms and broadcasts remain available directly through `vein.ws.Hub` for applications that
want shared room management outside the route handler API.

## Not included yet

- Pub/Sub, presence, session recovery and distributed hubs.
- Extensions beyond `permessage-deflate`.
- TLS termination (run behind a TLS proxy or the Vein transport layer).
- Heartbeat ping configuration for `Engine.websocket` route sessions (the connection engine
  supports `ping_interval_ms`/`pong_timeout_ms`, while the route adapter keeps them disabled).
