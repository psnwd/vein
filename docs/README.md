# Vein documentation

The hosted documentation is at **[docs.bloodvein.xyz](https://docs.bloodvein.xyz/)**. These
repository guides mirror the same material for offline reading and versioned review.

If you are new to Vein, read [Getting started](getting-started.md) first. Then open whichever
guide matches what you are building. The [main README](../README.md) has the short tour, and
[Cookbook](guides/cookbook.md) has small recipes you can copy.

## Using Vein with an AI assistant

If an AI assistant or coding agent is writing Vein code, point it at
[LLM guide](reference/llm-guide.md) first. It covers the mental model, common tasks, gotchas and where to
find things in the source. The short versions are:

- [`skills/SKILL.md`](skills/SKILL.md): an installable agent skill with the rules
  and a compact API map.
- [`skills/references/quick-reference.md`](skills/references/quick-reference.md):
  the public API grouped by area.
- [`skills/references/troubleshooting.md`](skills/references/troubleshooting.md):
  fixes for common Blood compiler errors and Vein runtime problems.
- [`llms.txt`](../llms.txt): a compact link index for LLM tooling.
- [`AGENTS.md`](../AGENTS.md): repository rules and verification steps for coding agents.

## Guides

### Start here

1. [Getting started](getting-started.md): project layout, dependency setup, capabilities and
   grants, first server.
2. [Routing](guides/routing.md): methods, `:params` and `*wildcards`, typed and regex constraints,
   groups, host-scoped routes, named routes and URL building, mounting sub-engines.
3. [Context, state and binding basics](guides/context.md): request accessors, response helpers,
   middleware flow, per-request keys, shared store, typed managed state and extensions.
4. [Request binding](guides/binding.md): content-type binding for JSON, form, multipart, XML, YAML,
   TOML, MessagePack, BSON, protobuf, plain text and NDJSON, plus `@derive(vein.Form)` extras
   and `@derive(vein.Validate)` rules.
5. [Extractors, rejections and content negotiation](guides/extractors.md): `FromRequestParts` and
   `FromRequest`, built-in wrappers (`Json`, `JsonLines`, `Query`, `FormBody`, `Uri`, `Headers`,
   `MappedForm`, `Validated`, `BearerToken`, `BasicCredentials`, typed header guards),
   `Option` / `Either` / tuple / `WithRejection` composition, metadata guards, `CookieJar`,
   `Rejection`, and `Accept` negotiation.
6. [Error catchers, lifecycle hooks and config files](guides/errors-lifecycle-config.md): status and
   default catchers, `on_startup` / `on_shutdown`, named fairings, TOML config with profiles,
   `VEIN_*` env overlays, and the `Lifecycle` handle.

### Features

7. [Uploads and file responses](guides/uploads-and-files.md): `FormPart`, multipart fields and files,
   `save_uploaded_file`, chunked `save_uploads`, `TempFile`, `c.file`, and attachments.
8. [Cookies and sessions](guides/cookies-and-sessions.md): cookie attributes, signed cookies, key
   rings, encrypted cookies, flash messages, `Engine.sessions`, and session helpers.
9. [Templates and structured renderers](guides/templates-and-renderers.md): template syntax with
   layouts, partials, loops, conditionals and escaping, loading or reloading templates from
   disk, and XML/YAML/TOML/CSV/MessagePack/protobuf/BSON renderers.
10. [Middleware](guides/middleware.md): the built-in stack (logger, structured logger, Basic and
    multi-account auth, API keys, JWT, CORS, gzip, limits, rate limit, CSRF, trusted proxies,
    request IDs, secure headers, metrics, tracing) and how to write your own.

### Serving and testing

11. [Serving, configuration and shutdown](guides/serving.md): `run*`, `run_on_signals*`, `ServerConfig`
    fields, graceful drain, `Shutdown` handles, `Context.request_shutdown`, multi-threaded
    Exchange shards (`run_exchange_threads*`, builder closure, shared state, `SseHubThreaded`),
    worker routes (`run_exchange_workers*`, `WorkerPoolConfig`, application `http.WorkerHandler`),
    and TLS, Unix socket and HTTP/2 transport variants.
12. [Built-in API reference](guides/api-reference.md): opt-in `/docs` page and `/openapi.json`
    document generated from route metadata, `ApiDocsConfig`, custom paths, caching and security.
13. [Streaming, SSE, WebSockets and proxying](guides/streaming.md): `VeinExchange`, chunked and lazily
    produced responses, SSE publish/subscribe with replay and heartbeats, WebSocket routes and
    framing, reverse proxy piping, and Exchange route tests. The standalone-style engine core under
    `vein.ws` is documented in [WebSocket engine](guides/websocket-engine.md).
14. [Testing](guides/testing.md): in-memory helpers (`vein.get`, `request`, `post_json`, ...),
    Exchange helpers (`xget`, `xrequest`), and the live server testkit (`live_serve`,
    `live_serve_exchange`, `live_serve_h2`, raw HTTP, SSE and WebSocket clients).
15. [Cookbook](guides/cookbook.md): short recipes for JSON APIs with validation and state, auth, cookie
    sessions, uploads and downloads, streaming, static files and templates, shutdown and tuning,
    HTTPS, and testing handlers.

### Reference

16. [Feature overview](reference/features.md): the full capability checklist, moved out of the main
    README so the front page stays a short visual tour.
17. [Examples](reference/examples.md): the runnable programs in [`examples/`](../examples/README.md) and
    the micro-benchmarks in `bench/`.
18. [Brand and logo](reference/brand.md): master SVGs and PNGs, palette, clear space, favicons and app
    icons.
19. [LLM guide](reference/llm-guide.md): practical guide for AI assistants, with recipes, gotchas and a
    source file map.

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
