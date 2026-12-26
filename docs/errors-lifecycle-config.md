# Error catchers, lifecycle hooks and config files

## Error catchers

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

## Lifecycle hooks

`e.on_startup(h)` / `e.on_shutdown(h)` register plain `fn(mut vein.Lifecycle)` hooks that run
once (in registration order) when the `VeinApp` / `VeinExchange` layer starts and after it stops,
in live servers and in-memory tests. Hooks cannot declare `needs`; the `Lifecycle` handle gives
them `l.set(key, value)` / `l.get<T>(key)` / `l.remove(key)` on the shared store (visible to
handlers through `c.managed<T>(key)`) and `l.config(key)` for the engine config snapshot.
`e.startup_hook_count()` / `e.shutdown_hook_count()` expose the registered counts. Startup
hooks run after the store snapshot (`Engine.set_store_file`) is loaded; shutdown hooks run before
the final store flush, so state they write is persisted.

```blood
fn boot(l: vein.Lifecycle) { l.set("started", "yes") }
e.on_startup(boot)
```

## Named fairings

Fairings group request, response and catcher hooks under a name, in the spirit of Rocket
fairings adapted to synchronous `fn(mut Context)` handlers:

```blood
let tag: vein.Fairing = vein.Fairing.new("tag")
    .with_request(on_request)     // runs before the middleware chain
    .with_response(on_response)   // runs after handlers and catchers, reverse attach order
    .with_catcher(on_catcher)     // runs after an error catcher wrote its response
e.attach_fairing(tag)
e.detach_fairing("tag")           // true when removed
```

Request hooks run in attach order on matched and unmatched requests that reach the context
pipeline (including 404/405) and may inspect the request, set keys or headers, or abort the
chain. Response hooks run in
reverse attach order after catchers and before the response is built. Catcher hooks run in
attach order after an error catcher handled a `>= 400` status. Attaching a fairing with an
existing name replaces it in place. `e.fairing_count()` and `e.fairing_names()` inspect the
registry. Request-body fairings (`on_data`) have no counterpart because bodies are buffered.

## Config files (TOML)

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
