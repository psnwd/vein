<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/vein-logo-horizontal-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/vein-logo-horizontal-light.svg">
    <img src="assets/brand/vein-logo-horizontal-light.svg" alt="Vein" width="520">
  </picture>
</p>

# Vein

A Gin-style HTTP framework for [Blood](https://github.com/anomalyco/blood), built on Blood's
`pkg/http`.

Vein keeps Gin's small, direct API: a router with `:params` and `*wildcards`, groups, middleware
chains, and a `Context` holding request data and response helpers. On top of that it adds typed
extractors and rejections, JSON-backed state, lifecycle hooks, error catchers, observability,
streaming, SSE and WebSockets, TLS/Unix/HTTP/2 transports, and both in-memory and live test
helpers. It is written in idiomatic Blood.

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

```sh
blood run vein.examples.hello.main      # serves /ping on :8080 (PORT overrides)
blood test                             # 179 framework + example tests
```

## Features

- **Routing.** Methods (`get`, `post`, `put`, `patch`, `delete`, `options`, `head`, `any`),
  `:param` and `*wildcard` segments, typed and regex constraints (`:id<u64>`,
  `:slug<re:[a-z0-9-]+>`), groups, host scoping, named routes with `url` / `url_with` builders,
  route metadata, and `mount` for sub-engines.
- **Requests.** JSON, query, form, uri, header, XML, YAML, TOML, MessagePack, BSON, protobuf and
  plain text binding. Rich `@derive(vein.Form)` mapping for forms, files and nested structs.
  `@derive(vein.Validate)` rules. Custom `FromRequestParts` / `FromRequest` extractors, typed
  `Rejection`s and `Accept` content negotiation.
- **Responses.** JSON (pretty, ASCII, secure, JSONP), text, HTML, raw data, XML/YAML/TOML/CSV/
  MessagePack/protobuf renderers, redirects, files and attachments. Signed, encrypted and
  key-ring cookies, server-side sessions, and templates with layouts, partials, loops,
  conditionals, and loading or reloading from disk.
- **State and lifecycle.** Shared JSON store, typed `Engine.manage` / `Context.managed` values,
  typed request extensions, `on_startup` / `on_shutdown` hooks, TOML config files with profiles
  and `VEIN_*` environment overlays, plus status and default error catchers.
- **Middleware.** Access and structured logs, Basic and multi-account auth, API keys, JWT,
  CORS, gzip, body limits, timeouts, rate limits, CSRF, trusted proxies and real IP, request IDs,
  secure headers, Prometheus metrics and OpenTelemetry tracing. You can also write your own as
  a plain `fn(mut Context)`.
- **Serving and transports.** Graceful drain through `Shutdown`, signals and tick hooks, with
  `ServerConfig` for connection limits and timeouts. TLS 1.3 over HTTP/1.1 (`run_tls*`), Unix
  sockets (`run_unix*`), cleartext HTTP/2 (`run_h2`) and TLS ALPN `h2` (`run_h2_tls`), plus
  reverse proxy piping. The exchange layer adds chunked streams, SSE with replay and heartbeats,
  and RFC 6455 WebSockets with permessage-deflate.
- **Testing.** In-memory `vein.get` / `post_json` / `request` calls run through the real router
  and pipeline. Exchange helpers (`xget`, `xrequest`) cover streaming routes, and the live
  testkit (`live_serve*`) spins up real loopback servers with HTTP, SSE and WebSocket clients.

## Install

Add `vein` as a dependency and grant its capabilities/transitives (see
[Getting started](docs/getting-started.md) for the full manifest and workspace grant setup):

```blood
Package {
    name: "my_app"
    deps: [
        Dep { name: "vein", source: .Path { path: "../vein" },
              caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
    ]
    grants: [
        Grant { via: ["vein", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["vein", "http", "schedule"], caps: [.Clock] }
        Grant { via: ["vein", "http", "tls"], caps: [.Fs] }
        Grant { via: ["vein", "http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

## Documentation

Full guides live in [`docs/`](docs/README.md):

| Guide | What it covers |
|---|---|
| [Getting started](docs/getting-started.md) | Project layout, dependency setup, first server |
| [Routing](docs/routing.md) | Methods, params, constraints, groups, hosts, named routes, mounting |
| [Context, state and binding basics](docs/context.md) | Request accessors, response helpers, middleware flow, shared/typed state |
| [Request binding](docs/binding.md) | Content-type binding, `@derive(vein.Form)`, validation |
| [Extractors & rejections](docs/extractors.md) | `FromRequestParts`/`FromRequest`, built-in extractors, rejections, content negotiation |
| [Errors, lifecycle & config](docs/errors-lifecycle-config.md) | Catchers, startup/shutdown hooks, TOML profiles, `VEIN_*` env |
| [Uploads & files](docs/uploads-and-files.md) | Multipart parts, streaming uploads to disk, `c.file` / attachments |
| [Cookies & sessions](docs/cookies-and-sessions.md) | Cookie attributes, signed/encrypted/ring cookies, sessions |
| [Templates & renderers](docs/templates-and-renderers.md) | Template layouts/partials/loops, formats (XML/YAML/TOML/CSV/MessagePack/...), file templates |
| [Middleware](docs/middleware.md) | Every built-in middleware and how to write your own |
| [Serving & transports](docs/serving.md) | `run*`, `run_exchange*`, `ServerConfig`, shutdown, TLS, Unix sockets, HTTP/2 |
| [Streaming, SSE & WebSockets](docs/streaming.md) | Chunked streams, SSE rooms/replay, WebSocket routes, proxying, Exchange testing |
| [Testing](docs/testing.md) | In-memory clients, Exchange helpers, live server/SSE/WebSocket testkit |
| [Examples](docs/examples.md) | All example programs and benchmarks |
| [Brand and logo](docs/brand.md) | Master SVGs/PNGs, palette, clear space, favicons and app icons |
| [Cookbook](docs/cookbook.md) | Copy-paste recipes for common API tasks |
| [Differences from Gin](docs/differences-from-gin.md) | API mapping and intentional divergences |
| [LLM guide](docs/llm-guide.md) | Practical guide for AI assistants, with recipes, gotchas and a source map |
| [Agent skill](skills/vein/SKILL.md) | Installable skill for coding agents working with Vein |
| [Agent notes](AGENTS.md) | Repository rules and verification steps for coding agents |

If you are an AI assistant, start with [docs/llm-guide.md](docs/llm-guide.md). The repository
also ships [llms.txt](llms.txt) for tool indexes and a self-contained skill under
[`skills/vein/`](skills/vein/SKILL.md) with a quick reference and troubleshooting notes.

## Examples

Runnable programs live in [`examples/`](examples/README.md), one folder each:

| Example | Shows |
|---|---|
| [hello](examples/hello/main.blood) | JSON/text routes, path params, custom 404 |
| [todo](examples/todo/main.blood) | REST CRUD on the shared store |
| [notes_api](examples/notes_api/main.blood) | **Reference API**: extractors, validation, rejections, catchers, lifecycle/typed state, auth, negotiation, observability |
| [templates](examples/templates/main.blood) | Layouts, partials, loops, escaping, static CSS |
| [auth](examples/auth/main.blood) | Basic auth, Bearer, API keys, login |
| [sessions](examples/sessions/main.blood) | Cookie sessions with guarded groups |
| [uploads](examples/uploads/main.blood) | Multipart uploads, listing, downloads |
| [stream](examples/stream/main.blood) | SSE, WebSocket echo, chunked streaming, `/shutdown` |
| [tls](examples/tls/main.blood) | HTTPS with TLS 1.3 (`pkg/tls`, pre-alpha) |

See [`examples/README.md`](examples/README.md) for curl walkthroughs and expected output.

## Development

```sh
blood check          # typecheck framework + examples
blood test           # framework, example and workspace tests
blood lint           # style/lint advice
blood bench -k context   # micro-benchmarks in bench/benchmarks.blood
```

Deferred or externally blocked work (async handlers, socket-level request streaming,
Tower-style layers, HTTP/3, ...) is tracked in [`TODO_LATER.md`](TODO_LATER.md).
Blood's TLS/crypto packages used by `pkg/http` and `pkg/tls` are early pre-alpha and unaudited.
