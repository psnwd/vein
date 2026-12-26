# Vein documentation

If you are new to Vein, read [Getting started](getting-started.md) first. Then open whichever
guide matches what you are building. The [main README](../README.md) has the short tour, and
[Cookbook](cookbook.md) has small recipes you can copy.

## Using Vein with an AI assistant

If an AI assistant or coding agent is writing Vein code, point it at
[LLM guide](llm-guide.md) first. It covers the mental model, common tasks, gotchas and where to
find things in the source. The short versions are:

- [`skills/vein/SKILL.md`](../skills/vein/SKILL.md): an installable agent skill with the rules
  and a compact API map.
- [`skills/vein/references/quick-reference.md`](../skills/vein/references/quick-reference.md):
  the public API grouped by area.
- [`skills/vein/references/troubleshooting.md`](../skills/vein/references/troubleshooting.md):
  fixes for common Blood compiler errors and Vein runtime problems.
- [`llms.txt`](../llms.txt): a compact link index for LLM tooling.
- [`AGENTS.md`](../AGENTS.md): repository rules and verification steps for coding agents.

## Guides

1. [Getting started](getting-started.md): project layout, dependency setup, capabilities and
   grants, first server.
2. [Routing](routing.md): methods, `:params` and `*wildcards`, typed and regex constraints,
   groups, host-scoped routes, named routes and URL building, mounting sub-engines.
3. [Context, state and binding basics](context.md): request accessors, response helpers,
   middleware flow, per-request keys, shared store, typed managed state and extensions.
4. [Request binding](binding.md): content-type binding for JSON, form, multipart, XML, YAML,
   TOML, MessagePack, BSON, protobuf and plain text, plus `@derive(vein.Form)` and
   `@derive(vein.Validate)`.
5. [Extractors, rejections and content negotiation](extractors.md): `FromRequestParts` and
   `FromRequest`, built-in wrappers (`Json`, `Query`, `FormBody`, `Uri`, `Headers`,
   `MappedForm`, `Validated`, `BearerToken`, `BasicCredentials`, typed header guards),
   `Rejection`, and `Accept` negotiation.
6. [Error catchers, lifecycle hooks and config files](errors-lifecycle-config.md): status and
   default catchers, `on_startup` / `on_shutdown`, TOML config with profiles, `VEIN_*` env
   overlays, and the `Lifecycle` handle.
7. [Uploads and file responses](uploads-and-files.md): `FormPart`, multipart fields and files,
   `save_uploaded_file`, chunked `save_uploads`, `c.file`, and attachments.
8. [Cookies and sessions](cookies-and-sessions.md): cookie attributes, signed cookies, key
   rings, encrypted cookies, `Engine.sessions`, and session helpers.
9. [Templates and structured renderers](templates-and-renderers.md): template syntax with
   layouts, partials, loops, conditionals and escaping, loading or reloading templates from
   disk, and XML/YAML/TOML/CSV/MessagePack/protobuf/BSON renderers.
10. [Middleware](middleware.md): the built-in stack (logger, structured logger, Basic and
    multi-account auth, API keys, JWT, CORS, gzip, limits, rate limit, CSRF, trusted proxies,
    request IDs, secure headers, metrics, tracing) and how to write your own.
11. [Serving, configuration and shutdown](serving.md): `run*`, `run_on_signals*`, `ServerConfig`
    fields, graceful drain, `Shutdown` handles, `Context.request_shutdown`, and TLS, Unix socket
    and HTTP/2 transport variants.
12. [Streaming, SSE, WebSockets and proxying](streaming.md): `VeinExchange`, chunked and lazily
    produced responses, SSE publish/subscribe with replay and heartbeats, WebSocket routes and
    framing, reverse proxy piping, and Exchange route tests.
13. [Testing](testing.md): in-memory helpers (`vein.get`, `request`, `post_json`, ...),
    Exchange helpers (`xget`, `xrequest`), and the live server testkit (`live_serve`,
    `live_serve_exchange`, `live_serve_h2`, raw HTTP, SSE and WebSocket clients).
14. [Examples](examples.md): the runnable programs in [`examples/`](../examples/README.md) and
    the micro-benchmarks in `bench/`.
15. [Cookbook](cookbook.md): short recipes for JSON APIs with validation and state, auth, cookie
    sessions, uploads and downloads, streaming, static files and templates, shutdown and tuning,
    HTTPS, and testing handlers.
16. [Differences from Gin](differences-from-gin.md): API mapping table and intentional
    differences.
17. [Brand and logo](brand.md): master SVGs and PNGs, palette, clear space, favicons and app
    icons.
18. [LLM guide](llm-guide.md): practical guide for AI assistants, with recipes, gotchas and a
    source file map.
19. [Deferred work (TODO_LATER.md)](../TODO_LATER.md): items blocked outside this package
    (async handlers, socket-level request streaming, generic layers, HTTP/3, and similar).

## Runnable examples

Each example folder has a `main.blood` and, where useful, a `tests.blood`:

| Example | Focus |
|---|---|
| [`hello`](../examples/hello/main.blood) | smallest JSON and text server |
| [`todo`](../examples/todo/main.blood) | REST CRUD with the shared store |
| [`notes_api`](../examples/notes_api/main.blood) | full API example using extractors, validation, catchers, lifecycle and state, auth, negotiation and observability middleware |
| [`templates`](../examples/templates/main.blood) | server-rendered HTML and a static asset |
| [`auth`](../examples/auth/main.blood) | Basic, Bearer and API-key auth with login |
| [`sessions`](../examples/sessions/main.blood) | cookie sessions |
| [`uploads`](../examples/uploads/main.blood) | multipart uploads and downloads |
| [`stream`](../examples/stream/main.blood) | SSE, WebSocket echo, chunked stream and graceful shutdown |
| [`tls`](../examples/tls/main.blood) | HTTPS with TLS 1.3 |

See [`examples/README.md`](../examples/README.md) for the walkthrough with curl commands and
expected responses.
