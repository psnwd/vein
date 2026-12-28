# Built-in API reference

Vein ships an optional, self-contained API reference page generated from the engine's OpenAPI
metadata. It works for any route set with the built-in metadata helpers, serves its own CSS,
JavaScript and icon (no CDN or external requests), and is **disabled by default**: no docs
routes exist until you enable it.

## Enable it

Register your routes and describe them first, then enable the reference near the end of setup:

```blood
let e = vein.new()

e.schema<User>("User")
e.get_named("list_users", "/users", list_users)
e.describe_route("list_users", "List users")
e.route_tags("list_users", ["users"])
e.route_response_schema("list_users", "User")
e.openapi_tag("users", "User management")

e.api_docs()                 // /docs, /openapi.json and /docs/assets/*
```

`Engine.api_docs(path)` installs:

| Route | Purpose |
|---|---|
| `/docs` (or `path`) | The HTML reference page |
| `/openapi.json` | The generated OpenAPI 3.0.3 document |
| `<path>/assets/docs.css` | Self-contained stylesheet |
| `<path>/assets/docs.js` | Self-contained reference renderer |
| `<path>/assets/icon.svg` | Page icon |

The OpenAPI document is snapshotted when `api_docs*` is called, so register your routes and
metadata first. The documentation routes themselves are not added to the document.

## Configuration

Use `Engine.api_docs_with` for custom paths, title, version, description or cache lifetime.
`ApiDocsConfig` is disabled by default (`enabled: false`): `Engine.api_docs_with(ApiDocsConfig {})`
is a no-op.

```blood
e.api_docs_with(vein.ApiDocsConfig {
    enabled: true,
    path: "/reference",
    openapi_path: "/spec.json",
    title: "Orders API reference",
    api_title: "Orders API",
    version: "2.3.0",
    description: "Typed orders API for the storefront.",
    cache_seconds: 300u64,
})
```

| Field | Default | Meaning |
|---|---|---|
| `enabled` | `false` | Installs the routes only when `true` |
| `path` | `"/docs"` | HTML reference path (trailing slash is trimmed) |
| `openapi_path` | `"/openapi.json"` | OpenAPI JSON path; if it equals `path`, `path + ".json"` is used |
| `title` | `"API reference"` | Page heading and browser title |
| `api_title` | `"Vein API"` | OpenAPI `info.title`; when empty, `title` is used |
| `version` | `"1.0.0"` | OpenAPI `info.version` |
| `openapi_version` | `"3.0.3"` | OpenAPI spec version; use `"3.1.0"` for OpenAPI 3.1 |
| `description` | `""` | Optional intro text under the heading |
| `cache_seconds` | `0` | `Cache-Control: public, max-age=<n>` for HTML and JSON; `0` uses `no-store` |

Set `openapi_version: "3.1.0"` in `ApiDocsConfig` to serve an OpenAPI 3.1.0 document from the
same metadata (`"3.0.3"` remains the default). `Engine.openapi_31()` / `Engine.openapi_31_with`
are available for direct export, and `Engine.route_request_schema_of<T>` /
`Engine.route_response_schema_of<T>` register a schema and attach it to a route in one call.

`Engine.api_docs_enabled(e)` reports whether the reference routes were enabled on the engine.
Use `Engine.api_docs(path)` when you want the defaults; it enables the reference explicitly.
To keep documentation off in production, call it conditionally or pass a config whose
`enabled` value comes from your environment.

## What the page shows

The page reads the OpenAPI JSON in the browser and renders it without any external dependency:

- endpoints grouped by their first OpenAPI tag (declared `Engine.openapi_tag` order first,
  then remaining tags; untagged routes fall into `Endpoints`);
- method badges, paths, summaries and descriptions, with operation id, auth and response status
  chips;
- path, query and header parameter tables, request body field tables and response body field
  tables resolved from `Engine.schema` components;
