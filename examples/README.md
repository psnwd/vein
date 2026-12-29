# vein examples

Each example is a self-contained folder with a `main.blood` program and, where present,
`tests.blood` in-memory tests (discovered automatically by `blood test`). All examples are
programs in the nested `vein.examples` workspace package. Run them from the `vein` package root:

```sh
blood run examples/hello/main.blood        # or: blood run vein.examples.hello.main
blood run examples/notes_api/main.blood    # full production-shaped JSON API
blood test                                 # runs all example tests with the framework tests
```

Most servers listen on `:8080`; set `PORT=:9000` (or `127.0.0.1:9000`) to override.

## Start here

| Folder | Program | Tests | What it teaches |
|---|---|---|---|
| `hello/` | `vein.examples.hello.main` | `tests.blood` | Minimal engine, JSON/text responses, path params, custom 404, signal-driven graceful drain |
| `todo/` | `vein.examples.todo.main` | `tests.blood` | REST CRUD on the shared store, manual validation, groups |
| `notes_api/` | `vein.examples.notes_api.main` | `tests.blood` | **Complete API pattern**: typed extractors, validation/rejections, catchers, lifecycle + typed state, auth middleware, content negotiation, observability stack |
| `templates/` | `vein.examples.templates.main` | `tests.blood` | **Complete server-rendered site**: file-based HTML templates, layouts, partials, macros, custom filter, search/tag filters, validated HTML form, related entries, styled 404, CSS/JS/SVG assets |
| `auth/` | `vein.examples.auth.main` | `tests.blood` | Basic-auth group, Bearer middleware, API-key middleware, login |
| `sessions/` | `vein.examples.sessions.main` | `tests.blood` | Cookie sessions over the shared store: login, guarded group, logout |
| `uploads/` | `vein.examples.uploads.main` | `tests.blood` | Multipart uploads to disk, listing, inline vs attachment download |
| `stream/` | `vein.examples.stream.main` | `tests.blood` | Exchange server: SSE room, WebSocket echo, chunked stream, `/shutdown`, tick hook |
| `tls/` | `vein.examples.tls.main` | n/a | HTTPS via `vein.run_tls_on_signals` (TLS 1.3; `pkg/tls` is pre-alpha/unaudited) |

## `notes_api/` walkthrough (the reference example)

`notes_api` is the one to copy for a real JSON service. It wires:

- **Middleware stack**: `request_id()`, `structured_logger()`, `secure_headers()`, `cors("*")`,
  `gzip()`, `body_limit(128 KiB)`, `rate_limit(200/s, burst 400)`, `metrics("/metrics")`,
  `tracing("notes-api")`, in registration order so every route inherits them.
- **Startup hook + typed state**: `e.on_startup(seed_notes)` stores a `NotesState` via
  `Lifecycle.set`; handlers read/write it with `c.managed<NotesState>` / `c.set_managed`.
- **Extractors and rejections**:
  - `c.extract<vein.BearerToken>()` in `require_auth` middleware; wrong token ->
    `c.reject(Rejection.unauthorized(...).with_header("WWW-Authenticate", "Bearer"))` (401 JSON).
  - `c.extract_body<vein.Validated<NewNote>>()` -> `422` with `fields:[...]` when validation
    fails (`@derive(vein.Validate)` rules on `title`/`body`/`tags`).
  - `c.extract<vein.Query<PageQuery>>()` / `c.extract<vein.Uri<NoteId>>()` -> `400` with
    `{"error":"invalid query"}` / `{"error":"invalid uri"}`.
  - `c.extract_body<vein.Validated<UpdateNote>>()` for partial PATCH updates.
- **Catcher**: `e.catcher(404, catcher_not_found)` renders one JSON 404 shape for unmatched
  routes and missing notes.
- **Content negotiation**: `list_notes` serves JSON by default and TSV lines when
  `Accept: text/plain` is negotiated.

Try it:

```sh
blood run examples/notes_api/main.blood
BASE=http://localhost:8080
TOKEN='Authorization: Bearer demo-token'

curl $BASE/health
# {"status":"ok"}

curl -X POST $BASE/notes -H "$TOKEN" -H 'Content-Type: application/json' \
     -d '{"title":" buy milk ","body":"2%","tags":["home"]}'
# 201 {"id":1,"title":"buy milk","body":"2%","tags":["home"],"done":false}

curl -X POST $BASE/notes -H 'Content-Type: application/json' -d '{"title":"no auth"}'
# 401 {"error":"missing bearer token"}           WWW-Authenticate: Bearer

curl -X POST $BASE/notes -H "$TOKEN" -H 'Content-Type: application/json' -d '{"title":""}'
# 422 {"error":"validation failed","fields":[{"field":"title","message":"is required"},
#      {"field":"title","message":"length is out of range"}]}

curl "$BASE/notes?tag=home&limit=10&offset=0"
curl "$BASE/notes?tag=home" -H 'Accept: text/plain'
# 1<TAB>buy milk<TAB>false

curl -X PATCH $BASE/notes/1 -H "$TOKEN" -H 'Content-Type: application/json' -d '{"done":true}'
curl -X DELETE $BASE/notes/1 -H "$TOKEN"                       # 204
curl $BASE/notes/999                                            # 404 {"error":"not found","status":404,"path":"/notes/999"}
curl $BASE/metrics                                              # Prometheus text
```

Expected request-id / security headers on every response include `X-Request-Id`,
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.

## `templates/` walkthrough (HTML journal)

