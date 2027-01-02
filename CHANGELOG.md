# Changelog

All notable changes to Vein are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release notes are the section headed by the release tag's version, for example
`## [0.1.0] - 2026-12-26`. Add new work under `[Unreleased]` and move it under a
version heading before tagging a release.

## [Unreleased]

## [0.2.4] - 2027-01-02

### Added

- **Blood 0.0.30 support**: toolchain, CI setup and lockfiles updated to Blood `0.0.30`
  (including the `0.0.29` API migration). Documentation notes the cross-platform
  `tls.awslc` / `crypto.awslc` native backends alongside `tls.Unaudited` / `crypto.Unaudited`;
  OTLP exports inherit Blood's default `OTel-OTLP-Exporter-blood/0.0.30` `User-Agent`.

### Changed

- **Blood 0.0.29 runtime migration**: Vein internals now use owned `std.os.Fd` /
  `std.os.BorrowedFd` descriptors and `std.SlotMap` backing for live WebSocket sessions,
  WebSocket cluster peers and standalone WebSocket server connections instead of raw
  descriptor integers and `std.os.from_raw` (applications need no `std.os.Libc` / `ffi`
  capability). `http.SocketTransport` borrows its listener, WebSocket upgrades decline
  detached custom-transport connections through `http.DetachedConn.into_fd`'s `Result`, and
  the removed `http.FetchError.UnsupportedAddress` match arms are gone.
- JWT bearer middleware now uses Blood's `jwt.Validation.AudiencePolicy`: a configured
  `audience` requires that audience claim (`Contains`), while an empty `audience` keeps the
  previous permissive behavior (`Any`) instead of rejecting tokens that carry an `aud` claim.

## [0.2.3] - 2026-12-30

### Added

- **Blood 0.0.27 support**: toolchain, CI setup and lockfiles updated to Blood `0.0.27`
  (`tls.Tls` / `crypto.Crypto` capability migration, explicit `tls.Server` handles, and the
  new `http.FileOptions` / `http.DotfilePolicy` support). `StaticOptions.dotfiles` exposes the
  static-file dotfile policy (`.Forbid` by default, `.WellKnown`, or `.Allow`).

### Changed

- `Engine.run_exchange*`, threaded/worker Exchange runners, `run_tls*`, `run_unix*`, `run_h2*`,
  and the WebSocket test helpers now need `tls.Tls`; provide `tls.Unaudited` (or another
  `tls.Tls` layer) at the entry point or test scope.
- TLS server entry points and `WsTlsServer` now take a `tls.Server` handle created with
  `tls.Tls.open_server(ServerConfig)` instead of `tls.TlsServer`.
- The JWT bearer middleware uses the pure-Blood `crypto.Unaudited` layer internally because
  plain `fn(mut Context)` handler values cannot carry `needs`.

## [0.2.2] - 2026-12-29

### Added

- **WebSocket origin protection**: Engine WebSocket handshakes now enforce same-origin by
  default against the request `Host`, accept non-browser clients without `Origin`, and can be
  configured with `Engine.set_websocket_allowed_origins([...])` (route-config scoped; `["*"]`
  allows any browser origin). Rejected origins answer `403`.
- **Resource bounds**: session records are capped at `vein.SESS_MAX_RECORDS` (4096) with
  least-recently-used eviction, and the shared response cache is capped at
  `vein.RESPONSE_CACHE_MAX_ENTRIES` (1024) with one-entry eviction.
- **Contract compatibility hardening**: `Engine.check_contract` now treats request and response
  schemas directionally and compares `$ref`, `oneOf`/`anyOf`/`allOf`, nullable/composite
  keywords, and `readOnly`/`writeOnly` properties.
- **OpenAPI 3.0 schema downgrade**: `Engine.openapi()` converts JSON Schema 2020-12 nullable,
  const and exclusive-bound constructs for OpenAPI 3.0.3; `vein.openapi_30_schema(json)` exposes
  the converter.
- **Atomic rate-limit store contract**: `vein.RateLimitStore.check_and_increment`,
  `vein.rate_limit_store_check(..., RateLimitStorePolicy)` with timeout and fail-open/fail-closed
  handling; `RateLimitBackend` implements the store contract.
