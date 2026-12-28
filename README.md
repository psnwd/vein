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
  <a href="#tests"><img alt="319 tests passing" src="https://img.shields.io/badge/tests-319%20passing-2ea043?style=flat-square"></a>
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
blood test                             # 319 framework and example tests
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

<p align="center">
  <img src="assets/readme/whats-inside.svg" alt="Vein request pipeline: routing, middleware, binding and validation, handler and context, with shared store, background work, transports and testing" width="100%">
</p>

One namespace, one dependency, and a direct request path. The main pieces:

<table>
  <tr>
    <td width="33%" valign="top" align="center">
      <img src="assets/readme/icon-routing.svg" width="56" alt="">
      <h3>Routing and binding</h3>
      <p>Typed params, wildcards, groups, hosts and mounts. JSON, query, form, multipart, XML, YAML, TOML, MessagePack, BSON and protobuf input through extractors.</p>
      <p><a href="docs/guides/routing.md">Routing</a> · <a href="docs/guides/binding.md">Binding</a> · <a href="docs/guides/extractors.md">Extractors</a></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="assets/readme/icon-binding.svg" width="56" alt="">
      <h3>Validation and auth</h3>
      <p>Derive validation with localized messages and JSON Schema export, JWT, API keys and Basic auth, CSRF, signed and encrypted cookies, and server-side sessions.</p>
      <p><a href="docs/guides/binding.md">Validation</a> · <a href="docs/guides/cookies-and-sessions.md">Cookies and sessions</a></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="assets/readme/icon-middleware.svg" width="56" alt="">
      <h3>Middleware that ships</h3>
      <p>Structured logs, CORS, compression, body limits, rate limits, caching, ETags, metrics, OpenTelemetry tracing, secure headers and maintenance mode.</p>
      <p><a href="docs/guides/middleware.md">Middleware</a> · <a href="docs/guides/context.md">State and helpers</a></p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top" align="center">
      <img src="assets/readme/icon-realtime.svg" width="56" alt="">
      <h3>Streaming and realtime</h3>
      <p>Chunked and lazy streams, SSE with replay and heartbeats, RFC 6455 WebSockets with permessage-deflate, rooms, topics, presence and cross-process federation.</p>
      <p><a href="docs/guides/streaming.md">Streaming and SSE</a> · <a href="docs/guides/websocket-engine.md">WebSocket engine</a></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="assets/readme/icon-serving.svg" width="56" alt="">
      <h3>Serving and transports</h3>
      <p>Multi-threaded shards and worker routes, graceful drain, cron and job queues, TLS 1.3, HTTP/2, Unix sockets, OpenAPI export and a built-in API reference page.</p>
      <p><a href="docs/guides/serving.md">Serving</a> · <a href="docs/guides/api-reference.md">API reference</a></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="assets/readme/icon-testing.svg" width="56" alt="">
      <h3>Testing and tooling</h3>
      <p>In-memory request helpers, a live loopback testkit with HTTP, SSE and WebSocket clients, runnable examples, an LLM guide and an installable agent skill.</p>
      <p><a href="docs/guides/testing.md">Testing</a> · <a href="examples/README.md">Examples</a> · <a href="docs/reference/llm-guide.md">LLM guide</a></p>
    </td>
  </tr>
</table>

<p align="center">
  <a href="docs/reference/features.md"><strong>Full feature checklist</strong></a>
</p>

## Documentation

Full guides live in [`docs/`](docs/README.md):

| Guide | What it covers |
|---|---|
| [Getting started](docs/getting-started.md) | Project layout, dependency setup, first server |
| [Feature overview](docs/reference/features.md) | Full capability checklist, moved from this README |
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
blood test               # 319 framework, example and workspace tests
blood lint               # style and lint advice
blood bench -k context   # micro-benchmarks in bench/benchmarks.blood
```

Some work is deferred or blocked outside this package (async handlers, socket-level request
streaming, generic composable layers, HTTP/3, and similar). Blood's TLS and crypto packages used by
`pkg/http` and `pkg/tls` are early pre-alpha and unaudited.
