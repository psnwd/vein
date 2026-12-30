# Routing

```blood
let e = vein.new()

e.get("/ping", ping)
e.post("/users", create_user)
e.put("/users/:id", replace_user)
e.patch("/users/:id", patch_user)
e.delete("/users/:id", delete_user)
e.options("/users", options_user)
e.head("/health", health)
e.any("/echo", echo)                          // GET POST PUT PATCH HEAD OPTIONS DELETE TRACE CONNECT
e.handle("GET", "/chain", [auth, handler])    // per-route chain: middlewares first, handler last

e.group("/api") { mut g =>
    g.use(auth)                               // applies only to routes registered inside this block
    g.get("/items/:id", get_item)             // -> /api/items/:id
    g.group("/admin") { mut a =>
        a.basic_auth("admin", "s3cret")
        a.get("/stats", stats)                // -> /api/admin/stats (Basic auth required)
    }
}
```

- **Parameters:** `:name` captures one path segment; `*name` captures the rest of the path
  (`/files/*filepath`). Both are percent-decoded and read with `c.param("name")`.
  Route parameters in the same position may use different names on different routes
  (`/users/:id` and `/users/:uid/posts/:pid` both work).
- **Groups:** `e.group(prefix) { mut g => ... }` is a scoped block (closure passed inline). Nested
  groups compose prefixes and middleware. Middleware added with `g.use` inside the block applies
  only to routes registered inside it.
- **Middleware order:** a route's chain is the engine middleware stack at registration time,
  followed by any `handle` chain, followed by the handler. Middleware added after a route was
  registered does not apply to it.
- **404 / 405:** an unknown path answers `404` with `404 page not found`; a known path under
  another method answers `404` by default. Call
  `e.set_handle_method_not_allowed(true)` to answer `405` with `Allow` and
  `405 method not allowed`. Replace the bodies with `e.no_route(h)` / `e.no_method(h)` (the
  default response is set first, so handlers override it by writing their own response).
  Engine-level middleware (added with `e.use` outside any group) also wraps `404`/`405` replies,
  so the logger logs them and CORS preflight reaches `cors_guard`; group-scoped middleware does
  not apply to unmatched requests.
- **Trailing-slash redirects:** `e.set_redirect_trailing_slash(true)` makes a missed path that
  matches with the trailing slash toggled redirect (`301` for `GET`, `307` otherwise, query kept).
  Off by default.
- **Fixed-path redirects:** `e.set_redirect_fixed_path(true)` also
  tries the cleaned path (repeated slashes collapsed, `.`/`..` segments resolved) and its
  trailing-slash toggle, e.g. `//users//42` -> `/users/42`, `/a/../users/42` -> `/users/42`.
- **Static files:** `e.static_dir("/assets", "./public")` serves a directory under a URL prefix
  (`GET /assets/*filepath`, plus the bare `/assets` path for the index), and
  `e.static_file("/favicon.ico", "./public/favicon.ico")` serves one file at an exact path. Both
  register ordinary routes with the current middleware stack, so auth/logger/CORS/secure headers
  still run and may abort before a file is sent. `pkg/http`'s `serve_file` handles path traversal,
  symlinks, `index.html`, ETag/Last-Modified, conditional requests, `Range`/`206`, and `HEAD`.
  `e.static_dir_with("/app", "./dist", vein.StaticOptions { ... })` adds precompressed `.br`
  and `.gz` siblings selected from `Accept-Encoding`, dynamic compression of uncompressed files
  (brotli, zstd, gzip or deflate; `dynamic_compression`, `compression_level`, `compression_min_size`),
  an SPA fallback (`spa_fallback`) for missing `GET`/`HEAD` paths that are not directories, and
  a sorted HTML directory listing with relative links (`directory_listing`, `listing_sort`,
  `listing_include_hidden`, `listing_filter` as a comma-separated list of case-insensitive `*`
  and `?` wildcard patterns applied to entry names, for example `"*.png, *.jpg"`). `not_found`
  names a file relative to the static root served with status `404` for missing `GET`/`HEAD`
  paths when neither SPA fallback nor directory listing matched. `cache_policy_preset` selects
  a `Cache-Control` value (`"no-cache"`, `"revalidate"` for `public, max-age=0,
  must-revalidate`, `"short"` for `public, max-age=60`, `"static"` for `public, max-age=86400`
  or `"immutable"` for `public, max-age=31536000, immutable`); an explicit `cache_control` wins.
  `vein.static_cache_header(options)` returns the effective value. File policy is passed through
  to `http.FileOptions`: `index` (`"index.html"`, empty disables), `cache_control`, `symlinks`
  (`.Forbid` by default, `.WithinRoot` follows links under the root), `dotfiles` (`.Forbid` by
  default, `.WellKnown` allows a leading `/.well-known` segment, `.Allow` allows all dotfiles),
  `redirect_trailing_slash`, `max_buffered_bytes`, `nosniff` and `sniff_content_type`. `precompressed` and
  `dynamic_compression` are on by default; the fallback, custom 404 and listing are off by
  default, and `static_dir` leaves them off.
