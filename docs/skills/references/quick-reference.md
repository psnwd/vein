# Vein quick reference

This is a compact list of the public API surface. For explanations and examples, open the guide
named in each section.

## Routing

- Methods: `get`, `post`, `put`, `patch`, `delete`, `options`, `head`, `trace`, `connect`, `any`,
  `handle(method, path, [handlers])`.
- Patterns: `:name` segment, `*name` wildcard, typed/regex constraints `:id<u64>`,
  `:slug<re:[a-z0-9-]+>`.
- Groups: `e.group("/api") { mut g => ... }` snapshots middleware and config for its routes.
- Hosts: `e.host("api.example.com") { mut g => ... }` scopes routes and middleware to a host pattern (exact or `*.example.com`).
- Named routes: `e.route_named(method, name, path, h)` or the helpers `get_named`, `post_named`,
  `put_named`, `patch_named`, `delete_named`, `head_named`, `options_named`, `any_named`.
  Build URLs with `e.url("user", [("id", "7")])` or `e.url_with(...)`; check them with
  `e.validate_named_routes()`.
- Mounting: `e.mount("/prefix", move sub_engine)`.
- Metadata: `e.describe_route(...)`, `e.route_info(name)`, `e.route_list()`.
- Redirects: `set_redirect_trailing_slash(true)`, `set_redirect_fixed_path(true)`.
- Static files: `e.static_dir("/assets", "public")`, `e.static_file("/favicon.ico", "favicon.ico")`,
  `e.static_dir_with(prefix, dir, vein.StaticOptions { directory_listing, listing_sort,
  listing_include_hidden, listing_filter, spa_fallback, not_found, precompressed,
  dynamic_compression, compression_level, compression_min_size, index, cache_control,
  cache_policy_preset, symlinks, dotfiles, redirect_trailing_slash, max_buffered_bytes, nosniff,
  sniff_content_type })`; `vein.static_cache_header(options)` returns the effective
  `Cache-Control` value. `dotfiles` defaults to `.Forbid` (`.WellKnown` allows a leading
  `/.well-known`, `.Allow` allows all dotfiles).
- Automatic `OPTIONS`: `e.auto_options()` / `e.set_auto_options(on)`, `e.auto_options_enabled()`.

## Context

Request: `method_name`, `full_path`, `route_pattern`, `param`, `param_opt`, `query`, `query_or`,
`query_array`, `has_query`, `header`, `get_header`, `content_type`, `client_ip`,
`real_client_ip`, `raw_data`, `body_str`, `cookie`, `post_form`, `post_form_or`,
`post_form_array`, `accepts`, `negotiate`, `content_type_is`, `timeout_remaining_ms`.

Response: `status`, `header_set`, `header_add`, `json`, `json_ok`, `json_pretty`, `json_ascii`,
`json_secure`, `jsonp`, `json_text`, `string`, `html`, `data`, `redirect`, `file`,
`file_attachment`, `stream_begin`, `stream_write`, `stream_write_bytes`, `stream_from`,
`sse_topic`, `sse_heartbeat`, `sse_queue_limit`, `no_content`, `set_cookie`, `set_cookie_secure`,
`set_cookie_with`, `delete_cookie`, `set_cookie_signed`, `set_cookie_private`,
`set_cookie_signed_ring`, `set_cookie_private_ring`, `render_html`, `render_template`,
`set_etag`, `send_not_modified`, `cache_control`, `set_last_modified`,
`set_last_modified_ns`, `enforce_if_match`, `csp_nonce`, `csp_nonce_attr`,
`accepts_language`, `negotiate_language`, `accepts_charset`, `negotiate_charset`,
`xml_value`, `yaml_value`, `toml`, `csv`, `msgpack`,
`protobuf`, `bson`, `ndjson`.

Flow: `next`, `abort`, `is_aborted`, `abort_with_status`, `abort_with_json`,
`abort_with_error`, `reject`, `catcher_status`, `catcher_ran`, `catcher_json`,
`request_body_view`, `replace_body`, `has_replaced_body`, `take_flash`, `has_flash`, `flash`,
`flash_redirect`.

State: `set`, `get`, `must_get`, `set_u64`, `get_u64`, `config`, `config_u64`, `config_i64`,
`config_f64`, `config_bool`, `store_set`, `store_get`,
`store_get_or`, `store_update`, `store_incr_u64`, `store_push_u64`, `store_delete`, `store_has`,
`store_keys`, `store_count`, `store_clear_prefix`, `store_clear_all`, `set_extension`,
`extension`, `has_extension`, `remove_extension`,
`managed`, `set_managed`.

