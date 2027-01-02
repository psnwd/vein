# Built-in middleware

- `vein.logger`: CLI access logger; `vein.default()` installs it for you, and `e.logger()` /
  `e.logger_with(LoggerConfig { ... })` register it explicitly. It measures the chain with
  `std.perf.now_ns` and writes one colored "flowline" to stderr through the layer's log
  flush:

  ```text
  [vein] 2023-11-14 22:13:20.123 | 200 | GET     /users/42?tab=posts (/users/:id) |    1.24ms |   1.2KB |     203.0.113.7 | req-7
  ```

  Columns are: `[vein]` tag, UTC timestamp with milliseconds (`log_timestamp_utc`), three-digit
  status chip, HTTP method padded to 7 characters, path plus query (unless `skip_query`) plus
  the matched route pattern when it differs, right-aligned adaptive latency (`ns`/`us`/`ms`/
  `s`/`m`), right-aligned response bytes (`B`/`KB`/`MB`/`GB`), client IP resolved through
  `c.real_client_ip()` (so forwarding headers are only trusted after `set_trusted_proxies`; `-`
  when unknown), request id from the `"request_id"` context key or `X-Request-ID`, and a red
  `! error` trailer (with `(+N more)`) when `c.error(...)` was called.
  `LoggerConfig` fields: `colors` (`std.sys.ColorMode`: `Auto` colors only when stderr is a
  terminal, `Always`, `Never`), `skip_query`, `skip_paths` (exact paths such as `/health`),
  `show_client_ip`, `show_request_id`, `show_route`. The same values can be set directly with
  the `vein.logger.color`, `vein.logger.skip_query`, `vein.logger.skip_paths` (comma-separated),
  `vein.logger.show_client_ip`, `vein.logger.show_request_id` and `vein.logger.show_route`
  config keys; register the logger before routes so config is snapshotted per route.
  `vein.format_cli_log(CliLogEntry { ... }, config, terminal)` renders a line manually and
  `logger_config_from_context(c)` reads the route's config. Response size counts queued body
  bytes (`Context.response_bytes`: buffered body plus stream chunks; `c.file` responses report
  `0`).
- `e.basic_auth(user, password)`: adds HTTP Basic auth to the current (group-scoped) middleware
  stack. Accepted requests get the username in `c.must_get("user")`;
  failures answer `401` with `WWW-Authenticate: Basic realm="Authorization Required"`.
- `e.cors(allow_origins)`: CORS middleware. `allow_origins` is a comma-separated list of allowed
  origins or `"*"`. Allowed `Origin` requests get `Access-Control-Allow-Origin` (and
  `Vary: Origin` for explicit lists); `OPTIONS` preflight requests (carrying
  `Access-Control-Request-Method`) get allowed methods, the requested headers echoed back,
  `Access-Control-Max-Age: 600`, and are answered `204` without running the handler. Use it at
  engine level so preflight for every path (including unknown ones) is answered.
- `e.request_id()`: echoes a valid incoming `X-Request-ID` (1..=128 bytes) or assigns
  `req-<n>`, sets it as the `X-Request-ID` response header, and stores it under the
  `"request_id"` context key.
- `e.secure_headers()`: sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and
  `Referrer-Policy: no-referrer` unless the handler already set each header.
- `e.secure_headers_with(vein.SecurityPolicy { ... })`: the same middleware with a fuller
  policy. `nosniff`, `frame_options` and `referrer_policy` default to the classic values and can
  be disabled (`false` or an empty string); `hsts_max_age` (seconds, with
  `hsts_include_subdomains` and `hsts_preload`), `content_security_policy`,
  `permissions_policy`, `cross_origin_opener_policy`, `cross_origin_embedder_policy` and
  `cross_origin_resource_policy` are emitted only when set. Like the classic middleware, a
  header the handler already wrote is kept. Register it before routes that need the policy
  because config is snapshotted per route at registration. A `{nonce}` placeholder in the CSP
  value is replaced with a per-request nonce (`c.csp_nonce()` returns the same value for
  inline `<script>`/`<style>` tags, and `c.csp_nonce_attr()` returns `nonce="..."`); a fresh
  nonce is generated at response time when the handler did not ask for one.
