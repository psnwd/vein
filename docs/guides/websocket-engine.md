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
  validation, subprotocol negotiation. With `HandshakeConfig.allowed_origins` empty, requests
  without `Origin` (non-browser clients) pass and browser requests must match the request `Host`
  (same-origin); `["*"]` allows any present origin and other entries are exact matches.
  Engine routes use `Engine.set_websocket_allowed_origins([...])` (route-config scoped, default
  same-origin) and answer rejected origins with `403`.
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

`Hub` is partitioned across `HUB_PARTITIONS` (16) independent mutexes. Connections are assigned to
partitions by id; rooms, topics, presence rooms and recovery sessions are owned by the partition
selected by hashing their name. Each connection partition keeps local membership notes, publishes
snapshot targets from the owner partition and fan out in place to recipient partitions without
holding two partition locks, and offline-session scans are skipped when the atomic offline count
is zero. Clone handles with `Hub.share(hub)` and release every handle with `Hub.release(handle)`.
Connections are registered by id:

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
and updates `Hub.stats(hub)` (`HubStats` including `partitions`, plus per-connection
`ConnectionSnapshot`). Connections that close, are removed, or are disconnected by backpressure
are dropped from rooms automatically. Exchange shards register their reactor wakers with
`Hub.register_waker(hub, waker)` (release with `Hub.unregister_waker`) so broadcasts from one
shard wake the other shards immediately; the wake registry uses a non-blocking try-lock on the
publish path and falls back to the service timer when contended.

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
  rejoins its saved rooms/topics/presence rooms and replays pending frames (`SessionAttach.replayed_messages`
  / `replayed_bytes`). Opening over an active session performs a takeover.
- `Hub.send_session_text` / `send_session_binary` / `send_session_prepared` deliver to the live
  connection or buffer for an inactive session. Online session-target sends are sequenced too.
- Pending frames carry monotonic sequence numbers (`next_seq`); replayed frames stay in flight
  until the application acknowledges them with `Hub.ack_session(session_key, seq)`, which drops
  all pending frames up to `seq` and records `acked_seq`. Unacknowledged frames replay again on
  the next reconnect.
- Room broadcasts, global broadcasts and topic publishes also buffer for matching inactive
  sessions (`BroadcastReport.buffered_offline`, `PublishReport.buffered_offline`).
- `Hub.set_recovery_limits(max_messages, max_bytes)` bounds each pending buffer (defaults 256
  messages / 1 MiB); overflow drops the oldest pending frame and increments `dropped_pending`.
- `Hub.set_recovery_ttl(ttl_ms)` configures the default expiry window;
  `Hub.expire_sessions_config(now_ms)` uses it. `Hub.expire_sessions(now_ms, ttl_ms)` takes an
  explicit TTL, and `Hub.session_info` / `Hub.session_count` / `Hub.remove_session` manage sessions.
- Presence membership is saved on the session and restored on resume (emitting `Joined` events).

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

- In a multi-threaded `Engine` server, the supervisor can own the node for you:
  `e.set_websocket_cluster(bind_port, ClusterConfig { node_id, auth_token, reconnect_ms, ... }, peers)`
  binds `ClusterNode` over the engine's shared WebSocket route Hub, connects the `(addr_bits, port)`
  peers and polls it alongside the shards. Both cleartext and TLS threaded runners own this
  supervisor node. This is the supported way to run a multi-process federation mesh without a
  separate event loop; an ordinary single-process `Engine.websocket_hub` or separate
  `ClusterNode` loop works for custom servers.
- `Hub.enable_federation(hub, node_id)` is called by `ClusterNode.bind`; local broadcasts and
  publishes are recorded in a bounded federation outbox (excluded broadcasts are not federated).
- Peers exchange length-prefixed binary envelopes carrying origin, sequence, target (all / room /
  topic / session) and the prepared frame. Incoming frames are applied to local active
  connections and offline recovery sessions without re-recording, then relayed to other peers.
- `(origin, seq)` deduplication makes cyclic meshes (`A -> B` and `B -> A`) deliver each broadcast
  once. `ClusterNode.poll(timeout_ms)` drives accepts, reads, relay and write backpressure and
  returns how many new remote messages were applied. `ClusterNode.close` tears down peers, the
  listener and the shared hub handle.
- Hardening knobs in `ClusterConfig`:
  - `auth_token`: shared peer authentication token; every peer link starts with an auth frame and
    mismatched tokens are rejected (`ClusterStats.auth_failures`).
  - `heartbeat_interval_ms` / `heartbeat_timeout_ms`: periodic peer heartbeats and silent-peer
    retirement (`ClusterStats.heartbeats_sent`).
  - `max_peer_outbound_bytes`: per-peer outbound frame queue cap; overflow drops new frames
    (`ClusterStats.dropped_outbound`).
  - `reconnect_ms`: `connect_peer` targets are remembered and retried after disconnects
    (`ClusterStats.reconnects`).
  - `ClusterNode.stats(node)` reports peers, authenticated peers, sent/received messages, drops,
    reconnects, auth failures and heartbeats.