- **Production tests**: OTLP/HTTP export success and failure stats, WebSocket slow-client
  isolation and room/topic/presence cleanup, rate-limit bucket eviction, store adapter policy,
  and template recursion guards.

### Fixed

- **Session hardening**: session ids now come from `Context.random_bytes` mixed with the optional
  cookie secret (seeded through `Engine.seed_entropy`, and seeded automatically by the
  `run_exchange*`/`run_tls*`/`run_unix*` serving paths); `session_destroy()` followed by
  `session_set()` in the same request starts a fresh id and empty record instead of keeping the
  old id/data; persisted records whose timestamps are ahead of the monotonic clock expire instead
  of surviving forever; the session table is bounded and evicts the least recently used record.
- **Response cache auth isolation**: `api_keys` / `api_keys_header` mark requests with
  `vein.CACHE_BYPASS_KEY` so authenticated responses are never stored or replayed across keys;
  the cache is bounded and evicts one entry at capacity.
- **Private cookie nonces** now use the engine randomness generator (`Context.random_bytes`)
  instead of counter/clock hashing alone.
- **WebSocket handshakes** apply route-scoped allowed origins (same-origin default) and reject
  bad origins with `403`; `HandshakeConfig.allowed_origins` now defaults to same-origin when
  empty.
- **Entropy across store loads**: loading a persisted store snapshot preserves entropy seeded on
  the engine before startup instead of replacing it with the older snapshot seed.
- Basic HTTP auth token comparison now uses constant-time equality.
- Rate-limit bucket tables now evict the oldest bucket at capacity instead of clearing every
  active quota.
- CSRF token generation now mixes `Context.random_bytes` plus the optional secret and counters.
- Corrected `Engine.flush_otlp` documentation to match `otel.http.Exporter` retry/drop semantics.
- Added the referenced `TODO_LATER.md` file and updated example commands to package entry points.

## [0.2.1] - 2026-12-29

### Added

- **OpenAPI 3.1 export**: `Engine.openapi_31` / `Engine.openapi_31_with` emit
  `"openapi":"3.1.0"` with `jsonSchemaDialect` set to JSON Schema 2020-12; existing
  `Engine.openapi*` stay on 3.0.3. `ApiDocsConfig.openapi_version` selects the version for the
  built-in API reference page. `Engine.route_request_schema_of<T>` and
  `Engine.route_response_schema_of<T>` register a validated struct and attach it to a route in
  one call.
- **API versioning helpers**: `Engine.api_version`, `Engine.group_versioned`,
  `Engine.version_headers`, `Engine.require_api_version`, `Engine.route_deprecated` and
  `Engine.route_api_version`; OpenAPI operations carry `deprecated`, `x-vein-api-version`,
  `x-vein-sunset` and `x-vein-replacement`.
- **Contract checks**: `Engine.contract_snapshot` captures routes, schemas, parameters, security
  and deprecation as JSON; `Engine.check_contract` flags removed routes and breaking changes,
  including nested schema property removal, type/format changes, newly required or no-longer
  required fields, removed enum values and parameter/security changes.
- **Reliability primitives**: `vein.RetryPolicy` (exponential backoff, retryable statuses,
  deterministic jitter) and shared `vein.CircuitBreaker` handles with closed/open/half-open
  transitions and probe limits.
- **Distributed rate limiting**: shareable `vein.RateLimitBackend` handles, snapshot/merge
  synchronization across processes, and `Engine.rate_limit_shared` fixed-window middleware.
- **WebSocket namespaces**: `vein.ws.namespaced_key` and `Hub.*_ns` room/topic/presence helpers.
- **Production-readiness suite**: `tests/production_readiness_tests.blood` exercises concurrent
  `RateLimitBackend` check/increment and snapshot/merge, concurrent half-open `CircuitBreaker`
  probes and result races, deterministic limiter clock boundaries/rollback and parent-child span
  identity. Run it independently with `blood test tests/production_readiness_tests.blood`.
- **OpenTelemetry helpers**: `Context.traceparent`, `tracestate`, `trace_context`, `trace_headers`,
  `Context.inject_trace_context`, `Context.trace_start_child` / `trace_finish_child`,
  `Engine.span_batch_stats` and `Engine.flush_otlp`.