- `e.gzip()` / `e.gzip_with(level, min_size)`: gzip response compression (`std.compress.gzip`).
  Compresses buffered responses only when the client accepts gzip (`Accept-Encoding: gzip`, honoring
  `q=0` and `*`), the body is at least `min_size` bytes (default `512`), the content type is
  compressible, and no `Content-Encoding` is already set. Adds `Content-Encoding: gzip` and
  `Vary: Accept-Encoding`; `HEAD`, `204`/`304`, `c.file`, and chunked streams are left alone.
- `e.compress()` / `e.compress_with(level, min_size)`: response compression negotiated over
  brotli, zstd, gzip and deflate (zlib) using the client's `Accept-Encoding` q-values (ties
  prefer brotli, then zstd, then gzip, then deflate). Brotli is available through Blood 0.0.30's
  `pkg/brotli`. Like `gzip`, it skips small bodies, non-compressible types, `HEAD`,
  `204`/`304`, already encoded bodies and `c.file`, but it also compresses queued
  `c.stream_write` chunks into one encoded body. Lazily produced `stream_from` routes and
  precompressed static files are left alone. `vein.chosen_encoding(accept)` and
  `vein.encoding_quality(accept, coding)` expose the negotiation helpers.
- `e.request_decompression()` / `e.request_decompression_with(max_bytes)`: decodes request
  bodies carrying `Content-Encoding: br`, `zstd`, `gzip` or `deflate` (zlib) before later middleware
  and handlers run (default decoded cap is 4 MiB). `c.raw_data()`, `c.body_str()`,
  `c.request_body_view()`, binding and extractors all see the decoded bytes. An unsupported
  coding answers `415` `{"error":"unsupported Content-Encoding: ..."}`; corrupt data or output
  over the cap answers `400` `{"error":"invalid ... request body"}`. Register it before body
  binding middleware and handlers. Custom middleware can replace the effective body with
  `c.replace_body(bytes)` and check `c.has_replaced_body()`.
- `e.flash()`: one-shot flash messages carried in the `vein_flash` cookie (URL-encoded JSON,
  `Path=/`, HttpOnly, SameSite=Lax). A handler queues a notice with `c.flash(kind, message)` or
  `c.flash_redirect(code, location, kind, message)`; after the chain the middleware writes the
  cookie. On the next request `c.has_flash()` checks for it and `c.take_flash()` returns
  `Vec<FlashMessage { kind, message }>` and queues the cookie deletion.
- `e.etag()` / `e.etag_with(weak)`: automatic ETag middleware. Buffered `200` GET/HEAD responses
  without an `ETag` get a BLAKE3-derived tag (weak `W/"..."` by default, strong with
  `etag_with(false)`), and a matching `If-None-Match` request (`*` or tag list, weak comparison)
  turns the response into `304` with an empty body. Existing handler `ETag` headers are kept and
  still checked. Streams, `c.file`, redirects and errors are untouched. `c.set_etag`,
  `c.if_none_match`, `c.if_match` and `c.send_not_modified` remain available for manual control.
- `e.cache_control("public, max-age=60")` / `e.cache_policy(vein.CachePolicy { ... })`: default
  `Cache-Control` middleware (set before the handler, so handlers can override it). `CachePolicy`
  covers `max_age_secs`, `s_maxage_secs`, `public`, `private`, `no_cache`, `no_store`,
  `must_revalidate`, `proxy_revalidate`, `stale_while_revalidate_secs`, `immutable` and
  `no_transform`; `vein.cache_control_header(policy)` formats the value and
  `c.cache_control(value)` sets the header directly.
- `e.last_modified()` plus `c.set_last_modified(unix_secs)` / `c.set_last_modified_ns(ns)`:
  the handler sets a `Last-Modified` HTTP-date and records the timestamp; after the chain, a
  `200` `GET`/`HEAD` response whose `If-Modified-Since` is at or after that timestamp (one
  second resolution) becomes `304` with an empty body. `If-None-Match` takes precedence.
  `vein.parse_http_date_ns(text)` parses IMF-fixdate headers. `c.enforce_if_match(etag)` checks
  `If-Match` and aborts with `412` `{"error":"precondition failed"}` when it does not match.
