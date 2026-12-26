# Vein documentation

Start with [Getting started](getting-started.md) if you are new, then read the guides that match
what you are building. The [README](../README.md) has the feature overview and quick start.

## Guides (recommended order)

1. [Getting started](getting-started.md) — project layout, dependency setup, capabilities/grants,
   first server.
2. [Routing](routing.md) — methods, `:params` / `*wildcards`, typed and regex constraints, route
   groups, host-scoped routes, named routes + URL building, mounting sub-engines.
3. [Context, state and binding basics](context.md) — every request accessor and response helper,
   middleware flow, per-request keys, shared store, typed managed state and extensions.
4. [Request binding](binding.md) — automatic content-type binding (JSON, form, multipart, XML,
   YAML, TOML, MessagePack, BSON, protobuf, plain text), `@derive(vein.Form)` rich mapping,
   `@derive(vein.Validate)` rules.
5. [Extractors, rejections and content negotiation](extractors.md) — `FromRequestParts` /
   `FromRequest` traits, built-in wrappers (`Json`, `Query`, `FormBody`, `Uri`, `Headers`,
   `MappedForm`, `Validated`, `BearerToken`, `BasicCredentials`, typed header guards),
   `Rejection` constructors/builders, `Accept` negotiation.
6. [Error catchers, lifecycle hooks and config files](errors-lifecycle-config.md) —
   status/default catchers, `on_startup`/`on_shutdown`, TOML config + profiles + `VEIN_*` env
   overlay, `Lifecycle` handle.
7. [Uploads and file responses](uploads-and-files.md) — `FormPart` parsing, multipart fields and
   files, `save_uploaded_file`, chunked `save_uploads` to disk, `c.file` and attachments.
8. [Cookies and sessions](cookies-and-sessions.md) — `Cookie` attributes, signed cookies, key
   rings, encrypted/private cookies, `Engine.sessions` and session helpers.
9. [Templates and structured renderers](templates-and-renderers.md) — template syntax (layouts,
   partials, loops, conditionals, escaping), loading/reloading templates from disk, XML/YAML/
   TOML/CSV/MessagePack/protobuf renderers.
10. [Middleware](middleware.md) — the full built-in stack (logger, structured logger, auth,
    API keys, JWT, CORS, gzip, limits, rate limit, CSRF, trusted proxies/real IP, request IDs,
    secure headers, metrics, tracing, recovery note) and writing custom middleware.
11. [Serving, configuration and shutdown](serving.md) — `run*`, `run_on_signals*`, `ServerConfig`
    fields, graceful drain, `Shutdown` handles and `Context.request_shutdown`, TLS/Unix/HTTP/2
    transport variants and tick hooks.
12. [Streaming, SSE, WebSockets and proxying](streaming.md) — `VeinExchange`, chunked responses,
    lazily produced streams, SSE publish/subscribe with replay and heartbeats, WebSocket routes
    and framing, reverse proxy piping, and Exchange-route tests.
13. [Testing](testing.md) — in-memory request helpers (`vein.get`, `request`, `post_json`, …),
    Exchange helpers (`xget`, `xrequest`), ~live server testkit (`live_serve`,
    `live_serve_exchange`, `live_serve_h2`, raw HTTP/SSE/WebSocket clients).
14. [Examples](examples.md) — the runnable programs in [`examples/`](../examples/README.md) and
    the micro-benchmarks in `bench/`.
15. [Cookbook](cookbook.md) — short recipes: JSON API with validation/state, auth, cookie
    sessions, uploads/downloads, streaming/SSE/WS, static files/templates, shutdown/tuning, HTTPS,
    testing handlers.
16. [Brand and logo](brand.md) — master SVGs/PNGs, palette, clear space, favicons and app icons.
17. [Differences from Gin](differences-from-gin.md) — API mapping table and intentional
    divergences.
18. [Deferred work (TODO_LATER.md)](../TODO_LATER.md) — items blocked outside this package
    (async handlers, socket-level streaming, generic layers, HTTP/3, …).

## Runnable examples

Each example folder has a `main.blood` and, where useful, `tests.blood`:

| Example | Focus |
|---|---|
| [`hello`](../examples/hello/main.blood) | smallest JSON + text server |
| [`todo`](../examples/todo/main.blood) | REST CRUD with the shared store |
| [`notes_api`](../examples/notes_api/main.blood) | production-shaped API using extractors, validation, catchers, lifecycle/state, auth, negotiation and observability middleware |
| [`templates`](../examples/templates/main.blood) | server-rendered HTML + static asset |
| [`auth`](../examples/auth/main.blood) | Basic/Bearer/API-key auth + login |
| [`sessions`](../examples/sessions/main.blood) | cookie sessions |
| [`uploads`](../examples/uploads/main.blood) | multipart uploads and downloads |
| [`stream`](../examples/stream/main.blood) | SSE, WebSocket echo, chunked stream, graceful shutdown |
| [`tls`](../examples/tls/main.blood) | HTTPS (TLS 1.3) |

See [`examples/README.md`](../examples/README.md) for the walkthrough with curl commands and
expected responses.