- **Brotli compression**: `Engine.compress` / `chosen_encoding` / `compress_payload` negotiate
  `br` (preferred on quality ties), `Engine.request_decompression` decodes `Content-Encoding: br`
  bodies, and dynamic static compression can emit Brotli.
- **Blood 0.0.26 support**: toolchain and package lock target Blood 0.0.26. `Engine.flush_otlp`
  uses `otel.http.Exporter` and returns `Result<otel.BatchStats, vein.OtlpError>`;
  `Context.store_update` requires `T: std.Storable` to match the new mutability rule; `tls.io`,
  `otel.http` and `brotli` are declared package dependencies.

### Fixed

- OpenTelemetry request and child spans now use the real elapsed time since the request started
  for their start and end timestamps instead of reusing the request-start wall time.
- The tracing middleware now preserves `tracestate` on responses and exposes the active trace
  context to handlers and outbound requests.

## [0.2.0] - 2026-12-28

### Added

- **Supervisor-owned WebSocket cluster node**: `Engine.set_websocket_cluster(bind_port, config, peers)`
  lets `run_exchange_threads*` / `run_exchange_workers_threads*` bind a `vein.ws.ClusterNode`
  over the shared WebSocket route Hub, dial peer nodes and poll federation events on the
  supervisor thread for both cleartext and TLS threaded runners. Local room/topic broadcasts
  cross process boundaries and remote events apply once with `(origin, seq)` deduplication.
- **Shared-listener connection-cap pausing**: multi-shard threaded servers
  (`run_exchange_threads*`, `run_exchange_workers_threads*`, and TLS variants) force
  `Config.queue_at_cap` for their shared listener. A shard at its `max_conns` cap now disarms
  its own listener registration and leaves waiting connections for shards with spare capacity,
  instead of accepting and immediately closing connections that another shard could serve
  (which could starve peers under a connect flood, especially on Windows). Threaded listeners
  also use a 32,768 backlog instead of `pkg/http`'s 1,024 to absorb connect bursts.
- **Optional supervisor heap trimming**: `Engine.set_heap_trim_interval(interval_ms)` asks the
  supervisor of threaded servers to call best-effort `std.mem.trim_heap()` periodically
  (`0` disables, the default). It runs outside shard reactors; whether pages are returned is
  allocator/OS dependent.
- **Named worker route helpers**: `put_worker_named`, `patch_worker_named`,
  `delete_worker_named` and `head_worker_named` complete the named worker-route builder set
  alongside `get_worker_named` / `post_worker_named` so an application `http.WorkerHandler`
  can dispatch by stable `meta.route_id`.
- **Multi-threaded Exchange serving**: `vein.run_exchange_threads`, `_with`, `_on_signals`,
  `_on_signals_with` and the matching `run_exchange_workers_threads*` entry points serve
  cleartext HTTP, SSE and WebSocket routes on N in-process `VeinExchange` shards over one shared
  non-blocking listener (`std.tasks.PoolTasks` carriers). The builder closure
  `(mut Engine) -> ()` runs once for the lifecycle engine and once per shard; the shared state
  store, shutdown flag, telemetry, cron schedule and `vein.ws.Hub` span shards, while startup
  hooks, store load/flush, shutdown hooks and the tick hook run once for the server; the
  threaded `_with` tick callback signature is `|u64, vein.JobQueue| -> http.TickAction`, so it
  can drain jobs from the shared store. Each worker variant creates one `http.WorkerPool` per
  shard.
- **Multi-reactor SSE hub**: `vein.SseHubThreaded(http.SseHubConfig {})` implements
  `http.SseHub` for threaded servers with per-shard owner queues and reactor wakes; standard
  single-reactor `http.SseHub.Memory` fails closed when SSE routes are served on multiple shards.
- **Cross-shard WebSocket delivery**: legacy `WsConn.subscribe` / `Context.ws_broadcast`
  subscriptions are mirrored through the shared `vein.ws.Hub` (reserved topic prefix), so
  broadcasts reach sessions on every shard; rooms, pub/sub, presence and recovery already share
  the Hub.