- `e.response_cache(ttl_secs)`: shared in-process cache for anonymous `GET` `200` responses,
  stored in the engine's shared store (`ttl_secs = 0` keeps entries until evicted or cleared; the
  table is capped at `vein.RESPONSE_CACHE_MAX_ENTRIES` = 1024 entries and evicts one entry at
  capacity). Requests carrying `Cookie` or `Authorization` bypass it (`X-Cache: BYPASS`), and the
  built-in `api_keys` / `api_keys_header` middleware marks requests with
  `vein.CACHE_BYPASS_KEY` so authenticated responses are never stored or replayed across keys;
  custom header-based auth should do the same. Responses with `Set-Cookie`, `Content-Encoding`,
  or `Cache-Control: no-store` / `private` are not stored, and non-`Accept-Encoding` `Vary` values
  disable caching. Hits replay status, `Content-Type`, `ETag`, `Cache-Control` and body with
  `X-Cache: HIT`; stored misses carry `X-Cache: MISS`.
- `e.rate_limit(requests_per_second, burst)` keys buckets by real client IP;
  `e.rate_limit_global(...)` uses one bucket; `e.rate_limit_with(rps, burst, key_source)` chooses
  `"ip"`, `"global"`, `"api_key"`, `"user"`, `"session"`, `"route"` (per-route client IP) or
  `"header:<Name>"`. Missing credentials fall back to the client IP bucket.
  `e.rate_limit_fixed(max_requests, window_secs, key_source = "ip")` adds a fixed-window
  limiter (the counter resets at each window boundary), and
  `e.rate_limit_sliding(max_requests, window_secs, key_source = "ip")` adds a sliding-window
  limiter that weights the previous window and the current window. Window limiters accept the
  same key sources, share the telemetry table, use the same `429` `Retry-After` response and
  are capped at 4096 buckets (the oldest bucket is evicted when full rather than clearing all
  counters). Limiter settings are part of route config, so register routes before changing the
  limiter.
- `Engine.set_rate_limit_backend(move backend)` + `e.rate_limit_shared(max_requests, window_secs,
  key_source = "ip")`: shared fixed-window limiter backed by `vein.RateLimitBackend`. Share a
  handle with `RateLimitBackend.share` across engines in one process, or synchronize counters
  across processes with `RateLimitBackend.snapshot()` / `RateLimitBackend.merge(json)` from a
  background task. If no backend is attached the limiter fails open. Snapshot merging is
  best-effort; strict global limits need one writer or frequent sync, or an explicit
  `vein.RateLimitStore` implementation with atomic `check_and_increment` plus
  `vein.rate_limit_store_check(..., RateLimitStorePolicy { on_error, timeout_ms,
  max_retry_after_ms })` for fail-open/fail-closed handling. `RateLimitBackend` implements the
  same store contract for shared in-process handles.
