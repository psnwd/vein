<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/vein-logo-horizontal-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/vein-logo-horizontal-light.svg">
    <img src="assets/brand/vein-logo-horizontal-light.svg" alt="Vein" width="520">
  </picture>
</p>

<p align="center">
  <strong>An HTTP framework for <a href="https://github.com/anomalyco/blood">Blood</a>, built on <code>pkg/http</code>.</strong><br>
  Small, direct routing with typed inputs, validation, sessions, templates, streaming, SSE, WebSockets, TLS and HTTP/2.
</p>

<p align="center">
  <a href="https://github.com/anomalyco/blood"><img alt="Blood 0.0.25" src="https://img.shields.io/badge/Blood-0.0.25-e6194b?style=flat-square"></a>
  <a href="#tests"><img alt="309 tests passing" src="https://img.shields.io/badge/tests-309%20passing-2ea043?style=flat-square"></a>
  <a href="docs/README.md"><img alt="Docs" src="https://img.shields.io/badge/docs-read%20the%20guides-1f6feb?style=flat-square"></a>
  <a href="docs/reference/llm-guide.md"><img alt="LLM guide" src="https://img.shields.io/badge/LLM-guide-8250df?style=flat-square"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> |
  <a href="docs/README.md">Docs</a> |
  <a href="docs/guides/cookbook.md">Cookbook</a> |
  <a href="examples/README.md">Examples</a> |
  <a href="docs/reference/llm-guide.md">LLM guide</a>
</p>

Vein keeps a small, direct API: a router with `:params` and `*wildcards`, groups, middleware
chains, and a `Context` holding request data and response helpers. On top of that it adds the
things a real service tends to need: typed extractors and validation, sessions and cookies,
templates, streaming and SSE, WebSockets, built-in middleware, TLS and HTTP/2, and both
in-memory and live test helpers. It is written in idiomatic Blood, lives in one `vein` namespace,
and adds one dependency to your package.

## Quick start

