# Changelog

All notable changes to Vein are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release notes are the section headed by the release tag's version, for example
`## [0.1.0] - 2026-12-26`. Add new work under `[Unreleased]` and move it under a
version heading before tagging a release.

## [Unreleased]

## [0.1.0] - 2026-12-26

First public pre-alpha snapshot of Vein, an HTTP framework for Blood built on
`pkg/http`.

### Added

- **Routing**: methods, `:params`, `*wildcards`, typed and regex constraints,
  groups, host-scoped routes, named routes with URL builders, route metadata,
  route mounting, 404/405 handlers, trailing-slash and fixed-path redirects,
  static files, SPA fallback and directory listings.
- **Request binding**: JSON, query, URI, header, cookie, form, multipart uploads,
  XML, YAML, TOML, MessagePack, BSON, protobuf, plain text and NDJSON, plus
  `@derive(vein.Form)` mapping (renames, nesting, strict keys, collection formats)
  and `@derive(vein.Validate)` rules.
- **Extractors and rejections**: `FromRequestParts` / `FromRequest`, built-in
  `Json`, `JsonLines`, `Query`, `FormBody`, `Uri`, `Headers`, `MappedForm`,
  `Validated`, `BearerToken`, `BasicCredentials`, metadata guards, `CookieJar`,
  `Option`, `Either`, tuples, `WithRejection`, typed rejections and `Accept`
  negotiation.
- **Responses and renderers**: JSON variants (pretty, ASCII, secure, JSONP),
  text, HTML, raw data, redirects, files and attachments, XML/YAML/TOML/CSV/
  MessagePack/protobuf/BSON and NDJSON renderers, templates with layouts,
  partials, loops, conditionals and disk reload.
- **State and lifecycle**: shared JSON store, typed managed state, request
  extensions, startup/shutdown hooks, named fairings, startup sentinels, TOML
  config with profiles and `VEIN_*` overlays, status and error catchers, ETag,
  idempotency keys, cron jobs and job queues.
- **Cookies and sessions**: signed, encrypted and key-ring cookies, server-side
  sessions and flash messages.
- **Middleware**: access and structured logging, Basic and multi-account auth,
  API keys, JWT, CORS, gzip/compress (gzip, deflate, zstd), request
  decompression, body limits, timeouts, rate limits, CSRF, trusted proxies and
  real IP, request IDs, secure headers, Prometheus metrics and OpenTelemetry
  tracing.
- **Serving and transports**: `run*`, `run_exchange*`, `run_on_signals`,
  `ServerConfig`, graceful drain and `Shutdown` handles, tick hooks, TLS 1.3,
  Unix sockets, HTTP/2 (h2c and ALPN h2), multi-listener `Engine.share` and
  reverse proxy piping.
- **Streaming and WebSockets**: chunked and lazily produced responses, SSE
  publish/subscribe with replay and heartbeats, and RFC 6455 WebSockets with
  permessage-deflate.
- **Testing**: in-memory `VeinApp` request helpers, `VeinExchange` helpers and a
  live loopback testkit with HTTP, SSE and WebSocket clients.
- **Packaging and tooling**: Git package dependency support, examples, guides,
  LLM guide, agent skill, brand assets, CI and release workflows.

### Notes

- Vein and Blood are early pre-alpha. Cryptography and TLS are unaudited; do not
  use them for hostile production traffic.