Runtime bridges: `enqueue_job`, `job_count`, `publish_event`, `published_event_count`,
`take_published_events`, `ws_broadcast`, `random_bytes`, `random_hex`, `random_u64`,
`now_unix`, `now_unix_ms`, `now_unix_ns`, `metrics_observe`, `metrics_scrape`, `trace_start`,
`trace_finish`, `take_spans`, `idempotency_key`, `idempotency_claim`, `idempotency_release`,
`idempotency_save`, `idempotency_replay` (compatibility only; not safe for concurrent duplicates).

## Binding

Content-type dispatch for `T: std.Json + http.Query`: `c.bind<T>()`, `c.should_bind<T>()`.

Per format (each has a `should_bind_*` twin that returns `None` instead of aborting):

- `bind_json<T>`, `bind_query<Q>`, `bind_form<Q>`, `bind_multipart<Q>`, `bind_uri<Q>`,
  `bind_header<Q>`, `bind_xml<T>`, `bind_yaml<T>`, `bind_toml<T>`, `bind_msgpack<T>`,
  `bind_bson<T>`.
- `bind_plain()` returns `Option<str>`.
- `bind_ndjson<T>()` / `should_bind_ndjson<T>()` decode one JSON value per line;
  `c.ndjson(code, items)` renders NDJSON; `vein.ndjson_line(value)` encodes one line.
- `bind_protobuf()` returns `Option<ProtoMessage>` with `field_count`, `fields`,
  `field_numbers`, `first`, `all`, `has`, `varint`, `varints`, `fixed32`, `fixed64`, `bytes`,
  `bytes_all`, `string`, `strings`, `packed_varints`, `to_json_text`.
- Rich mapping: `bind_form_mapped<F>`, `bind_form_mapped_validated<F>`,
  `bind_multipart_mapped<F>`, `bind_query_mapped<F>`, `bind_uri_mapped<F>`,
  `bind_header_mapped<F>` for `@derive(vein.Form)` structs.
- Validation: `c.validate(value) -> bool`, `c.bind_validated<T>() -> Option<T>`, `value.validate()`
  returns `Vec<FieldError>` (`field`, `message`, plus optional `code`, `expected`, `rule` emitted
  when the struct uses `@vein.Validate(detailed)`). Localized messages:
  `vein.ValidationMessages.locale("en" | "fr" | "es" | "de")`, `messages.set(code, text)`,
  `c.validate_with_messages(value, messages)`, `c.bind_validated_with_messages<T>(messages)`,
  `c.bind_form_mapped_validated_with_messages<F>(messages)`. JSON Schema:
  `json_schema_of<T>()`, `Validate.json_schema()`. Format helpers: `is_valid_email`,
  `is_valid_uuid`, `is_valid_uuid_version`, `is_valid_guid`, `is_valid_hostname`,
  `is_valid_http_url`, `is_valid_ipv4`, `is_valid_ipv6`, `is_valid_ip`, `is_valid_cidrv4`,
  `is_valid_cidrv6`, `is_valid_cidr`, `is_valid_mac`, `is_valid_mac_with`, `is_valid_base64`,
  `is_valid_base64url`, `is_valid_hex`, `is_valid_e164`, `is_valid_iso_date`, `is_valid_iso_time`,
  `is_valid_iso_time_precision`, `is_valid_iso_datetime`, `is_valid_iso_datetime_opts`,
  `is_valid_credit_card`, `is_valid_iban`, `is_valid_jwt`, `is_valid_hash`, `is_valid_emoji`,
  `is_valid_nanoid`, `is_valid_cuid`, `is_valid_cuid2`, `is_valid_ulid`, `is_valid_xid`,
  `is_valid_ksuid`, `is_valid_iso_duration`, `is_valid_currency_code`, `is_uppercase_text`,
  `is_lowercase_text`.

Derives:

- `@derive(std.Json)` for JSON bodies.
- `@derive(http.Query)` with `@http.Query(name: "...", last_wins)` on fields.
- `@derive(vein.Form)` with `@vein.Form(name: "...", nested, flat, skip)` on fields. Scalars
  use `vein.FormValue`. Built-ins: `str`, `bool`, integers, `f32`/`f64`, `std.time.Duration`
  (`1h30m`), `std.time.Timestamp` (RFC 3339), `std.time.Date` (`YYYY-MM-DD`). Files use
  `vein.FormPart`. Struct header `@vein.Form(rename_all: "...", strict)` renames fields
  (`camelCase`, `snake_case`, `kebab-case`, `PascalCase`) and rejects unknown keys; field
  `collection_format` (`multi`, `csv`, `ssv`/`space`, `tsv`, `psv`/`pipe`) splits repeated
  `Vec<T>` values; `trim`, `lowercase`, `uppercase` transform text before parsing.
  `F.form_keys()` lists accepted keys. `std.Json(rename_all: ..., deny_unknown_fields: true)`
  is supported on JSON struct headers.
