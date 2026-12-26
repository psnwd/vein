# Getting started

## Project layout

Vein uses the module layout of Gin, Axum, and Rocket adapted to Blood's package model: one
package (`vein`, namespace `vein`) with internal subfolders grouped by concern. Internal
subfolders keep the parent namespace, so public names stay `vein.<name>` and installs do not
change. `examples/` is a separate workspace package (`vein.examples`), the Blood equivalent of
a top-level `examples/` directory.

```text
vein/
├── package.blood                  manifest + batches (batch globs are relative to the repo-root workspace: `vein/core/*.blood`, ...)
├── core/                          request pipeline (Gin root / Axum routing+extract / Rocket route+request+response)
│   ├── engine.blood               Engine: routes, groups, middleware chain, static mounts, 404/405 handlers,
│   │                              trailing-slash / fixed-path redirects, config, shared state store
│   ├── context.blood              Context: request accessors, response helpers, next/abort, keys, state slots,
│   │                              JSON/query/form/uri/header binding, file/file_attachment, streaming, SSE
│   ├── extract.blood              FromRequestParts / FromRequest traits, Json/Query/FormBody/Uri/Headers/
│   │                              MappedForm/Validated extractors, Rejection, Context.extract/extract_body/reject,
│   │                              typed request extensions and Engine.manage/Context.managed state
│   ├── negotiate.blood            Accept negotiation: negotiate_media, Context.accepts/negotiate/content_type_is
│   ├── catcher.blood              Engine.catcher / catcher_default, Context.catcher_status, Context.catcher_json, layer error catchers
│   ├── lifecycle.blood            Engine.on_startup / on_shutdown hooks + Lifecycle state/config handle
│   ├── streaming.blood            Context.stream_from producers, SSE replay log
│   ├── runtime.blood              handler bridges (store persistence/snapshots, random_bytes/hex,
│   ├── cron.blood                 Engine.cron / cron_job, CronTask, CronControl (cron jobs in serving loops)
│   ├──                            ws_broadcast, Engine.job_queue / Context.enqueue_job, Context.publish_event
│   ├── http_extra.blood           ETag / If-None-Match / If-Match / 304, Idempotency-Key replay, Context.json_text
│   ├── session.blood, cookies.blood, telemetry.blood   sessions, cookies, metrics/tracing telemetry
│   └── pattern.blood              Gin-style pattern parsing (:name, *name), group path joining, path cleaning,
│                                  file path splitting
├── middleware/                    built-in middleware (like Gin's auth.go/logger.go and Axum's middleware/)
│   ├── logger.blood               logger (access log via Context.log)
│   ├── structured_logger.blood    Engine.structured_logger, JSON AccessLogRecord access log
│   ├── basic_auth.blood           Engine.basic_auth, require_basic_auth, Base64 helpers
│   ├── auth.blood                 Engine.basic_accounts (multi-account), Engine.api_keys, Engine.jwt_auth/jwt_hs256
│   ├── cors.blood                 Engine.cors, Engine.cors_with (CorsConfig), cors_guard
│   ├── compress.blood             Engine.gzip, Engine.gzip_with, gzip_guard
│   ├── rate_limit.blood           Engine.rate_limit, Engine.rate_limit_global (pkg/ratelimit)
│   ├── limits.blood               Engine.body_limit, Engine.timeout_ms
│   ├── csrf.blood                 Engine.csrf, Engine.csrf_with (double-submit cookie)
│   ├── real_ip.blood              Engine.set_trusted_proxies, Context.real_client_ip
│   ├── observability.blood        Engine.metrics (pkg/metrics), Engine.tracing (pkg/otel)
│   ├── request_id.blood           Engine.request_id, request_id_guard
│   └── secure_headers.blood       Engine.secure_headers, secure_headers_guard
├── binding/                       request binding (like gin/binding)
│   ├── binding.blood              content-type dispatch (bind / should_bind) + XML / YAML / multipart struct binding
│   ├── multipart.blood            FormPart, multipart/form-data parsing, form_file/form_files/multipart_value, save_uploaded_file
│   ├── plain.blood, toml.blood, msgpack.blood, protobuf.blood, bson.blood
│   │                              text/plain, TOML, MessagePack, protobuf wire, BSON binding (+ BSON renderer)
│   ├── form_mapping.blood         @derive(vein.Form): rich form/query/multipart/uri/header mapping, files, nested structs
│   └── validate.blood             @derive(vein.Validate): required/min/max/min_len/max_len + Context.validate/bind_validated
├── render/                        response rendering (like gin/render)
│   └── render.blood               json_ascii, json_secure, jsonp, xml, yaml, Engine.template + render_html,
│                                  html_escape
├── server/                        serving layers + test clients (like axum serve / Rocket server)
│   ├── app.blood                  VeinApp (http.App layer), Engine.run, vein.Error, request/request_json/get/post_json
│   ├── exchange.blood             VeinExchange (http.Exchange layer: SSE, chunked streams, WebSocket upgrades),
│   │                              Engine.run_exchange*, vein.publish, xrequest/xrequest_json/xget/xpost_json
│   ├── config.blood               ServerConfig (conn limits, timeouts, tick/drain), Shutdown handles, serve options,
│   │                              ConfigOptions + Engine.load_config_toml / load_config_file (TOML + profiles)
│   ├── transport.blood            Engine.run_tls*, Engine.run_unix*, Engine.run_h2 (h2c HTTP/2) + helpers
│   └── testkit.blood              live test helpers: live_serve/live_serve_exchange/live_serve_h2, live_* HTTP, sse_*, ws_* clients
├── websocket/                     WebSocket support (like axum extract/ws)
│   ├── conn.blood                 WsConn/WsEvent handler API, handshake head, RFC 6455 frame codec, blocking loop
│   └── driver.blood               non-blocking driver used by serve_exchange_poll (one poller, concurrent sessions)
├── tests/                         in-memory tests + live loopback server tests (with examples/todo/tests.blood)
│   ├── engine_tests.blood         text/JSON responses, params/query/wildcards, 404/405, JSON binding, status/headers
│   ├── middleware_tests.blood     middleware order, abort, groups, auth, cookies, forms, redirects, config, logger
│   ├── extra_tests.blood          query/form binding, json_pretty, static files, redirects, CORS, request IDs, secure headers
│   ├── more_tests.blood           multipart uploads, file responses, URI/header binding, fixed-path redirects, renderers, templates
│   ├── state_tests.blood          shared store, keys, binding variants, errors, method coverage, engine close
│   ├── exchange_tests.blood       buffered replies, chunked streams, SSE publish/subscribe, WebSocket handshake
│   ├── websocket_live_tests.blood loopback TCP WebSocket sessions (blocking loop + non-blocking driver)
│   ├── server_tests.blood         ServerConfig, Shutdown handles, tick hooks, live graceful-drain loops
│   ├── live_testkit_tests.blood   live helpers over an ephemeral-port server (HTTP, SSE, WebSocket)
│   ├── extract_catchers_tests.blood  extractors/rejections, catchers, lifecycle hooks, typed state, TOML config
│   ├── production_fixes_tests.blood  store persistence, handler randomness, SSE/WS publishing, jobs, ETag/idempotency
│   ├── parity_tests.blood         Accept negotiation, signed-cookie key ring, env config overlay, named-route check
│   └── transport_tests.blood      h2c GET/POST/concurrent connections, TLS ALPN h2, run_h2 address errors
├── bench/                         blood bench micro-benchmarks (bench/benchmarks.blood)
├── examples/                      runnable programs as nested package vein.examples (one folder each)
│   ├── README.md                  learning path + curl walkthroughs (see notes_api/)
│   ├── hello/main.blood, tests.blood
│   ├── todo/main.blood, tests.blood
│   ├── notes_api/main.blood, tests.blood
│   ├── templates/main.blood, tests.blood, public/style.css
│   ├── stream/main.blood, tests.blood
│   ├── auth/main.blood, tests.blood
│   ├── uploads/main.blood, tests.blood
│   ├── sessions/main.blood, tests.blood
│   ├── tls/main.blood
│   └── package.blood
└── README.md
```

## Using vein in a project

`vein/` is a Blood package in a workspace rooted at the repository root: the root
`workspace.blood` lists `members: ["vein", "vein/examples", ".tests_apps/taskapi",
".tests_apps/cms"]`, holds the shared grants table, and `package.lock` lives beside it.
Vein's package manifest declares its own `deps` (`http`, `tls`, `jwt`, `ratelimit`, `metrics`,
`otel`, `regex`, `toml`, `msgpack`).

Blood requires a path dependency to be a workspace member at the common ancestor of both
packages, so another project in this repo is a workspace member too (see `.tests_apps/taskapi`
and `.tests_apps/cms`). Its manifest lists `vein` by name plus the direct dependencies it names
types from (`http`, `tls`, `otel`, ...), and the root workspace grants `http`'s transitive
dependencies:

```blood
// <repo>/workspace.blood
Workspace {
    members: ["vein", "vein/examples", ".tests_apps/taskapi", ".tests_apps/cms"]
    grants: [
        Grant { via: ["http", "schedule"], caps: [.Clock] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
    ]
}

// <repo>/.tests_apps/taskapi/package.blood
Package {
    name: "taskapi"
    deps: [
        Dep { name: "vein", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "tls", source: .Blood, caps: [.Fs] }
        Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "jwt", source: .Blood }
    ]
}
```

Apps only need `http` themselves if they want to name its types directly; everything below is
reachable through `vein.*`. Production-shaped test apps and the findings they surfaced live in
`.tests_apps/` (see `.tests_apps/README.md` and `.tests_apps/FINDINGS.md`).
