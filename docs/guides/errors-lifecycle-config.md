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

## Config files and environment files

`e.apply_config_options(opts)` applies a `vein.ConfigOptions` value. The loaders return
`Result<(), str>` directly (match on the result; do not wrap the call in `try`, because the
compiler rejects `try` on a non-failing call).

Structured formats use the same fields as `ConfigOptions` at top level, an optional `config`
map of application keys, and optional `profiles.<name>` overrides. Supported formats are TOML,
JSON, YAML (Vein's block/flow subset), and XML:

```blood
e.load_config_toml(text, profile = "")      // [profiles.<name>], [config]
e.load_config_json(text, profile = "")      // {"profiles": {...}, "config": {...}}
e.load_config_yaml(text, profile = "")      // profiles:/config: mappings
e.load_config_xml(text, profile = "")       // <profiles><name>...</name></profiles>
e.load_config_env(text)                     // dotenv / .properties key=value pairs
e.load_config_text(text, "yaml", profile = "")   // explicit format name
e.load_config_file(path, profile = "")      // needs std.sys.Fs; detects format by extension
```

`load_config_file` detects `.toml`, `.json`, `.yaml`/`.yml`, `.xml`, `.env` / `.env.*`, and
`.properties` (case-insensitive). Unknown extensions return `.Err("unsupported config format:
...")`; read, parse and unknown-profile failures return `.Err(message)`.

Non-zero numeric fields update the pending `ServerConfig` (and `max_body`, `tick_ms`,
`method_not_allowed`, `ws_max_message`); booleans update `queue_at_cap` / `method_not_allowed`.
`config` entries are merged into engine config (`e.config("key")`, `e.set_config`). Nested
config objects are flattened with dot keys (`config: { db: { host: "localhost" } }` becomes
`db.host = "localhost"`); numbers, booleans and null become their JSON text, and lists are
stored as compact JSON. Unknown top-level fields are ignored.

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

```yaml
max_body: 12345
max_conns: 64
config:
  app_name: demo
  db:
    host: localhost
profiles:
  production:
    max_body: 99999
    config:
      app_name: prod
```

```json
{
  "max_body": 12345,
  "config": { "app_name": "demo" },
  "profiles": { "production": { "max_body": 99999, "config": { "app_name": "prod" } } }
}
```

```xml
<server>
  <max_body>12345</max_body>
  <config>
    <app_name>demo</app_name>
  </config>
  <profiles>
    <production>
      <max_body>99999</max_body>
      <config><app_name>prod</app_name></config>
    </production>
  </profiles>
</server>
```

XML config parsing drops the root element, keeps single-child wrappers as objects (so a
one-entry `config` or `profiles` block works), turns repeated sibling names into arrays, and
coerces scalar text like JSON values.

### `.env` and `.properties`

`e.load_config_file(".env")` (or `.env.local`, `.env.production`, `.properties`) parses flat
`KEY=VALUE` files. Entries are merged into engine config under their exact keys, and recognized
`VEIN_*` keys update server settings like `apply_env_config`. `vein.parse_env_file(text)` and
`vein.load_env_file(path)` return the parsed `Map<str, str>` for custom consumers.

```dotenv
# comments start with # or !
export APP_NAME=demo
APP_ADDR=127.0.0.1:8080
QUOTED="line1\nline2"
SINGLE='literal # value'
INLINE=value # trailing comment
VEIN_MAX_BODY=4194304
```

Supported syntax: blank lines and `#`/`!` comments, optional `export ` prefix, unquoted values
with inline `#` comments after whitespace, single-quoted literals, double-quoted values with
`\n`, `\r`, `\t`, `\\`, `\"` escapes, and later duplicate keys overriding earlier ones. No
variable interpolation is performed. Malformed lines return `.Err("env config line N: ...")`.
Flat files do not have profiles; use separate files (for example `.env.production`).

Process environment variables are not mutated by loading a file. `e.env_var("APP_NAME")` (needs
`std.sys.Env`) reads the process environment first and falls back to the engine config entry,
so real environment variables override `.env` values; `e.configure`/app code can also read
`e.config("APP_NAME")` directly.

`e.apply_env_config()` (needs `std.sys.Env`) overlays `VEIN_*` process environment variables on
the engine: `VEIN_MAX_BODY`, `VEIN_MAX_CONNS`, `VEIN_DRAIN_MS`, `VEIN_IDLE_MS`,
`VEIN_READ_PROGRESS_MS`, `VEIN_WRITE_MS`, `VEIN_LINGER_MS`, `VEIN_LINGER_MAX_BYTES`,
`VEIN_MAX_REQUESTS`, `VEIN_MAX_CHUNKED_WIRE`, `VEIN_TICK_MS`, `VEIN_QUEUE_AT_CAP`,
`VEIN_METHOD_NOT_ALLOWED`, `VEIN_WS_MAX_MESSAGE` (unset/malformed ignored). For standard
precedence, apply config files first, then `apply_env_config()`, so the process environment
wins. `vein.Engine.method_not_allowed_enabled(e)` reads the flag.