- `@derive(vein.Validate)` with `@vein.Validate(required, min, max, min_len, max_len, length,
  oneof, email, url, http_url, regex, prefix, suffix, contains, uuid, uuid_version, guid,
  hostname, ipv4, ipv6, ip, cidrv4, cidrv6, cidr, mac, mac_delimiter, base64, base64url, hex,
  e164, iso_date, iso_time, iso_datetime, iso_precision, iso_datetime_local, credit_card, iban,
  jwt, hash, emoji, nanoid, cuid, cuid2, ulid, xid, ksuid, iso_duration, currency_code,
  uppercase, lowercase, multiple_of,
  min_f, max_f, multiple_of_f, positive, nonnegative, negative, nonpositive, unique, eq_field,
  ne_field, nested, custom, message)` on fields; the struct header `@vein.Validate(detailed)`
  adds `code`, `expected` and `rule` to serialized `FieldError` values. Traits: `FieldCheck`,
  `FieldText`, `FieldNumber`, `FieldFloatRule`, `FieldUnique`, `FieldRule`.

## Extractors

Traits: `vein.FromRequestParts` (non-body guards), `vein.FromRequest` (body-consuming guards).
Built-ins: `Json<T>`, `JsonLines<T>`, `Query<T>`, `FormBody<T>`, `Uri<T>`, `Headers<T>`,
`MappedForm<F>`, `Validated<T>`, `ValidatedForm<F>`, `BearerToken`, `BasicCredentials`,
`HostHeader`, `AcceptHeader`, `ContentTypeHeader`. Use `c.extract<E>()` / `c.extract_body<E>()`
or the `try_` variants (type arguments attach directly, no `::`). Negotiation:
`c.accepts`, `c.negotiate`, `negotiate_media`, `c.accepts_language`, `c.negotiate_language`,
`negotiate_language`, `c.accepts_charset`, `c.negotiate_charset`, `negotiate_charset`.
Composition: `Option<E>`, `vein.Either<A, B>` (`.Left`/`.Right`), tuples `(A, B)` and
`(A, B, C)`, `vein.WithRejection<E, M>` with `vein.RejectionMap`.
Metadata guards: `MatchedPath`, `OriginalUri`, `RawQuery`, `RawForm`, `NestedPath`.
Cookies: `CookieJar` (`get`, `has`, `names`, `add`, `remove`, `commit`), `c.commit_cookies(jar)`.
Rejections: `c.reject(vein.Rejection.bad_request("..."))` and friends; statuses 400, 401, 403,
404, 413, 415, 422, 500.

## Middleware

`logger`, `logger_with` (`LoggerConfig`: `colors` = `std.sys.ColorMode`, `skip_query`,
`skip_paths`, `show_client_ip`, `show_request_id`, `show_route`), `format_cli_log(CliLogEntry,
config, terminal)`, `log_timestamp_utc(ns)`, `structured_logger`, `structured_logger_with`
(`AccessLogConfig` sampling and `redact_user` / `redact_client_ip` / `redact_user_agent` /
`redact_path` / `redact_request_id`),
`basic_auth`, `basic_accounts`, `api_keys`, `api_keys_header`, `jwt_hs256`, `jwt_auth`, `cors`,
`cors_with`, `gzip`, `gzip_with`, `compress`, `compress_with` (brotli/zstd/gzip/deflate), `request_decompression`,
`request_decompression_with`, `body_limit`, `timeout_ms`, `rate_limit`, `rate_limit_global`,
`rate_limit_with`, `rate_limit_fixed`, `rate_limit_sliding` (`ip`, `global`, `api_key`, `user`,
`session`, `route`, `header:<Name>`), `csrf`, `csrf_with`, `set_trusted_proxies`, `request_id`,
`secure_headers`, `secure_headers_with` (`SecurityPolicy`; CSP `{nonce}`), `allowed_hosts`,
`maintenance`, `maintenance_with`, `etag`, `etag_with`, `last_modified`, `cache_control`,
`cache_policy` (`CachePolicy`), `response_cache` (bounded at
`vein.RESPONSE_CACHE_MAX_ENTRIES`; Cookie, Authorization and `vein.CACHE_BYPASS_KEY` requests
bypass, including `api_keys`), `flash`, `metrics`, `tracing`. A custom
middleware is `fn(mut c: vein.Context)` that calls `c.next()`. `vein.chosen_encoding(accept)`,
`vein.encoding_quality(accept, coding)`, `vein.cache_control_header(policy)`,
`vein.parse_http_date_ns(text)`, `vein.host_without_port(host)` and
`vein.host_matches_patterns(host, patterns)` are public helpers.