`templates` is the reference for a multi-page server-rendered site. It loads real HTML files from
`examples/templates/templates/` with `Engine.load_templates`, wraps every page in
`layouts/base.html`, and serves CSS, JavaScript and an SVG favicon from `public/` under `/assets`.

- **Pages**: `GET /` (dashboard with featured and recent entries), `GET /notes` (search with `?q=`,
  tag filters with `?tag=`, pagination with `?page=`), `GET /notes/:slug` (detail with related
  entries), `GET /notes/new` / `POST /notes` (validated create), `GET /notes/:slug/edit` /
  `POST /notes/:slug` (edit), `POST /notes/:slug/delete` (delete), `GET /about`, and styled HTML
  `404` / `405` pages.
- **Template features**: layouts, partials, `#each`, `#if`, escaping by default, raw
  `{{{ body }}}`, built-in `date` and `default` filters, a custom `initials` filter
  (`e.template_filter`), and macros defined inside a partial.
- **Editorial layout**: a type-led "Field Notes" journal with flat ink on cool paper, one forest
  accent, info-panel highlights, entry rows, a public-domain archive gallery, and print-style
  labels without card grids or decorative ornaments.
- **Motion**: staggered load-in for the hero, scroll-driven reveals where supported, a slow
  image drift on the archive lead, and a `prefers-reduced-motion` fallback.
- **State and validation**: the journal starts from seeded entries in the shared store;
  submitting the form validates required fields and length limits, preserves input on `422`,
  stamps a real RFC 3339 publication time, appends or updates the store, and redirects (`303`)
  with a one-shot flash notice. State persists through `DATA_FILE` (default
  `examples/templates/journal-state.json`); delete that file to return to the seed entries.
- **Middleware**: access logs, secure response headers, gzip/brotli/deflate/zstd negotiation
  (`Engine.compress_with`), a 128 KiB request body limit, double-submit CSRF protection
  (`Engine.csrf`), flash cookies (`Engine.flash`), and template auto-reload. All HTML forms carry
  the hidden `_csrf` token; `POST` requests need both the CSRF cookie and token.
- **Assets**: `public/style.css` (responsive cool-paper/ink theme, paper and ink color modes),
  `public/app.js` (mobile navigation and theme toggle), `public/favicon.svg`, and four CC0 archive
  images in `public/images/` with a `credits.json` manifest and credit lines on the about page and
  footer.

Try it:

```sh
blood run vein.examples.templates.main
curl http://localhost:8080/
curl http://localhost:8080/notes
curl "http://localhost:8080/notes?tag=templates"
curl "http://localhost:8080/notes?q=forms"
curl "http://localhost:8080/notes?page=2"
curl -c cookies.txt http://localhost:8080/notes/new > form.html
TOKEN=$(sed -n 's/.*name="_csrf" value="\([^"]*\)".*/\1/p' form.html)
curl -i -b cookies.txt -X POST http://localhost:8080/notes \
  --data-urlencode "_csrf=$TOKEN" \
  --data-urlencode "title=Web components" \
  --data-urlencode "body=Notes about composing small HTML pieces." \
  --data-urlencode "tags=html, components"
```

In a browser the hidden `_csrf` field and cookie are sent automatically. `DELETE`, `PUT` and
`POST /about` answer with the styled `405` page, and `DATA_FILE` overrides the persistence path
(set it to an empty string to keep the journal in memory only).

## Other examples at a glance

- **`hello/`**: `GET /ping` (JSON), `GET /hello/:name`, `GET /missing` (custom 404
  `{"message":"no such route"}`).
- **`todo/`**: `GET/POST /todos`, `GET/PATCH/DELETE /todos/:id`; create with `{"title":"x"}`,
  patch with `{"done":true}`; blank title -> 422, non-numeric id -> 400.
- **`templates/`**: `GET /`, `GET /notes`, `GET /notes?tag=html`, `GET /notes?q=forms`,
  `GET /notes?page=2`, `GET /notes/<slug>`, `GET /notes/<slug>/edit`, `GET /notes/new`,
  `POST /notes`, `POST /notes/<slug>`, `POST /notes/<slug>/delete`, `GET /about`,
  `GET /assets/style.css`; forms require the CSRF cookie and `_csrf` token.
- **`auth/`**: `curl -u admin:s3cret /admin/stats`; `POST /login` trades credentials for a
  demo Bearer token; `/me` needs Bearer; `/secret` needs `X-Api-Key: key-42`.
- **`sessions/`**: `curl -c cookies.txt -X POST /login -H 'Content-Type: application/json'
  -d '{"username":"ada","password":"lovelace"}'`, then `curl -b cookies.txt /account/me`,
  `curl -b cookies.txt -X POST /account/logout`.
- **`uploads/`**: `curl -F 'file=@README.md' -F 'note=demo' $BASE/files`; `GET /files`,
  `GET /files/<name>`, `?download=1` for attachment. `UPLOAD_DIR` overrides `uploads`.
- **`stream/`**: `curl -N $BASE/events/demo` (SSE tick), `curl -N $BASE/stream` (chunked),
  `ws://localhost:8080/ws/demo` (echo), `curl $BASE/shutdown` (graceful stop).
- **`tls/`**: build a test CA + `localhost` leaf (commands in `tls/main.blood`), then
  `TLS_CERT=cert.pem TLS_KEY=key.pem PORT=8443 blood run examples/tls/main.blood` and
  `curl --cacert ca.pem https://localhost:8443/ping`.

The workspace grants host capabilities only to this nested `vein.examples` package, so projects
depending on `vein` do not inherit them.