- **Partitioned WebSocket Hub**: `vein.ws.Hub` now owns `HUB_PARTITIONS` (16) independent
  partition mutexes. Connections are partitioned by id with local membership notes; rooms,
  topics, presence rooms and recovery sessions are owned by the partition selected by hashing
  their name. Publishing snapshots targets from the owner partition, then fans out in place with
  `Map.modify` to each recipient partition without holding two partition locks, skips offline
  session scans via an atomic counter when no sessions are offline, keeps federation recording
  behind a lock-free enabled flag, and wakes registered Exchange shard reactors with a
  non-blocking waker registry (`Hub.register_waker` / `Hub.unregister_waker`). `HubStats` exposes
  `partitions`. Legacy single-reactor and clustering APIs are unchanged.
- **Multi-threaded TLS Exchange**: `run_exchange_tls_threads`, `_with`, `_on_signals`,
  `_on_signals_with` and the matching `run_exchange_tls_workers_threads*` entry points shard the
  TLS 1.3 front proxy and the internal cleartext Exchange over the same shared store, shutdown
  flag, telemetry, cron state and partitioned `vein.ws.Hub`. TLS handshakes and stream crypto run
  across proxy shards sharing one `tls.TlsServer`; graceful shutdown drains exchange shards while
  proxy shards stop accepting and forward final frames. `Engine.run_exchange_tls` remains the
  single-reactor form.
- **WebSocket tuning snapshots**: `vein.WebSocketConfig`, `Engine.websocket_config()` and
  `Engine.set_websocket_config(cfg)` carry WebSocket settings from a config loader into shard
  builders.
- **Batched store reads**: `Context.store_get_many<T>(keys)` reads many JSON slots in small lock
  batches and decodes them outside the store lock, cutting multi-shard store contention in
  list/filter/export handlers (the `taskapi` list/filter/export paths use it).
- **Concurrent store and response helpers**: `Context.store_incr_u64(key, delta)` and
  `Context.store_push_u64(key, value)` perform atomic read-modify-write under one store lock
  (safe for shared counters and id lists across shards), `Context.store_set_raw` /
  `Context.store_get_raw` store opaque text without JSON encoding, `Context.write_text` replies
  with an explicit content type, and `vein.csv_string` / `vein.xml_string` render CSV/XML without
  writing a response. `taskapi` uses these for concurrency-safe sequences/id lists and a
  per-project task-generation cache in front of list/filter/export.
- **Request hot-path and cache helpers**: per-request `Context` config snapshots are borrowed from
  the matched route instead of cloning the config map; `Context.header_set` appends when a header
  is absent and `set_body_text` assigns the byte buffer without an extra copy; query bindings reuse
  the already-parsed query pairs (keeping strict URL-decoding errors), URI bindings borrow the
  route params, and media negotiation has an allocation-free exact/wildcard fast path. New helpers
  `Context.store_get_many_raw(keys)`, `Context.write_store_prefixed(key, prefix, code, content_type)`
  and `Engine.manage_raw(key, text)` support versioned read-through caches that copy cached bodies
  straight from the store slot. The request-id middleware uses a lock-free shared counter, the JWT
  middleware memoizes verified tokens in a per-engine cache namespaced by its verifying config,
  and metrics updates share handles out of the telemetry lock.
- **Built-in API reference**: opt-in `Engine.api_docs(path = "/docs")` and
  `Engine.api_docs_with(ApiDocsConfig { ... })` (disabled by default) serve a self-contained
  HTML reference at `/docs`, its OpenAPI 3 JSON at `/openapi.json`, and built-in CSS/JS/icon
  assets. The page renders any API's route metadata: grouped endpoints, search and method
  filter, parameter and schema tables, request/response samples, deep links and responsive
  navigation; no CDN or external requests. `ApiDocsConfig` customizes paths, title, API title,
  version, description and cache lifetime. Browser assets live under `assets/api-docs/` and are
  embedded into `server/api_docs_assets.blood` by `tools/embed_assets.blood`; the reusable
  `Engine.embedded_asset` (`EmbeddedAsset`) serves in-memory static assets with content type,
  cache policy and security headers.