- **Automatic OPTIONS:** `e.auto_options()` answers `OPTIONS` requests for paths with registered
  routes but no explicit `OPTIONS` route with `204` and an `Allow` header listing the path's
  methods (`GET` implies `HEAD`, `OPTIONS` is always included). Middleware runs first, so CORS
  preflight keeps its own response; an explicit `e.options(...)` route always wins.
- **HEAD:** `GET` routes automatically answer `HEAD` through the underlying router.
- **Introspection:** `e.route_list()` returns `RouteInfo` entries (`method`, `path`, `kind`,
  `name`, `host`, `summary`, `params`, `constraints`); `e.route_count()` returns the number of
  routes, and `e.route_info(name)` looks one named route up.

## Typed and regex path parameters

`:name` parameters accept a constraint written in angle brackets: `:id<u64>` (also `uint`,
`int`), `:id<uuid>`, `:slug<slug>`, `:name<alpha>`, `:code<alnum>`, or a regular expression
`:code<re:[A-Z]{2}-[0-9]+>` (whole-value match, `pkg/regex`). Plain/wildcard parameters work as
before and `c.param("name")` returns the same name without the constraint.

```blood
e.get("/users/:id<u64>", get_user)          // /users/42 -> 200, /users/abc -> 404
e.get("/codes/:code<re:[A-Z]{2}-[0-9]+>", by_code)
```

Constraints filter the matched route after routing; a value that fails is answered with the
normal `404` (engine middleware still runs). They do not re-dispatch to another route.

## Host-scoped routes

```blood
e.host("admin.example.com") { mut h =>
    h.get("/panel", panel)                  // only when Host is admin.example.com
}
e.host("*.api.example.com") { mut h => h.get("/v1/ping", ping) }
```

`Engine.host(pattern, f)` applies to routes registered inside `f` (nested groups compose). The
pattern matches the `Host` header (port stripped, case-insensitive): an exact host, a leading
`*.` wildcard for any subdomain, or `*` for any host. A request with another host gets `404`.
`vein.host_matches(pattern, host)` is exposed. Because `pkg/http`'s router keys by method+path,
two host-scoped routes with the same method and path still conflict at startup; vary the path
or prefix.

## Named routes and URL building

```blood
e.get_named("user.show", "/users/:id<u64>", show_user)
e.describe_route("user.show", "Show one user")
e.url("user.show")                                   // None (id is required)
e.url_with("user.show", [("id", "42")])              // Some("/users/42")
e.url_with("user.show", [("id", "42"), ("tab", "posts")])
// -> Some("/users/42?tab=posts")
```

`get_named`, `post_named`, `put_named`, `patch_named`, `delete_named`, `head_named`,
`options_named`, `any_named`, and `route_named(method, name, path, handlers)` register named
routes. `Engine.url_with(name, params)` substitutes `:param` / `*wildcard` segments from the
pair list (percent-encoding values and checking typed/regex constraints) and appends unused
pairs as a query string in order; it returns `None` for an unknown name, a missing parameter, or
a value failing its constraint. `Engine.route_info(name)` returns the route's metadata
(including `summary`). `Engine.validate_named_routes()` checks the route table for duplicate
non-empty names (for example after mounting) and returns `Err("duplicate route name: ...")` or
`Ok(())`; call it at startup before building URLs from route descriptors.

## Mounting a sub-Engine

```blood
let api = vein.new()
api.use(auth)
api.get("/users/:id", get_user)
e.mount("/api/v1", move api)                         // GET /api/v1/users/:id
```

`Engine.mount(prefix, move sub)` copies every route of `sub` under `prefix`, prepending the
parent's current middleware stack and merging config (the mounted route's config wins). Names,
summaries, constraints, WebSocket handlers and static mounts are kept; `sub` is consumed (its
own 404/405 handlers and server settings are not copied).
