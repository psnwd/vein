# Examples and benchmarks

## Examples

- `examples/hello/main.blood` - `/ping` (JSON) and `/hello/:name` (text) with a custom 404 handler;
  served with `vein.run_on_signals` so Ctrl-C drains cleanly.
- `examples/todo/main.blood` - JSON REST CRUD over the shared store: list, create, read, update,
  delete, with validation and the logger middleware.
- `examples/notes_api/main.blood` - **reference production-shaped API**: typed extractors
  (`BearerToken`, `Query`, `Uri`, `Validated<NewNote>`/`Validated<UpdateNote>`), typed rejections,
  404 catcher, startup lifecycle hook + typed engine state, auth middleware, pagination/tag
  filtering, JSON/text negotiation, and the full middleware stack (request id, structured log,
  secure headers, CORS, gzip, body limit, rate limit, Prometheus metrics, tracing). See
  `examples/README.md` for curl walkthroughs and `examples/notes_api/tests.blood`.
- `examples/templates/main.blood` - server-rendered HTML with a layout, partial, loop/conditional,
  escaped vs raw values, and a static CSS asset through `e.static_dir`.
- `examples/stream/main.blood` - `run_exchange_on_signals_with` server with an SSE room
  (`/events/:room`, one `tick` event per second from the tick hook), an echo WebSocket
  (`/ws/:room`), a chunked `/stream` response, and `/shutdown` for a graceful stop (WebSocket
  sessions receive `1001 going away`).
- `examples/auth/main.blood` - Basic-auth group (`/admin/stats`), Bearer-token middleware (`/me`),
  API-key middleware (`/secret`), and `POST /login` issuing `token-<user>`.
- `examples/uploads/main.blood` - `POST /files` multipart upload saved with `c.save_uploaded_file`,
  a store-backed listing, and inline/attachment downloads through `c.file` /
  `c.file_attachment` (`?download=1`).
- `examples/sessions/main.blood` - cookie sessions over the shared store: `POST /login` sets an
  HttpOnly `sid` cookie, `require_session` guards the `/account` group, `POST /account/logout`
  revokes the session and expires the cookie.
- `examples/tls/main.blood` - HTTPS via `pkg/http`'s `BoundServer.run_tls` + `pkg/tls` (TLS 1.3
  only; pre-alpha and unaudited). Loads `TLS_CERT` / `TLS_KEY` PEM files (see the file header
  for the `openssl` commands), serves `VeinExchange` with `run_tls_on_signals`; buffered replies
  and chunked streams work, WebSocket upgrades are not supported on this path (`501`).

Every example folder with behavior beyond the obvious has in-memory tests (`hello/`, `todo/`,
`notes_api/`, `templates/`, `stream/`, `auth/`, `uploads/`, `sessions/` each ship `tests.blood`).

```sh
blood test                      # whole workspace (vein + vein.examples)
blood check && blood lint
blood bench                     # micro-benchmarks in bench/benchmarks.blood
blood build vein.examples.todo.main -o todo.exe
PORT=:8080 ./todo.exe
blood build vein.examples.stream.main -o stream.exe
PORT=:8080 ./stream.exe         # curl -N http://localhost:8080/events/demo
```

## Benchmarks

`bench/benchmarks.blood` holds `blood bench` micro-benchmarks for vein's pure hot paths. `blood
bench` functions cannot declare `needs`, so the layer-based request path (`VeinApp` /
`VeinExchange` + `http.call_req`) is not benchmarked; instead the suite covers the work handlers
and setup do around routing:

| Benchmark | What it measures |
|---|---|
| `bench_route_register` | building an engine and registering 100 routes |
| `bench_group_register` | building an engine with 10 groups of 4 routes |
| `bench_route_list` | `Engine.route_list()` over 100 routes |
| `bench_pattern_to_router` | translating `:param` / `*wildcard` patterns to router form |
| `bench_pattern_join` | joining a group prefix and route path |
| `bench_clean_path` | collapsing `//`, `.` and `..` segments |
| `bench_decode_segment` | percent-decoding a path segment |
| `bench_method_lookup` | `method_from_name("GET")` |
| `bench_json_encode` / `bench_json_decode` | `std.json` encode / decode of a small struct |
| `bench_context_handler` | building a `Context` and running one `c.json` handler |
| `bench_context_middleware` | a `Context` through three middleware around a handler |
| `bench_context_param_query` | `Context` with a `:id` route param and query lookups |

```sh
blood bench                     # run every bench_* function
blood bench -k context          # filter by name
blood bench --save base         # save a baseline, then:
blood bench --compare base      # fails (exit 2) when instructions/allocations/copies rise
```

Sample run on Windows x86-64 (`blood bench`, `-O3`, median ns/iter): `bench_context_handler`
~170 ns, `bench_context_middleware` ~285 ns, `bench_context_param_query` ~172 ns,
`bench_json_encode` ~15 ns, `bench_json_decode` ~23 ns, `bench_pattern_to_router` ~163 ns,
`bench_clean_path` ~164 ns, `bench_method_lookup` ~11 ns, `bench_route_register` ~46 us,
`bench_group_register` ~18 us, `bench_route_list` ~2.2 us. Numbers depend on the machine;
compare runs on the same host with `--save`/`--compare`.