- `e.version_headers()`, `e.require_api_version([...])`, `e.group_versioned(...)` and
  `e.route_deprecated(...)`: API version/deprecation headers and request-version validation; see
  [Serving](serving.md#api-versioning-and-contract-checks).
- `e.allowed_hosts(["example.com", "*.example.org"])`: rejects requests whose `Host` header does
  not match an exact host, `*.suffix` wildcard or `"*"` with `421` `{"error":"untrusted host"}`
  (port ignored, patterns ASCII-lowercased). Helpers: `vein.host_without_port`,
  `vein.host_matches_patterns`.
- `e.maintenance(retry_after_secs)` / `e.maintenance_with(retry_after_secs, message)`: answers
  every request in scope with `503`, `Retry-After: <secs>` and
  `{"error":"service unavailable"}` (or the custom message) without running handlers.
- `e.structured_logger_with(vein.AccessLogConfig { sample_every: 1, redact_user: false,
  redact_client_ip: false, redact_user_agent: false, redact_path: false,
  redact_request_id: false })`: structured logger options; `sample_every: 0` disables logging,
  values above 1 log every Nth request using a monotonic request counter, and redaction replaces
  the selected fields (`user`, `client_ip`, `user_agent`, `path`, `request_id`) with
  `[redacted]`. `vein.access_log_record_with(c, elapsed_ns, config)` builds a record with
  explicit options.
- `e.body_limit(bytes)`: per-route/per-group request body limit. Requests whose
  `Content-Length` or buffered body exceeds `bytes` get `413` `{"error":"request body too large"}`
  without running the handler. The server-level `Engine.set_max_body` limit still applies first.
- `e.timeout_ms(ms)`: cooperative request timeout: if the handler chain runs longer than `ms`,
  the buffered response is replaced with `504` `{"error":"request timeout"}`. The request path
  invokes handlers synchronously on the `pkg/http` reactor thread (Blood threads or structured
  tasks in `main` are separate) and cannot be preempted mid-run, so a slow handler finishes and
  its result is discarded. The budget is stored under `timeout_ms`; handlers can check
  `c.timeout_remaining_ms()`.
- `e.rate_limit(requests_per_second, burst)` / `e.rate_limit_global(...)`: token-bucket rate
  limiting backed by `pkg/ratelimit`, keyed by `c.real_client_ip()` (or one global bucket).
  Rejected requests get `429`, `Retry-After`, and `{"error":"rate limit exceeded"}`. Limiter state
  lives in the engine's shared telemetry table and is capped at 4096 buckets (the oldest bucket
  is evicted when full).
  When no trusted proxy is configured `c.real_client_ip()` returns `""`, so forwarding headers
  cannot be rotated to open fresh buckets; all such requests share the limiter's `"unknown"`
  bucket. Configure `set_trusted_proxies` when (and only when) the server sits behind proxies that
  overwrite/append `X-Forwarded-For` and cannot be reached directly by clients.
- `e.basic_accounts([BasicAccount { user, password }, ...])`: HTTP Basic auth that accepts any
  configured account; sets `"user"` and `"auth_method": "basic"`. `e.basic_auth(user, password)`
  still guards a single account.
- `e.api_keys([...])` / `e.api_keys_header(header_name, [...])`: API-key auth (`X-API-Key` by
  default), constant-time key comparison; failures answer `401` `{"error":"unauthorized"}`.
  Accepted requests get `"api_key"` and `"auth_method": "api_key"`.
- `e.jwt_hs256(secret, issuer, audience)` / `e.jwt_auth(JwtAuthConfig { ... })`: JWT Bearer auth
  backed by `pkg/jwt` (HMAC `HS256`/`HS384`/`HS512` or `EdDSA` with a Base64 Ed25519 public key).
  Verifies signature, algorithm allowlist, `exp`, optional `iss`/`aud`/`typ`, and leeway; sets
  `"user"` (the `sub`), `"jwt.sub"`, `"jwt.iss"`, `"jwt.aud"`, `"jwt.jti"`, and
  `"auth_method": "bearer"`. Failures answer `401` with a `WWW-Authenticate: Bearer ...` challenge.
  A configured `audience` requires the token's `aud` claim to contain it; when `audience` is
  empty, any (or absent) `aud` claim is accepted.
  JWT verification uses the wall-clock time sampled when the request started (`c.now_unix()`).
  Verified claims are memoized per engine in a bounded cache keyed by token and namespaced by the
  verifying config (secret, algorithm, issuer, audience, leeway, typ), so repeated requests skip
  signature/JSON verification while `exp + leeway` is still checked on every request. Because
  stored `fn(mut Context)` handlers cannot carry `needs`, the middleware runs JWT verification
  with the pure-Blood `crypto.Unaudited` layer internally; provide a `crypto.Crypto` layer in
  `main` for application code that signs or verifies JWTs directly (`crypto.awslc.Live` with
  `crypto.awslc.Sys` is the native AWS-LC option in Blood 0.0.30).
- `e.csrf()` / `e.csrf_with(CsrfConfig { ... })`: double-submit-cookie CSRF protection. Safe
  methods (`GET`/`HEAD`/`OPTIONS`/`TRACE`) ensure a token cookie (readable by JavaScript,
  `SameSite=Lax`) and expose it through `c.csrf_token()`. Unsafe methods must echo the cookie in
  the configured header (`X-CSRF-Token` by default) or form field (`_csrf`); otherwise they get
  `403` `{"error":"invalid csrf token"}`. New tokens mix `Context.random_bytes`, the request
  clock, a store counter and the optional `secret`; call `Engine.seed_entropy` in `main` so the
  generator is CSPRNG-backed.