- `x-vein-kind` (`sse`, `websocket`) and `x-vein-execution` (`worker`) metadata when present;
- request samples for curl, JavaScript, Python, Go, Rust and Blood, plus request/response
  schema views and a response JSON sample;
- search (`/` focuses the search box), method filter, expand/collapse all, copy buttons,
  keyboard-accessible tabs, deep links (`#op-...`), active-navigation scroll sync, a mobile
  navigation drawer and reduced-motion support.

All API text is inserted as DOM text, not raw HTML, so metadata cannot inject markup. The page
uses no inline styles or scripts, which keeps it compatible with a strict
`script-src 'self'; style-src 'self'` Content-Security-Policy.

## Metadata sources

Every standard OpenAPI helper is reflected:

- `Engine.describe_route` for summaries;
- `Engine.route_tags` and `Engine.openapi_tag` for groups and descriptions;
- `Engine.route_query_param` and `Engine.route_header_param` for parameters;
- `Engine.schema<T>("Name")`, `Engine.route_request_schema` and `Engine.route_response_schema`
  for component schemas and field tables;
- `Engine.route_security` and `Engine.openapi_security` / `Engine.openapi_security_json` for
  auth labels and sample headers;
- `Engine.openapi_server` for the base URL used in samples (the page origin is used when no
  server is configured).

The OpenAPI document itself is available from `Engine.openapi` / `Engine.openapi_with` if you
need to export it without the HTML page.

## Architecture and assets

The feature is split by responsibility instead of embedding browser assets in the request code:

| File | Responsibility |
|---|---|
| `server/api_docs.blood` | `ApiDocsConfig`, `Engine.api_docs*`, page and OpenAPI handlers |
| `server/api_docs_page.blood` | HTML shell, path normalization and cache-header helpers |
| `server/embedded_assets.blood` | Generic `Engine.embedded_asset` / `EmbeddedAsset` in-memory static asset route |
| `assets/api-docs/docs.css`, `docs.js`, `icon.svg` | Editable source assets |
| `server/api_docs_assets.blood` | Generated Blood module with the embedded asset bodies |

Assets are authored as ordinary CSS, JavaScript and SVG files under `assets/api-docs/` so they
can be linted, diffed and updated normally. From the `vein` package root,
`blood run tools/embed_assets.blood` generates `server/api_docs_assets.blood` (CI runs
`blood run tools/embed_assets.blood -- --check` to prevent drift). At runtime
`Engine.embedded_asset` serves the snapshotted content in memory with
`Content-Type`, `Cache-Control` and security headers, so published packages never read the
filesystem or fetch external resources.

`Engine.embedded_asset(path, EmbeddedAsset { ... })` is public and reusable for other
built-in pages or custom in-memory assets; `EmbeddedAsset` supports `content_type`, `body` and
`cache_control`.

## Caching, headers and access

- HTML and OpenAPI responses send `Cache-Control: no-store` by default; set `cache_seconds` to
  cache them in shared caches or browsers for a bounded time.
- Built-in assets are immutable per Vein build and send `Cache-Control: public, max-age=3600`
  (the icon uses `86400`).
- Every docs response sends `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer` and `Cross-Origin-Resource-Policy: same-origin`.
- The page never calls your API endpoints; samples are copied by the user. Placeholders such as
  `<token>` and `<apiKey>` are not real credentials.
- Built-in assets live in `assets/api-docs/` and are embedded into
  `server/api_docs_assets.blood` with `blood run tools/embed_assets.blood`; the package never
  reads asset files from disk at runtime. `Engine.embedded_asset` serves any `EmbeddedAsset` with its
  configured `content_type`, `body` and `cache_control`.
- Docs routes are ordinary Vein routes. If your API reference should be private, register auth
  middleware before enabling the docs (middleware applies to later routes) or only call
  `api_docs*` in environments where the reference should be reachable.

See [`../reference/llm-guide.md`](../reference/llm-guide.md) for OpenAPI metadata recipes and
[`serving.md`](serving.md) for deployment and middleware details.