- **Atomic store update and idempotency claims**: `Context.store_update<T>(key, move fallback, change)`
  runs a JSON read-modify-write under one store lock for lost-update-free handlers. Idempotency
  keys gain `Context.idempotency_claim(key, ttl_secs, pending_secs) -> IdemClaim` (`Fresh`,
  `Replayed`, `InFlight`), pending markers with a 300-second default lifetime, per-claim owner
  tokens, `Context.idempotency_release(key)`, and first-saved-response protection in
  `idempotency_save`. `idempotency_replay` remains for compatibility but is documented as
  unsafe for concurrent duplicates.

### Changed

- Updated Blood dependencies and toolchain to 0.0.25.
- **README and docs**: the main README now links the hosted documentation at
  https://docs.bloodvein.xyz/ (in the badges, navigation, docs section and `llms.txt`), shows a
  visual request-pipeline overview and a short feature card grid, a compact collapsible
  quick-start manifest, a self-contained API sample, grouped documentation cards, refreshed
  examples and test notes, and a pre-alpha callout near the top. The detailed capability
  checklist moved to `docs/reference/features.md`.

### Fixed

- **CSRF token generation** now increments its counter atomically with `Context.store_incr_u64`,
  so concurrent safe requests cannot generate the same token.
- **Sessions example** now uses 48-hex-character random session IDs from the engine generator
  seeded from the OS random source in `main`, removing the concurrent-login duplicate ID race and
  making the example cookie unguessable.
- **Idempotency claims** now carry an owner token: a late `idempotency_release` cannot free a newer
  request's claim, and a late `idempotency_save` cannot overwrite a response that was already saved.
- **Todo and uploads examples** now use atomic store updates (and a monotonic todo ID counter) so
  concurrent requests under multi-threaded serving do not lose entries or duplicate IDs. Parallel
  tests cover one keyed handler running once across eight shards, unique todo IDs with no missing
  items, and complete upload listings.

## [0.1.100] - 2026-12-27

### Added

- **Validation metadata and localization**: `FieldError` gains optional `code`, `expected` and
  `rule` fields, opt-in through `@vein.Validate(detailed)` on the struct header so default JSON
  stays unchanged; `vein.ValidationMessages` with built-in `en`, `fr`, `es` and `de` catalogs
  and `validate_with_messages` / `bind_validated_with_messages` /
  `bind_form_mapped_validated_with_messages` helpers.
- **Validation formats**: `xid`, `ksuid` and `iso_duration` rules, derive attributes, format
  helpers and JSON Schema mappings.
- **Templates**: `date` filter with strftime-style patterns, custom filters through
  `Engine.template_filter(name, fn(str, str) -> str)`, and local macros
  (`{{#macro name}}...{{/macro}}` plus `{{@name key=value ...}}`) that merge across partials.
- **Forms and uploads**: form transforms (`trim`, `lowercase`, `uppercase`),
  `bind_form_mapped_validated<F>`, `ValidatedForm<F>`, and upload type, extension and total-size
  allowlists (`allowed_types`, `allowed_extensions`, `max_total_bytes`).
- **OpenAPI 3**: route metadata helpers for request/response schemas, tags, security
  requirements, query/header parameters, security schemes (bearer, basic, API key, raw JSON),
  servers and top-level tags; parameter constraints export as schemas with regex patterns.
- **Static files**: directory listing sort/hidden/filter options, custom `not_found` page,
  cache presets, dynamic gzip/deflate/zstd compression, and `vein.static_cache_header`.
- **Response caching and validators**: `ETag` / `CachePolicy` middleware, `last_modified` with
  `set_last_modified`, `c.enforce_if_match`, and shared `response_cache`.
- **Middleware**: fixed and sliding window rate limiters, host allowlist, CSP nonces,
  maintenance mode, structured logger sampling plus extra redaction fields, typed config
  readers, automatic `OPTIONS`, and language/charset negotiation.
- **Testing**: live testkit binary and multipart requests plus `vein.live_client` with cookie
  jar and redirect following.

### Changed

- Updated Blood dependencies and toolchain to 0.0.24: OpenTelemetry trace contexts now use
  `otel.TraceContext` / `std.log.SpanContext`, and removed `http.FetchError.Downgrade` and
  `TooManyRedirects` matches.
- Renamed `bench/benchmarks.blood` to `bench/benchmarks_tests.blood` so fetched Git packages
  skip benchmarks without workspace-relative batch paths.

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