## Cookies, sessions, state

Cookie attributes live in `vein.Cookie` / `Context.set_cookie_with`. Signed cookies use
`set_cookie_signed` / `cookie_signed`; private (encrypted) cookies use `set_cookie_private` /
`cookie_private`; key rotation uses the `_ring` variants. Sessions: `e.sessions(...)`,
`c.session_get`, `c.session_set`, `c.session_remove`, `c.session_clear`, `c.session_regenerate`,
`c.session_destroy`, `c.session_active`, `c.session_is_new`. Session ids use
`Context.random_bytes` + the cookie secret (call `e.seed_entropy()` in `main`); `session_destroy()`
followed by `session_set()` starts a fresh id/record; the table is capped at
`vein.SESS_MAX_RECORDS` (4096). Flash messages: `e.flash()`,
`c.flash`, `c.flash_redirect`, `c.take_flash`, `c.has_flash`, `vein.FlashMessage`.
Uploads: `c.save_temp_upload(file, dir)` returns `vein.TempFile { path, filename, size }` and
deletes it after the response; `c.keep_temp_file(path)` keeps it. `UploadConfig` also has
`allowed_types`, `allowed_extensions` and `max_total_bytes` (mismatch answers 415).

Engine state: `e.manage(key, value)`, `e.managed(key)`, `e.set_store_file(path)`,
`e.set_store_autosave(on)`, `e.store_snapshot_json()`, `e.store_restore_json(text)`,
`e.store_keys()`, `e.store_clear()`.

Jobs and cron: `e.job_queue()` returns a `JobQueue`; `c.enqueue_job(...)`; `e.cron(expr, h)` and
`e.cron_job(...)` register cron tasks, driven by `e.cron_tick(...)` in a tick hook or task.

## Lifecycle, catchers and config

- `e.catcher(status, h)` registers a catcher for one 4xx/5xx status; `e.catcher_default(h)`
  covers the rest. Inside a catcher read `c.catcher_status()` and reply with `c.catcher_json(value)`.
- `e.on_startup(h)`, `e.on_shutdown(h)` where `h: fn(mut vein.Lifecycle)`.
- Named fairings: `vein.Fairing.new(name).with_request(h).with_response(h).with_catcher(h)`,
  `e.attach_fairing(f)`, `e.detach_fairing(name)`, `e.fairing_count()`, `e.fairing_names()`.
- Startup sentinels: `e.sentinel(name, check)` with `fn() -> Option<str>`,
  `e.check_sentinels() -> Option<vein.SentinelFailure>`, `e.sentinel_count()`; `run*` fails with
  `vein.Error.SentinelFailed { name, message }` when a check returns `.Some(msg)`.
- `e.apply_config_options(opts)`, `e.load_config_text(text, format, profile = "")`,
  `e.load_config_toml/json/yaml/xml(text, profile = "")`, `e.load_config_env(text)`,
  `e.load_config_file(path, profile = "")` (needs `std.sys.Fs`; detects `.toml`, `.json`,
  `.yaml`/`.yml`, `.xml`, `.env`/`.env.*`, `.properties`), `e.apply_env_config()` (needs
  `std.sys.Env`), `e.env_var(name)` (needs `std.sys.Env`; process env first, then engine
  config), `vein.parse_env_file(text)` and `vein.load_env_file(path)`
  (`Result<Map<str, str>, str>`). Nested structured `config` maps flatten with dot keys; `.env`
  entries go into engine config and `VEIN_*` keys update server settings. Config keys are read
  with `c.config("key")`, `c.config_u64/i64/f64/bool`, `e.config_u64` and `e.config_bool`.
- `e.seed_entropy()` in `main` (inside `provide { std.sys.Host }`) enables seeded randomness
  helpers in handlers.