**1. Add Vein to your package.** Blood has no central registry: packages are fetched from Git
and pinned in `package.lock`. Pin the newest release tag (currently `v0.1.100`; check
[Releases](https://github.com/psnwd/vein/releases) for a newer one):

```sh
blood pkg add github:psnwd/vein@v0.1.100
blood pkg lock
```

To track unreleased changes instead, use `blood pkg add github:psnwd/vein --branch main`.
`blood pkg add` prints the `Dep` and `Grant` lines below; the same manifest can be written by
hand (see [Getting started](docs/getting-started.md)):

```blood
Package {
    name: "my_app"
    deps: [
        Dep { name: "vein",
              source: .Git { url: "https://github.com/psnwd/vein.git", tag: "v0.1.100" },
              caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
    ]
    grants: [
        Grant { via: ["vein", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["vein", "otel"], caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["vein", "schedule"], caps: [.Clock] }
        Grant { via: ["vein", "tls"], caps: [.Fs] }
        Grant { via: ["vein", "http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

**2. Write a server.**

```blood
namespace hello

@derive(std.Json)
pub struct Pong { pub message: str }

pub fn ping(mut c: vein.Context) {
    c.json(200u16, Pong { message: "pong" })
}

pub fn main() -> u8 {
    let e = vein.default()            // logger middleware installed
    e.get("/ping", ping)
    provide { std.sys.Host } {
        let result: Result<(), vein.Error> = try vein.run(move e, ":8080")
        match result { .Ok(_) => 0, .Err(err) => { std.sys.Stdio.eprintln("vein: $err"); 1 } }
    }
}
```

**3. Run it.**

```sh
blood run vein.examples.hello.main      # serves /ping on :8080 (PORT overrides)
blood test                             # 309 framework and example tests
```

## A taste of the API

Typed input, validation, auth, SSE and WebSockets use the same small set of ideas: derive a
struct, write a plain function, register it.

```blood
@derive(std.Json, http.Query, vein.Validate)
pub struct NewUser {
    @vein.Validate(required, min_len: 2, max_len: 40) pub name: str,
    @vein.Validate(required, min: 1, max: 120) pub age: u64 = 18u64,
}

fn create_user(mut c: vein.Context) {
    let .Some(user) = c.bind_validated<NewUser>() else { return }   // 400 on bad input
    c.json(201u16, user)
}

fn events(mut c: vein.Context) {
    c.sse_topic("room/${c.param("room")}")
}

fn chat(mut ws: vein.WsConn) {
    if ws.kind() is .Text {
        ws.send_text("echo:${ws.text()}")
    }
}

fn routes() -> vein.Engine {
    let e = vein.default()
    e.api_keys(["secret-key"])
    e.get("/users/:id", get_user)
    e.post("/users", create_user)
    e.sse("/events/:room", events)          // serve with vein.run_exchange*
    e.websocket("/ws/:room", chat)
    e
}
```

## What is inside

| Area | What you get |
|---|---|
| **Routing** | Methods, `:params`, `*wildcards`, typed and regex constraints (`:id<u64>`, `:slug<re:[a-z0-9-]+>`), groups, host scoping, named routes with `url` / `url_with` builders, route metadata, `mount` and automatic `OPTIONS` responses. |
| **Binding and validation** | JSON, query, form, multipart, uri, header, XML, YAML, TOML, MessagePack, BSON, protobuf, plain text and NDJSON. Rich `@derive(vein.Form)` mapping for forms and files (`rename_all`, `collection_format`, `strict`, `trim` / `lowercase` / `uppercase`, validated form binding), and `@derive(vein.Validate)` rules with text checks, Zod-style string formats (UUID/GUID, IP/CIDR, MAC, ISO date/time with precision, IBAN, credit card, JWT, hashes, base64, emoji, Nano ID, CUID/CUID2, ULID, XID, KSUID, ISO durations, currency codes and more), integer and fractional bounds, numeric sign/step rules, unique collections, field comparisons, nested structs, custom `FieldRule` types, custom messages, opt-in error metadata (`code`, `expected`, `rule`), localized message catalogs (`en`, `fr`, `es`, `de`) and JSON Schema export. |
| **Extractors** | `FromRequestParts` and `FromRequest` traits, built-in `Json`, `JsonLines`, `Query`, `FormBody`, `Uri`, `Headers`, `MappedForm`, `Validated`, `ValidatedForm`, `BearerToken`, `BasicCredentials`, typed header guards, `Option`, `Either`, tuple and `WithRejection` composition, metadata guards (`MatchedPath`, `OriginalUri`, `RawQuery`, `RawForm`, `NestedPath`) and `CookieJar`. Typed `Rejection`s and `Accept` / language / charset negotiation. |
| **Responses** | JSON (pretty, ASCII, secure, JSONP), text, HTML, raw data, XML/YAML/TOML/CSV/MessagePack/protobuf/BSON renderers, NDJSON, redirects, files and attachments. Signed, encrypted and key-ring cookies, flash messages, server-side sessions, and templates with layouts, partials, filters (built-in plus `date` and custom `e.template_filter` functions), `with` scopes, local macros, loops, conditionals and disk reload. |
| **State and lifecycle** | Shared JSON store, typed `Engine.manage` / `Context.managed` values, typed request extensions, `on_startup` / `on_shutdown` hooks, named fairings (`on_request`, `on_response`, `on_catcher`), startup sentinels, config files (TOML, JSON, YAML, XML, `.env`/`.properties`, with profiles and dot-key flattening), `VEIN_*` environment overlays, `Engine.env_var`, plus status and default error catchers. |
| **Middleware** | CLI flowline access logs (colored status and method, route, latency, size, request id) and structured JSON logs (sampling and field redaction), Basic and multi-account auth, API keys, JWT, CORS, gzip / deflate / zstd response compression, request decompression, body limits, timeouts, keyed and fixed/sliding-window rate limits, CSRF, trusted proxies and real IP, request IDs, secure header policy (HSTS, CSP with `{nonce}`, Permissions-Policy, COOP/COEP/CORP), flash messages, ETag, Last-Modified and Cache-Control policies, response cache, host allowlist, maintenance mode, Prometheus metrics and OpenTelemetry tracing. Write your own as a plain `fn(mut Context)`. |
| **Serving and transports** | Graceful drain through `Shutdown`, signals and tick hooks, with `ServerConfig` for connection limits and timeouts. Multi-threaded Exchange serving (`run_exchange_threads*` / `run_exchange_workers_threads*`): shard reactors over one shared listener with shared store, cron, shutdown and WebSocket Hub, plus `vein.SseHubThreaded` for cross-shard SSE. Worker routes offloaded to OS worker threads via `Engine.*_worker` and `run_exchange_workers*` with an application `http.WorkerHandler` (`WorkerPoolConfig`, bounded `503` + `Retry-After` overload). TLS 1.3 over HTTP/1.1 (`run_tls*`), Unix sockets (`run_unix*`), cleartext HTTP/2 (`run_h2`) and TLS ALPN `h2` (`run_h2_tls`), multi-listener serving with `Engine.share`, OpenAPI 3 export from route metadata (tags, security schemes, query/header parameters, request/response schemas, servers), plus reverse proxy piping. |
| **Streaming** | Chunked responses, lazily produced streams (`stream_from` / `route_stream`), SSE with publish/subscribe, replay and heartbeats, and RFC 6455 WebSockets with permessage-deflate. |
| **Testing** | In-memory `vein.get` / `post_json` / `request` calls run through the real router and pipeline. Exchange helpers (`xget`, `xrequest`) cover streaming routes, and the live testkit (`live_serve*`) spins up loopback servers with HTTP, binary/multipart requests, cookie-jar redirect clients, SSE and WebSocket clients. |

## Documentation

Full guides live in [`docs/`](docs/README.md):

| Guide | What it covers |
|---|---|
| [Getting started](docs/getting-started.md) | Project layout, dependency setup, first server |
| [Routing](docs/guides/routing.md) | Methods, params, constraints, groups, hosts, named routes, mounting |
| [Context, state and binding basics](docs/guides/context.md) | Request accessors, response helpers, middleware flow, shared and typed state |
| [Request binding](docs/guides/binding.md) | Content-type binding, `@derive(vein.Form)`, validation |
| [Extractors and rejections](docs/guides/extractors.md) | `FromRequestParts` / `FromRequest`, built-in extractors, rejections, content negotiation |
| [Errors, lifecycle and config](docs/guides/errors-lifecycle-config.md) | Catchers, startup and shutdown hooks, TOML/JSON/YAML/XML/`.env` config, profiles, `VEIN_*` env |
| [Uploads and files](docs/guides/uploads-and-files.md) | Multipart parts, streaming uploads to disk, `c.file` and attachments |
| [Cookies and sessions](docs/guides/cookies-and-sessions.md) | Cookie attributes, signed, encrypted and ring cookies, sessions |
| [Templates and renderers](docs/guides/templates-and-renderers.md) | Layouts, partials, loops, structure formats, file templates |
| [Middleware](docs/guides/middleware.md) | Every built-in middleware and how to write your own |
| [Serving and transports](docs/guides/serving.md) | `run*`, `run_exchange*`, multi-threaded shards (`run_exchange_threads*`), worker routes (`run_exchange_workers*`), `ServerConfig`, shutdown, TLS, Unix sockets, HTTP/2 |
| [API reference page](docs/guides/api-reference.md) | Opt-in built-in `/docs` page and OpenAPI JSON, config, caching and security |
| [Streaming, SSE and WebSockets](docs/guides/streaming.md) | Chunked streams, SSE rooms and replay, WebSocket routes, proxying, Exchange testing |
| [Testing](docs/guides/testing.md) | In-memory clients, Exchange helpers, live server/SSE/WebSocket testkit |
| [Cookbook](docs/guides/cookbook.md) | Copy-paste recipes for common API tasks |
| [Examples](docs/reference/examples.md) | All example programs and benchmarks |
| [Brand and logo](docs/reference/brand.md) | Master SVGs and PNGs, palette, clear space, favicons and app icons |

## Built for AI agents

Vein ships a guide and a skill so coding assistants can start without reading every page above:

| File | Purpose |
|---|---|
| [LLM guide](docs/reference/llm-guide.md) | Core ideas, common tasks, gotchas and a map of the source files |
| [Agent skill](docs/skills/SKILL.md) | Installable skill with rules, a quick API map and links to references |
| [Quick reference](docs/skills/references/quick-reference.md) | Public API grouped by area |
| [Troubleshooting](docs/skills/references/troubleshooting.md) | Common Blood compiler errors and Vein runtime fixes |
| [`llms.txt`](llms.txt) | Compact link index for LLM tooling |
| [Agent notes](AGENTS.md) | Repository rules and verification steps for coding agents |

## Examples

Runnable programs live in [`examples/`](examples/README.md), one folder each:

| Example | Shows |
|---|---|
| [hello](examples/hello/main.blood) | JSON and text routes, path params, custom 404, graceful drain on signals |
| [todo](examples/todo/main.blood) | REST CRUD on the shared store |
| [notes_api](examples/notes_api/main.blood) | **Full API example**: extractors, validation, rejections, catchers, lifecycle and typed state, auth, negotiation, observability |
| [templates](examples/templates/main.blood) | Layouts, partials, loops, escaping, static CSS |
| [auth](examples/auth/main.blood) | Basic auth, Bearer, API keys, login |
| [sessions](examples/sessions/main.blood) | Cookie sessions with guarded groups |
| [uploads](examples/uploads/main.blood) | Multipart uploads, listing, downloads |
| [stream](examples/stream/main.blood) | SSE, WebSocket echo, chunked streaming, `/shutdown` |
| [tls](examples/tls/main.blood) | HTTPS with TLS 1.3 (`pkg/tls`, pre-alpha) |

See [`examples/README.md`](examples/README.md) for curl walkthroughs and expected output.

## Tests

```sh
blood check              # typecheck framework and examples
blood test               # 309 framework, example and workspace tests
blood lint               # style and lint advice
blood bench -k context   # micro-benchmarks in bench/benchmarks.blood
```

Some work is deferred or blocked outside this package (async handlers, socket-level request
streaming, generic composable layers, HTTP/3, and similar). Blood's TLS and crypto packages used by
`pkg/http` and `pkg/tls` are early pre-alpha and unaudited.