- `e.set_trusted_proxies("127.0.0.1,10.0.0.0/8")` - configures trusted proxy IPs/CIDRs (IPv4 and
  IPv6, or `"*"`). `c.real_client_ip()` walks `X-Forwarded-For` right to left and returns the first
  address that is not a trusted proxy, so client-spoofed leftmost entries are ignored (falling
  back to `X-Real-IP` when `X-Forwarded-For` is absent). **Without trusted proxies
  `c.real_client_ip()` returns `""`** and ignores forwarding headers completely, because they are
  client-controlled. `c.client_ip()` still returns the leftmost `X-Forwarded-For` entry (or
  `X-Real-IP`) for display/legacy use; do not key security decisions on it when directly
  exposed. (`pkg/http`'s buffered request has no peer address, so resolution is header-derived:
  configure trusted proxies only when the service sits behind them and is not directly
  reachable.)
- `e.structured_logger()`: JSON access log through `c.log`: one `AccessLogRecord` per request
  (`ts_unix_ms`, `method`, `path`, `route`, `status`, `duration_us`, `duration_ms`, `client_ip`,
  `request_id`, `user`, `user_agent`, `bytes`). `vein.access_log_record(c, elapsed_ns)` builds the
  record for custom sinks.
- `e.metrics("/metrics")`: Prometheus metrics via `pkg/metrics`: instrumented routes (registered
  after `e.metrics`) record `http_requests_total{method,route,status}` and
  `http_request_duration_seconds{method,route}`; `GET /metrics` serves Prometheus text exposition
  (`text/plain; version=0.0.4; charset=utf-8`). `e.metrics_middleware()` adds instrumentation
  without the scrape route; `e.metrics_text()` and `c.metrics_scrape()` expose the text directly.
- `e.tracing("service-name")`: OpenTelemetry server spans via `pkg/otel`: extracts W3C
  `traceparent`/`tracestate`, starts a `.Server` span `"METHOD route"` with HTTP attributes, sets
  `.Error` on `5xx` (else `.Ok`), writes the finished span's `traceparent` (and `tracestate`) to
  the response, and buffers spans in an in-memory `otel.BatchProcessor`. Handlers can read
  `c.traceparent()`, `c.tracestate()`, `c.trace_context()`, `c.trace_headers()` and
  `c.inject_trace_context(headers)`, or create child spans with `c.trace_start_child(...)` /
  `c.trace_finish_child(...)`. `Engine.take_spans` / `Context.take_spans` drain spans,
  `Engine.span_batch_stats()` reports batching counters, and
  `Engine.flush_otlp(mut exporter)` exports buffered spans via `otel.http.Exporter` (returns
  the batch stats or `vein.OtlpError`; failed batches are counted as dropped/export errors after
  the exporter's own retries, matching `otel.http.Exporter`).
- `e.cors_with(CorsConfig { ... })`: full CORS policy: `allow_origins`, `allow_methods`
  (default `GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS`, or `["*"]`), `allow_headers` (default
  echoes `Access-Control-Request-Headers`, fallback `Content-Type, Authorization`; `["*"]` echoes),
  `expose_headers`, `allow_credentials` (do not combine `allow_origins: ["*"]` with
  `allow_credentials: true` unless every origin is trusted, because wildcard origins are reflected as the request `Origin`
  when credentials are enabled), and `max_age_secs` (`0` omits `Access-Control-Max-Age`). Disallowed
  preflight methods answer `204` without CORS headers. `e.cors(origins)` remains the shorthand with
  default methods/headers.
- **Recovery has no counterpart.** Blood runtime traps (bounds, overflow, ...) are not
  recoverable and exit the process; handlers have no `fails` clause, so vein avoids trapping on
  request data and answers `4xx` responses instead (`bind_json`, `param`, ...).

Writing your own middleware is just a function `fn(mut c: vein.Context)` passed to `e.use(...)`,
`g.use(...)`, or `e.handle(method, path, [mw, ..., handler])`.
