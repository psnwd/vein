# Differences from Gin

| Gin | Vein |
|---|---|
| `gin.Default()` / `gin.New()` | `vein.default()` / `vein.new()` |
| `e.GET("/users/:id", h)` | `e.get("/users/:id", h)` (lowercase, Blood style) |
| `e.Group("/api")` returning `*RouterGroup` | `e.group("/api") { mut g => ... }` scoped block |
| `e.Use(mw...)` | `e.use(mw)` or `e.use_all([...])` |
| `gin.H{"k": v}` | `@derive(std.Json)` structs (typed JSON) |
| `c.JSON`, `c.String`, `c.Data`, `c.Redirect`, `c.Status`, `c.Header` | `c.json`, `c.string`, `c.data`, `c.redirect`, `c.status`, `c.header_set` / `c.header_add` |
| `c.Param`, `c.Query`, `c.DefaultQuery`, `c.GetHeader`, `c.PostForm`, `c.Cookie` | `c.param`, `c.query`, `c.query_or`, `c.get_header`, `c.post_form`, `c.cookie` |
| `c.Set` / `c.Get` (`any` value) | `c.set` / `c.get` (string values; `set_u64`/`get_u64` helpers) |
| `c.ShouldBindJSON` / `c.BindJSON` | `c.should_bind_json<T>()` / `c.bind_json<T>()` |
| `c.ShouldBindQuery` / `c.ShouldBind` (form) | `c.should_bind_query<Q>()` / `c.should_bind_form<Q>()` (and `bind_query` / `bind_form`) with a `@derive(http.Query)` struct |
| `c.ShouldBindUri` / `c.ShouldBindHeader` | `c.bind_uri<Q>()` / `c.bind_header<Q>()` (`@derive(http.Query)`; headers normalized to snake_case) |
| `c.ShouldBind` / `c.Bind` (content type) | `c.should_bind<T>()` / `c.bind<T>()` for `T: std.Json + http.Query` (JSON, form, multipart, XML, YAML, TOML, MessagePack, BSON) |
| `c.ShouldBindXML` / `XML`, `YAML`, `TOML`, `MsgPack`, `BSON` | `c.bind_xml<T>()`, `c.bind_yaml<T>()`, `c.bind_toml<T>()`, `c.bind_msgpack<T>()`, `c.bind_bson<T>()` (and `should_bind_*`) |
| `c.ShouldBindPlain` (plain binding) | `c.bind_plain()` / `c.should_bind_plain()` -> `Option<str>` (UTF-8 body) |
| `c.ShouldBindWith(&proto.Message)` (protobuf) | `c.bind_protobuf()` / `decode_protobuf(bytes)` -> schema-less `ProtoMessage` field accessors + JSON projection |
| `binding.Binding.Validator` / `default_validator` | `@derive(vein.Validate)` (`required`, `min`, `max`, `min_len`, `max_len`), `c.validate(value)`, `c.bind_validated<T>()` |
| `form_mapping.go` / multipart file fields | `@derive(vein.Form)` + `c.bind_form_mapped<F>()` (typed text via `FormValue`, `std.time.Duration`/`Timestamp`/`Date`, uploaded `FormPart` fields, nested/flat structs, custom converters) |
| `c.FormFile` / `c.SaveUploadedFile` / `c.MultipartForm` | `c.form_file(name)` / `c.form_files(name)` -> `FormPart`, `c.save_uploaded_file(file, path)`, `c.multipart_value(name)`, `c.post_form(name)` |
| `c.File` / `c.FileAttachment` | `c.file(path)` / `c.file_attachment(path, filename)` |
| `c.IndentedJSON` / `c.AsciiJSON` / `c.SecureJSON` / `c.JSONP` | `c.json_pretty` / `c.json_ascii` / `c.json_secure` / `c.jsonp` |
| `c.Stream` / `c.SSEvent` (streaming) | `c.stream_begin` + `c.stream_write` (`Outcome.Pull` on `VeinExchange`); SSE via `e.sse(path, h)` + `c.sse_topic(topic)` + `vein.publish(topic, event, data)` |
| WebSocket handlers (gorilla/gin-contrib) | `e.websocket(path, fn(mut ws: WsConn))` — `ws.kind()` (`Open`/`Text`/`Binary`), `ws.text()`, `ws.data()`, `ws.send_text`, `ws.send_binary`, `ws.ping`, `ws.close` |
| `e.Run(":8080")` for streaming routes | `vein.run_exchange(move e, ":8080")` with a provided `http.SseHub` (plus `run_exchange_with`, `run_exchange_on_signals`, `run_exchange_on_signals_with`) |
| `srv.Shutdown(ctx)` + `signal.Notify` | `e.set_server_config(...)`, `e.shutdown_handle()` / `c.request_shutdown()` / `run_on_signals` / tick `Stop`, draining within `ServerConfig.drain_ms` (`http.Server` timeouts map to `ServerConfig` fields) |
| `c.XML` / `c.YAML` (rendering) | `c.xml(code, text)` / `c.yaml(code, text)` (raw text; no struct serializer in std) |
| `e.LoadHTMLGlob` + `c.HTML` | `e.template(name, html)` + `c.render_html(code, name, vars)` (`{{ key }}` placeholders, HTML-escaped) |
| `c.AbortWithStatusJSON` | `c.abort_with_json` |
| `c.SetCookie` | `c.set_cookie` / `c.set_cookie_secure` |
| `e.Static` / `e.StaticFS` / `e.StaticFile` | `e.static_dir(prefix, dir)` / `e.static_file(url_path, file_path)` |
| `e.RedirectTrailingSlash` (on by default) | `e.set_redirect_trailing_slash(true)` (off by default) |
| `e.RedirectFixedPath` | `e.set_redirect_fixed_path(true)` (off by default) |
| `e.NoRoute`, `e.NoMethod` | `e.no_route(h)`, `e.no_method(h)` + `e.set_handle_method_not_allowed(true)` |
| `gin.BasicAuth(accounts)` | `e.basic_auth(user, password)` (group-scoped) |
| `gin.Logger()` | `vein.logger` / `vein.default()` |
| (gin-contrib CORS, RequestID, secure headers) | `e.cors(origins)`, `e.request_id()`, `e.secure_headers()` |
| `e.Routes()` | `e.route_list()` |