- TOML profiles use `[profiles.<name>]`; env variables are `VEIN_MAX_BODY`, `VEIN_MAX_CONNS`,
  `VEIN_DRAIN_MS`, `VEIN_IDLE_MS`, `VEIN_READ_PROGRESS_MS`, `VEIN_WRITE_MS`, `VEIN_LINGER_MS`,
  `VEIN_LINGER_MAX_BYTES`, `VEIN_MAX_REQUESTS`, `VEIN_MAX_CHUNKED_WIRE`, `VEIN_TICK_MS`,
  `VEIN_QUEUE_AT_CAP`, `VEIN_METHOD_NOT_ALLOWED`, `VEIN_WS_MAX_MESSAGE`.

## Serving

App (buffered) server: `run`, `run_with`, `run_on_signals`, `run_on_signals_with`.
Exchange (streaming, SSE, WebSocket) server: the same names with `run_exchange_`.
Exchange worker server: `run_exchange_workers`, `run_exchange_workers_with`,
`run_exchange_workers_on_signals`, `run_exchange_workers_on_signals_with` (needs an application
`http.WorkerHandler` layer and `std.tasks.Tasks`). Worker routes: `get_worker`, `post_worker`,
`put_worker`, `patch_worker`, `delete_worker`, `head_worker`, `any_worker`, `worker_route`,
`*_named` forms, `worker_routes(e)`, `worker_route_id(e, name)`, `set_worker_pool(config)`,
`worker_pool_config()`, `WorkerPoolConfig { workers, max_in_flight, retry_after_secs,
max_response_bytes, max_request_bytes }`. Worker routes dispatch by `meta.route_id`; vein
middleware does not run on workers. Upstream worker limits: generic `fn(mut Context)` handlers
cannot be shared to workers yet (Blood P0), queue wait/saturation metrics are unavailable
(`WorkerPool.in_flight()` is an admitted count, not queue depth), and shutdown cannot interrupt a
blocked worker (timeouts/deadlines are not cancellation); see
`docs/guides/serving.md#worker-execution-limitations` and
[`TODO_LATER.md`](../../../../TODO_LATER.md) at the workspace root.
Transports: `run_tls*`, `run_unix*`, `run_h2`, `run_h2_tls` (plus top-level `vein.` forms).
Exchange, TLS, Unix and HTTP/2 runners need a `tls.Tls` layer (`tls.Unaudited` or `tls.Disabled`);
TLS server arguments are `tls.Server` handles from `tls.Tls.open_server(tls.ServerConfig { ... })`.
The `ws_*` testkit helpers also need `tls.Tls`. In-memory `VeinApp`/`VeinExchange` tests do not.
On Blood 0.0.28 the native cross-platform backends are `tls.awslc.Live` (with `tls.awslc.Sys`)
and `crypto.awslc.Live` (with `crypto.awslc.Sys`).
Multiple listeners: `vein.Engine.share(e)` clones routes/hooks/config and shares store,
shutdown, telemetry and cron state; each linear handle needs its own `run*` call or `close`.
Automatic `OPTIONS`: `e.auto_options()` / `e.set_auto_options(on)`.
OpenAPI / JSON Schema: `e.schema<T>("Name")`, `e.schema_json("Name")`, `e.openapi()`,
`e.openapi_with(title, version)`, `e.route_request_schema(name, schema)`,
`e.route_response_schema(name, schema)`, `e.route_tags(name, tags)`,
`e.route_security(name, schemes)`, `e.route_query_param(name, OpenApiParam)`,
`e.route_header_param(name, OpenApiParam)`, `e.openapi_security(name, OpenApiSecurityScheme)`,
`e.openapi_security_json(name, json)`, `e.openapi_server(url, description = "")`,
`e.openapi_tag(name, description = "")`, `vein.openapi_path(pattern)`,
`vein.json_schema_of<T>()`, `vein.openapi_30_schema(json)` (OpenAPI 3.0 downgrade helper).
Contracts: `e.contract_snapshot()`, `e.check_contract(json)` are directional for request vs
response schemas and understand `$ref`, `oneOf`/`anyOf`/`allOf` and readOnly/writeOnly.
Atomic limiter stores: `vein.RateLimitStore.check_and_increment`, `vein.rate_limit_store_check`,
`vein.RateLimitStorePolicy`, `vein.RateLimitFailurePolicy`; `RateLimitBackend` implements the
store contract and `Engine.rate_limit_shared` uses it.

`ServerConfig`: `max_conns`, `drain_ms`, `tick_ms`, `max_body`, `max_chunked_wire`, `idle_ms`,
`read_progress_ms`, `write_ms`, `linger_ms`, `linger_max_bytes`, `max_requests`,
`queue_at_cap`.