## TLS termination

`WsTlsServer` terminates TLS 1.3 for WebSocket engine sessions using `pkg/tls` + `tls.io`
(`tls.io` is pre-alpha/unaudited, same as Vein's other TLS paths). It needs a `tls.Tls` layer
(for example `provide { tls.Unaudited }`) and a `tls.Server` handle created with
`tls.Tls.open_server(tls.ServerConfig { ... })`:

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

- `bind` / `bind_loopback` take ownership of a configured `tls.Server`; `close` shuts down every
  TLS stream, listener, poller, identity and hub handle.
- Handshakes are non-blocking with `handshake_timeout_ms`; connections that time out or fail are
  retired. After TLS is open, the HTTP upgrade handshake, `Hub`/`Connection` lifecycle, heartbeat
  ticks and outbound flushing run exactly like the plaintext `Server`.
- `WsTlsServer.poll`, `hub_handle`, `send_text`, `send_binary`, `send_prepared`,
  `broadcast_text`, `broadcast_text_room`, `join_room`, `leave_room` and `close_connection` mirror
  `Server`.

### TLS for full Vein routes (`Engine.run_exchange_tls`)

`Engine.run_exchange_tls(addr, tls_server)` terminates TLS 1.3 in a non-blocking `tls.io` front
proxy and forwards plaintext to an internal loopback exchange server using the same `Engine`
(routes, store and WebSocket `Hub`). HTTP routes, SSE and `Engine.websocket` upgrades therefore all
work over TLS:

```blood
let .Ok(()) = try engine.run_exchange_tls("127.0.0.1:8443", tls_server)
// or run_exchange_tls(move engine, addr, move tls_server)
```

The testkit exposes `vein.live_serve_exchange_tls(build, build_tls, body)` for live tests and
`Engine.run_exchange_tls` is top-level as `vein.run_exchange_tls`. It stops when the task scope is
cancelled or the engine's `Shutdown` is requested.

### Multi-threaded TLS (`vein.run_exchange_tls_threads*`)

`run_exchange_tls_threads(build, addr, threads, tls_server)` (and `_with`, `_on_signals`,
`_on_signals_with`, plus `run_exchange_tls_workers_threads*` for worker routes) runs `threads` TLS
1.3 front-proxy shards and `threads` internal cleartext Exchange shards over one shared store,
shutdown flag, telemetry, cron state and partitioned WebSocket Hub. If the builder calls
`Engine.set_websocket_cluster`, the supervisor also owns and polls the cross-process
`ClusterNode`, so federation works through TLS endpoints without a separate cleartext server. `threads == 0` selects CPU
parallelism; the `_with` form takes the same `|u64, JobQueue| -> http.TickAction` hook as the
cleartext threaded entry points. The configured `tls.Server` is shared by the proxy shards and
closed when the last shard exits. `Engine.run_exchange_tls` remains available as the
single-reactor form.

## Tests

```sh
blood check vein
blood test vein
```

The engine tests cover protocol framing/handshake/deflate, every queue backpressure policy,
connection lifecycle/timeouts/close handshake, hub rooms/broadcasts/shared handles, pub/sub topics,
presence rooms and events, session recovery/replay/ack/expiry/presence restore, federation ingest,
two-node cluster broadcast/publish/cycle deduplication plus cluster auth/heartbeats/outbound cap/
auto-reconnect, TLS 1.3 WebSocket exchange, TLS route upgrades through `run_exchange_tls`,
multi-threaded TLS proxy/exchange WebSocket routes, route Hub helpers/recovery, deflate parameter
negotiation, stress tests (128-connection broadcast bursts,
256 KiB fragmented messages, 32 recovery sessions), and live loopback server tests (handshake,
echo, ping/pong, close, rejected upgrades and route heartbeat pong-timeout closes).

## Engine in Vein routes

`Engine.websocket*` routes use the engine through the exchange layer:

- Handshake validation and negotiation (`vein.ws.validate_upgrade`, subprotocols,
  permessage-deflate) come from `websocket/handshake.blood`.
- Blocking sessions (`run_ws_session`) and the non-blocking poll driver
  (`websocket/driver.blood`) own a `vein.ws.Connection` per socket for framing, fragmentation,
  strict UTF-8/close validation, deflate, pong/close queueing and outbound queue limits.
- Live route sockets are also registered in the exchange reactor poller under its wake token, so
  an incoming frame wakes the loop immediately instead of waiting for the WebSocket service
  timer; broadcasts queued while handling one session are flushed to the other live sessions in
  the same turn.
- Handler outgoing frames are encoded by the engine codec and queued through
  `Connection`, so slow-client backpressure and close state apply to route sessions too.
- Route session settings come from the engine (also available as config-file keys with the same
  names and `VEIN_WS_*` environment variables):
  - `Engine.set_websocket_max_message(bytes)` (default 1 MiB)
  - `Engine.set_websocket_heartbeat(ping_interval_ms, pong_timeout_ms)` (pings disabled by default)
  - `Engine.set_websocket_close_timeout(ms)` (default 5 s)
  - `Engine.set_websocket_idle_timeout(ms)` / `Engine.set_websocket_max_lifetime(ms)` (disabled by default)
  - `Engine.set_websocket_backpressure(max_messages, max_bytes, policy)` (defaults 256 / 1 MiB / `.DisconnectSlowClient`)
  - `Engine.websocket_config()` returns the current tuning as a plain `WebSocketConfig` and
    `Engine.set_websocket_config(cfg)` applies it; this carries WebSocket settings from a config
    loader Engine into each shard builder of `run_exchange_threads*`.
  - Config/env keys: `ws_ping_interval_ms` / `VEIN_WS_PING_INTERVAL_MS`,
    `ws_pong_timeout_ms` / `VEIN_WS_PONG_TIMEOUT_MS`, `ws_close_timeout_ms` /
    `VEIN_WS_CLOSE_TIMEOUT_MS`, `ws_idle_timeout_ms` / `VEIN_WS_IDLE_TIMEOUT_MS`,
    `ws_max_lifetime_ms` / `VEIN_WS_MAX_LIFETIME_MS`, `ws_queue_messages` /
    `VEIN_WS_QUEUE_MESSAGES`, `ws_queue_bytes` / `VEIN_WS_QUEUE_BYTES`, and `ws_backpressure` /
    `VEIN_WS_BACKPRESSURE` (`disconnect`, `drop-newest`, `drop-oldest`, `block`).
- Multi-threaded route servers (`vein.run_exchange_threads*` / `run_exchange_workers_threads*`)
  build one Engine per shard over a shared listener and a shared `vein.ws.Hub`. Route sessions
  on every shard therefore share rooms, pub/sub topics, presence, recovery sessions and legacy
  `subscribe` / `ws_broadcast` delivery (mirrored through the shared Hub under a reserved topic
  prefix); each shard runs its own non-blocking WebSocket poller. See
  [Serving](serving.md#multi-threaded-serving-exchange-shards).
- Route handlers can use the engine `Hub` through `WsConn` helpers:
  `hub_join_room` / `hub_leave_room`, `hub_subscribe_topic` / `hub_unsubscribe_topic`,
  `hub_publish_text` / `hub_publish_binary`, `hub_broadcast_room` / `hub_broadcast_all`,
  `hub_presence_join` / `hub_presence_update` / `hub_presence_leave` / `hub_presence_members` /
  `hub_presence_rooms`, `hub_ack`, `hub_session_info`, `hub_connection_id` and `session_key`.
  Frames queued by Hub rooms/pub-sub/recovery replay on a route's Hub mirror connection are
  drained and written by the poll driver.
- `Engine.set_websocket_session_header(header_name)` selects a recovery session from that request
  header on upgrade (e.g. `X-Session-Id`): reconnecting with the same value restores rooms, topics,
  presence and unacknowledged replay frames. `WsConn.hub_ack(seq)` acknowledges replay.
- `Engine.websocket_hub()` returns a shared handle to the engine's route Hub for external
  broadcasts, rooms, presence, recovery and `ClusterNode` federation; release it with
  `Hub.release`.
- The `WsConn` handler API (`Engine.websocket`, `WsConn.send_text`, `subscribe`, `broadcast`, ...)
  is unchanged. For TLS on routes use `Engine.run_exchange_tls` or the sharded
  `run_exchange_tls_threads*` entry points (or put a TLS proxy in front).

Hub rooms, pub/sub, presence, recovery sessions and federation remain available directly through
`vein.ws.Hub` for applications that want them outside the route handler API.

## Extensions

`permessage-deflate` negotiation validates extension parameters (no-context-takeover flags, window
bit ranges, duplicate/unknown parameters), skips unsupported offers (for example a smaller
`server_max_window_bits` than the 15-bit compressor window), and echoes an explicit
`client_max_window_bits=N` when offered. Because Blood's `std.compress.deflate` exposes a
stateless codec without persistent compressor/decompressor windows, responses always require
no-context-takeover in both directions; other framing extensions are not implemented.
