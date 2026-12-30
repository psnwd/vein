# Vein and Blood troubleshooting

These are the problems agents hit most often when writing Vein code.

## Compile errors

### `linear value ... must be consumed`

`Engine` and `Shutdown` are linear. Every path must end with one of these:

- `vein.run*(move e, addr)`, `vein.run_exchange*(move e, addr)`,
- `provide { vein.VeinApp(move e) } { ... }` or `provide { vein.VeinExchange(move e) } { ... }`,
- `e.close()`,
- `Shutdown.release(move handle)` for every handle.

If an error can happen before you consume the engine, call `e.close()` or the release function
on that error branch.

### `old_syntax: let mut was removed`

Write `let x = ...`. Locals are mutable by default. Use `mut` only when a function
declaration asks for a mutable parameter or when a call site expects a mutable borrow, such as
`ws_send_text(mut ws, ...)` or `close_poller_quiet(mut poller)`.

### `missing_provider: layer VeinApp needs std.sys.Clock`

In-memory tests that provide `vein.VeinApp` need:

```blood
provide { std.sys.Stdio.Null, std.sys.MemFs(), std.sys.Clock.Live, vein.VeinApp(move e) } { ... }
```

Exchange tests need `Net.Live` too, plus `http.SseHub.None` and the `VeinExchange` layer:

```blood
provide {
    std.sys.Stdio.Null,
    std.sys.MemFs(),
    std.sys.Net.Live,
    http.SseHub.None,
    vein.VeinExchange(move e),
} { ... }
```

For `main`, `provide { std.sys.Host }` covers `Net`, `Poll`, `Clock`, `Stdio`, `Fs`, `Env`,
`Random`, `Signals` and friends. Do not add `MemFs()` or another `Fs` alongside `Host`: the
compiler reports `ambiguous_provider`.

### `missing_provider: layer ... needs tls.Tls` (Blood 0.0.27)

`run_exchange*`, threaded/worker Exchange runners, `run_tls*`, `run_unix*`, `run_h2*`, the
`live_serve_*` testkit helpers and the `ws_*` client helpers need a `tls.Tls` layer. Provide
`tls.Unaudited` (pure-Blood TLS, unaudited) or `tls.Disabled` (plaintext-only services) next to
`std.sys.Host`. TLS server arguments are `tls.Server` handles created with
`tls.Tls.open_server(tls.ServerConfig { ... })` while that layer is in scope. Application code
that calls `jwt.sign` / `jwt.verify` directly also needs a `crypto.Crypto` layer such as
`crypto.Unaudited`; Vein's JWT middleware supplies it internally.

### `worker_violation: cannot move ... into a fork job`

`fork` jobs run on another worker and cannot move a non-`Copy` or linear value such as `Engine`.
For live server tests, pass a builder function `fn() -> Engine` to `vein.live_serve` instead of
an engine value. For shared flags, use `std.sync.Atomic` or `std.sync.Shared` and call
`.share()` inside the fork.

### Handler cannot call `std.sys.Fs` / `sql.Db` / `http.Client`

Handlers are stored as plain `fn(mut Context)` values. They have no `needs` row, so the compiler
will not let them call services. Options:

- Do the work in `main`, a startup hook (`e.on_startup`) or a tick hook passed to `run_with`.
- Use the handler bridges in `core/runtime.blood`: the shared store, `c.random_bytes`,
  `c.publish_event`, `c.enqueue_job`, and a job worker in `main` that pops from
  `e.job_queue()`.
- Keep per-request data in `c.set` / `c.get` or typed extensions.

## Runtime and response problems

### `400` when binding an optional field

`http.Query` and `vein.Form` treat scalar fields without a default as required. Give optional
fields a default (`= 0`, `= ""`, `= .None`) or wrap them in `Option<T>`.

### Validation does not run on `bind_json`

Binding and validation are separate. Use `c.bind_validated<T>()`, `vein.Validated<T>`, or call
`if !c.validate(value) { return }` after binding.

### SSE or WebSocket route returns `404` or fails on the App server

SSE and WebSocket need `VeinExchange`. Serve with `vein.run_exchange*` and provide an
`http.SseHub` layer, for example `http.SseHub.MemoryWithKey(...)` (infallible) or
`http.SseHub.Memory(http.SseHubConfig {})` (fallible while the layer builds), plus a `tls.Tls`
layer (`tls.Unaudited` or `tls.Disabled`).

### WebSocket handler is never called

Check that the client sent a proper upgrade request, and that the handler is registered with
`e.websocket(path, handler)` where `handler` has signature `fn(mut ws: vein.WsConn)`. Plain HTTP
requests to a WebSocket route are rejected. For the handshake to succeed the exchange server
must be running and the route must not be aborted by middleware.

### Server does not exit after `/shutdown`

Make sure the handler calls `c.request_shutdown()` and the server was started with a graceful
path (`run`, `run_on_signals`, `run_exchange*`, or `run_with` with a tick hook). In-flight
requests can take up to `ServerConfig.drain_ms` to finish. A tick hook that never returns
`http.TickAction.Stop` keeps a server alive when nothing else asks it to stop.

### `403` or `401` from auth middleware on every request

- `cors` with an explicit origin list needs the client's `Origin` header to match exactly.
- `csrf` requires the token cookie and either the `X-CSRF-Token` header or a form field.
- JWT checks issuer and audience as well as signature and expiry. The clock layer in tests
  (`std.sys.Clock.Live` or `std.sys.Clock.Fixed`) affects expiry checks.

### A live test hangs

Add `@timeout(ms: 5000)` to the test. Check that the client uses fresh connections and that
the testkit closure returns `true`/`false` instead of trapping. If a server loop fails to start,
`live_serve` returns `None`; assert on `ok == .Some(true)` so a failed bind shows up as a test
failure.

## Style and lint

`blood lint` reports advice such as `needless_clone`, `silent_try_discard`, `unused_needs` and
`unsafe_text_push_byte`. Fix warnings in new code. If a finding comes from a package-level
diagnostic you cannot change, leave it or document it in `blood-lint.json`.