Shutdown: `e.shutdown_handle()`, `Shutdown.request(h)`, `Shutdown.is_requested(h)`,
`Shutdown.share(h)`, `Shutdown.release(move h)`, `e.request_shutdown()`,
`c.request_shutdown()`.

## Templates

- Register: `e.template(name, html)`, `e.template_layout(name, layout)`, `e.load_templates(dir)`,
  `e.load_template_glob(pattern)`, `e.reload_templates()`, `e.enable_template_reload(on)`.
- Render: `c.render_html(code, name, vars)`, `c.render_template(code, name, data)`;
  `TemplateData` / `TemplateValue` for typed data.
- Tags: `{{ key }}`, `{{{ key }}}`, `{{#if}}` / `{{else}}` / `{{/if}}`, `{{#unless}}` /
  `{{/unless}}`, `{{#each}}` / `{{/each}}` (`{{@index}}`, `{{@first}}`, `{{@last}}`, `{{this}}`),
  `{{#with}}` / `{{/with}}`, `{{> partial}}`, `{{! comment }}`,
  `{{#macro name}}...{{/macro}}` and `{{@name key=value ...}}`.
- Filters: `upper`, `lower`, `trim`, `length`, `default:"fallback"`, `join:", "`, `reverse`,
  `date:"%Y-%m-%d"` (default `%Y-%m-%d`, RFC 3339 input formatted in UTC), plus custom
  `e.template_filter("name", fn(str, str) -> str)` functions called as `{{ x | name:"arg" }}`.

## Streaming

- Chunked: `c.stream_begin(code, content_type)`, `c.stream_write(text)`,
  `c.stream_write_bytes(bytes)`, or `c.stream_from(producer)` for lazily produced chunks. A
  route-level producer can also be registered with
  `e.route_stream(method, path, code, content_type, producer)` (or `e.get_stream(...)`).
- SSE: `e.sse(path, h)`, `c.sse_topic("room/x")`, `c.sse_heartbeat(ms)`,
  `c.sse_queue_limit(bytes)`, `vein.publish(topic, event, data)`, `c.publish_event(...)`.
- WebSocket: `e.websocket(path, h)`, `e.websocket_protocol(path, protocol, h)`,
  `e.set_websocket_max_message(bytes)`, `e.set_websocket_allowed_origins([...])` (same-origin
  default; `["*"]` allows any origin). `WsConn`: `kind()`, `text()`, `data()`, `param`,
  `query`, `header`, `key`, `send_text`, `send_binary`, `ping`, `close`, `close_code`,
  `close_reason`, `subscribe`, `broadcast`, `store_get`, `store_set`.
- Proxy: `c.proxy(upstream, ...)`, `c.proxy_with(...)`, `e.set_pipe_config(...)`.

## Testing

In-memory (`provide { Stdio.Null, MemFs(), Clock.Live, vein.VeinApp(move e) }`): `vein.get`,
`vein.post_json`, `vein.request`, `vein.request_json`; `TestResponse`: `status`, `headers`,
`body`, `error`, `text()`, `json<T>()`, `header(name)`, `ok()`, `is(status)`.

Exchange in-memory (`provide { ..., http.SseHub.None, vein.VeinExchange(move e) }`): `vein.xget`,
`vein.xpost_json`, `vein.xrequest`, `vein.xrequest_json`.

Live loopback (needs `std.sys.Host`, `std.tasks.PoolTasks`, and an `http.SseHub` for exchange):
`vein.live_serve`, `vein.live_serve_exchange`, `vein.live_serve_exchange_workers`, `vein.live_serve_h2`, `vein.live_serve_h2_tls`;
`vein.live_get`, `vein.live_post_json`, `vein.live_request`, `vein.live_request_bytes`,
`vein.live_post_bytes`, `vein.live_post_multipart`, `vein.live_multipart_body`, `vein.LiveFile`;
`vein.live_client(srv)` / `LiveClient` (`get`, `post_json`, `request`, `request_bytes`,
`post_multipart`, `cookie`, `set_cookie`, `clear_cookies`, `cookie_count`, `max_redirects`);
SSE `vein.sse_open`, `sse_next`, `sse_close`; WebSocket `vein.ws_dial`, `ws_send_text`,
`ws_send_binary`, `ws_send_ping`, `ws_recv_text`, `ws_recv_binary`, `ws_recv_close`, `ws_close`.
