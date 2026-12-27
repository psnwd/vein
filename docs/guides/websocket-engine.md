# WebSocket engine (`vein.ws`)

Pure-Blood WebSocket engine built into Vein under the `vein.ws` namespace, implementing RFC 6455.
It has no Go code and only needs Blood's `std` library (it does not depend on `pkg/http`).

The engine is split into layers so applications can use only what they need:

| Layer | Files | Responsibility |
| --- | --- | --- |
| Protocol | `websocket/frame.blood`, `websocket/handshake.blood`, `websocket/compression.blood` | Frame codec, incremental parser, message reassembly, RFC 6455 handshake, optional `permessage-deflate` |
| Connection | `websocket/queue.blood`, `websocket/connection.blood` | Bounded outbound queue, backpressure policy, connection state machine, heartbeat and close handshake |
| Hub | `websocket/hub.blood` | Shared registry of connections, rooms, pub/sub topics, presence, recovery sessions, federation events, prepared broadcasts and metrics |
| Cluster | `websocket/cluster.blood` | TCP peer mesh (`ClusterNode`) replicating hub broadcasts/publishes between nodes with deduplication |
| Server | `websocket/server.blood`, `websocket/tls_server.blood` | Poll-reactor adapters over `std.sys.Net` / `std.sys.Poll`, plus a TLS 1.3 terminating server over `pkg/tls` + `tls.io` |
| Tests | `tests/ws_engine_*_tests.blood` | Protocol, connection, hub feature, cluster, TLS and live loopback server tests |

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

## Pub/Sub

Topic subscriptions are independent of rooms and complement broadcasts:

```blood
assert vein.ws.Hub.subscribe(hub, id, "news")
let report = vein.ws.Hub.publish_text(hub, "news", "hello", now_ms)
assert vein.ws.Hub.unsubscribe(hub, id, "news")
let subs: Vec<u64> = vein.ws.Hub.topic_subscribers(hub, "news")
```

`Hub.publish_prepared` / `publish_text` / `publish_binary` return a `PublishReport`
(`subscribers`, `enqueued`, `dropped`, `disconnected`, `buffered_offline`). Offline recovery
sessions subscribed to the topic receive the frame in their pending buffer. Active topic
membership is removed automatically when a connection closes.

## Presence

Presence rooms track online members with user/status metadata and a drained event queue:

```blood
assert vein.ws.Hub.presence_join(hub, id, "lobby", "alice", "online")
assert vein.ws.Hub.presence_update(hub, id, "lobby", "away")
let members: Vec<vein.ws.PresenceMember> = vein.ws.Hub.presence_members(hub, "lobby")
let events: Vec<vein.ws.PresenceEvent> = vein.ws.Hub.take_presence_events(hub)
assert vein.ws.Hub.presence_leave(hub, id, "lobby")
```

Joining emits `PresenceEvent.Joined` (re-joining the same connection updates metadata without a
duplicate event); leaving or disconnecting emits `PresenceEvent.Left` and removes empty rooms.
`Hub.presence_rooms` lists active presence rooms.

## Session recovery

Recovery sessions survive disconnects under an application session key:

```blood
let first = vein.ws.Hub.open_session(hub, "user:42", cfg, now_ms)
// ... connection drops; session becomes inactive but keeps rooms/topics ...
let _ = vein.ws.Hub.send_session_text(hub, "user:42", "missed", now_ms)
let again = vein.ws.Hub.open_session(hub, "user:42", cfg, now_ms)
assert again.resumed
let replay: Vec<u8> = vein.ws.Hub.next_outbound(hub, again.id, 0u64)
```

- `Hub.open_session` creates or resumes a session; a resumed session gets a new connection id,
  rejoins its saved rooms/topics and replays pending frames (`SessionAttach.replayed_messages` /
  `replayed_bytes`). Opening over an active session performs a takeover.
- `Hub.send_session_text` / `send_session_binary` / `send_session_prepared` deliver to the live
  connection or buffer for an inactive session.
- Room broadcasts, global broadcasts and topic publishes also buffer for matching inactive
  sessions (`BroadcastReport.buffered_offline`, `PublishReport.buffered_offline`).
- `Hub.set_recovery_limits(max_messages, max_bytes)` bounds each pending buffer (defaults 256
  messages / 1 MiB); overflow drops the oldest pending frame and increments `dropped_pending`.
- `Hub.session_info`, `Hub.session_count`, `Hub.expire_sessions(now_ms, ttl_ms)` (inactive sessions
  older than the TTL) and `Hub.remove_session` manage stored sessions.

## Distributed hubs

`ClusterNode` connects hubs over TCP so broadcasts, room broadcasts and topic publishes propagate
between nodes:

```blood
let .Ok(node_a) = vein.ws.ClusterNode.bind_loopback(0u16, hub_a, vein.ws.ClusterConfig { node_id: "a" })
let .Ok(node_b) = vein.ws.ClusterNode.bind_loopback(0u16, hub_b, vein.ws.ClusterConfig { node_id: "b" })
assert vein.ws.ClusterNode.connect_peer(mut node_b, vein.ws.SERVER_LOOPBACK, vein.ws.ClusterNode.port(node_a))
loop {
    let _ = vein.ws.ClusterNode.poll(mut node_a, 5u64)
    let _ = vein.ws.ClusterNode.poll(mut node_b, 5u64)
    // handle server poll events / your application loop
}
```