Not implemented in this version (outside-vein blockers are tracked in
[`TODO_LATER.md`](../TODO_LATER.md): async/resumable handlers, socket-level request streaming,
Tower-style layers, trap recovery/load shedding, and others):

- **HTTP/2 edges:** HTTP/2 is served as cleartext prior knowledge (`Engine.run_h2`, concurrent
  connections + multiplexed streams) and over TLS 1.3 with ALPN `h2` (`Engine.run_h2_tls`,
  concurrent established connections; handshakes serialize on the accept path); SSE/WebSocket
  streaming upgrades, HTTP/2 WebSocket/CONNECT tunnels and HTTP/3 (`pkg/http.h3`) are not wired
  in yet. `pkg/tls` is pre-alpha and unaudited.
- **TLS path:** `Engine.run_tls*` serves HTTP/1.1 over TLS 1.3; WebSocket upgrades are not
  supported on that path (per `pkg/http`'s `BoundServer.run_tls`).
- **Unix `run_unix` on this Windows compiler** hits `pkg/http`'s `io_uring` BIR lowering issue
  (see `TODO_LATER.md`).
- **WebSocket extensions beyond `permessage-deflate`** - permessage-deflate is implemented with
  `server_no_context_takeover; client_no_context_takeover`; context takeover and other
  extensions are not negotiated, and compression is opt-in via `e.set_websocket_deflate(true)`.
- **Piped responses and `Context` headers** - `Context.proxy` hands the response fully to the
  upstream through `Outcome.Pipe`; headers/status set on `Context` after queuing a proxy are not
  merged onto the spliced reply, and `VeinApp` / `PipeLane.None` contexts answer `501`.
- **XML / YAML edge coverage:** the vein-owned XML/YAML binding + renderer parsers cover the
  common subset described above (XML attributes/elements/repeated tags; YAML block + flow
  collections, comments, quoted scalars); `bind_toml` / `bind_msgpack` / `bind_bson` /
  `bind_protobuf` and the codec bundle live in `binding/` (see the Binding section).
- **Gin middleware that needs captured state** — stored closures in Blood cannot capture values,
  so parameterized middleware is configured through engine config or methods like `basic_auth`,
  `cors`; `Recovery` has no counterpart because Blood traps are fatal and uncatchable.
- **`http.serve_exchange` on this compiler:** Blood 0.0.23 fails to lower `pkg/http`'s Linux
  `io_uring` exchange loop on Windows (`BIR ... UseUninit`), which is why `run_exchange` drives
  the poll reactor itself.