- `Hub.enable_federation(hub, node_id)` is called by `ClusterNode.bind`; local broadcasts and
  publishes are recorded in a bounded federation outbox (excluded broadcasts are not federated).
- Peers exchange length-prefixed binary envelopes carrying origin, sequence, target (all / room /
  topic / session) and the prepared frame. Incoming frames are applied to local active
  connections and offline recovery sessions without re-recording, then relayed to other peers.
- `(origin, seq)` deduplication makes cyclic meshes (`A -> B` and `B -> A`) deliver each broadcast
  once. `ClusterNode.poll(timeout_ms)` drives accepts, reads, relay and write backpressure and
  returns how many new remote messages were applied. `ClusterNode.close` tears down peers, the
  listener and the shared hub handle.

## TLS termination

`WsTlsServer` terminates TLS 1.3 for WebSocket engine sessions using `pkg/tls` + `tls.io`
(`tls.io` is pre-alpha/unaudited, same as Vein's other TLS paths):

```blood
let config: vein.ws.WsTlsConfig = vein.ws.WsTlsConfig {
    handshake: vein.ws.HandshakeConfig { subprotocols: ["chat"] },
    connection: vein.ws.ConnectionConfig { ping_interval_ms: 30_000u64 },
    handshake_timeout_ms: 5_000u64,
}
let .Ok(server) = vein.ws.WsTlsServer.bind_loopback(8443u16, config, tls_server)
loop {
    let events: Vec<vein.ws.ServerEvent> = vein.ws.WsTlsServer.poll(mut server, 20u64)
    // same Connected / Conn events and send/broadcast/room helpers as Server
}
```

- `bind` / `bind_loopback` take ownership of a configured `tls.TlsServer`; `close` shuts down every
  TLS stream, listener, poller, identity and hub handle.
- Handshakes are non-blocking with `handshake_timeout_ms`; connections that time out or fail are
  retired. After TLS is open, the HTTP upgrade handshake, `Hub`/`Connection` lifecycle, heartbeat
  ticks and outbound flushing run exactly like the plaintext `Server`.
- `WsTlsServer.poll`, `hub_handle`, `send_text`, `send_binary`, `send_prepared`,
  `broadcast_text`, `broadcast_text_room`, `join_room`, `leave_room` and `close_connection` mirror
  `Server`.

## Tests

```sh
blood check vein
blood test vein
```

The engine tests cover protocol framing/handshake/deflate, every queue backpressure policy,
connection lifecycle/timeouts/close handshake, hub rooms/broadcasts/shared handles, pub/sub topics,
presence rooms and events, session recovery/replay/expiry, federation ingest, two-node cluster
broadcast/publish/cycle deduplication, TLS 1.3 WebSocket exchange, and live loopback server tests
(handshake, echo, ping/pong, close, deflate negotiation, rejected upgrades and route heartbeat
pong-timeout closes).

## Engine in Vein routes

`Engine.websocket*` routes use the engine through the exchange layer:

- Handshake validation and negotiation (`vein.ws.validate_upgrade`, subprotocols,
  permessage-deflate) come from `websocket/handshake.blood`.
- Blocking sessions (`run_ws_session`) and the non-blocking poll driver
  (`websocket/driver.blood`) own a `vein.ws.Connection` per socket for framing, fragmentation,
  strict UTF-8/close validation, deflate, pong/close queueing and outbound queue limits.
- Handler outgoing frames are encoded by the engine codec and queued through
  `Connection`, so slow-client backpressure and close state apply to route sessions too.
- Route session settings come from the engine:
  - `Engine.set_websocket_max_message(bytes)` (default 1 MiB)
  - `Engine.set_websocket_heartbeat(ping_interval_ms, pong_timeout_ms)` (pings disabled by default)
  - `Engine.set_websocket_close_timeout(ms)` (default 5 s)
  - `Engine.set_websocket_idle_timeout(ms)` / `Engine.set_websocket_max_lifetime(ms)` (disabled by default)
  - `Engine.set_websocket_backpressure(max_messages, max_bytes, policy)` (defaults 256 / 1 MiB / `.DisconnectSlowClient`)
- The `WsConn` handler API (`Engine.websocket`, `WsConn.send_text`, `subscribe`, `broadcast`, ...)
  is unchanged. Route TLS termination is not handled by `Engine.run_tls` (HTTP exchange upgrades
  are not supported on that `pkg/http` path); terminate TLS in front of the route server or use
  `WsTlsServer` directly.

Hub rooms, pub/sub, presence, recovery sessions and federation remain available directly through
`vein.ws.Hub` for applications that want them outside the route handler API.

## Not included yet

- Extensions beyond `permessage-deflate`.
- TLS upgrade support on `Engine.websocket` routes served by `Engine.run_tls` / `run_exchange_tls`
  (use a TLS-terminating proxy or `WsTlsServer` for engine sessions).
