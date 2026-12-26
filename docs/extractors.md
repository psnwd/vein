# Typed extractors, rejections and content negotiation

## Typed extractors and rejections

Instead of adding another fixed `bind_*` method, implement `vein.FromRequestParts` (request
parts/headers/auth/state; never the body) or `vein.FromRequest` (body-consuming) for your own
guard type and read it with `c.extract` / `c.extract_body`:

```blood
pub struct BearerToken { pub token: str }

impl vein.FromRequestParts for BearerToken {
    fn from_request_parts(c: vein.Context) -> Result<BearerToken, vein.Rejection> {
        match c.header("Authorization") {
            .Some(v) if v.starts_with("Bearer ") => .Ok(BearerToken { token: v[7..].trim().clone() }),
            .Some(_) => .Err(vein.Rejection.unauthorized("bad bearer token")),
            .None => .Err(vein.Rejection.unauthorized("missing bearer token")),
        }
    }
}

fn me(mut c: vein.Context) {
    let .Some(auth) = c.extract<BearerToken>() else { return }   // 401 + abort on rejection
    c.string(200u16, auth.token)
}
```

- `vein.Rejection { status, error, fields, headers }` (constructors `.bad_request`,
  `.unauthorized`, `.forbidden`, `.not_found`, `.too_large`, `.unsupported_media`,
  `.unprocessable`, `.internal`, `.new(status, msg)`, builders `.with_field`, `.with_fields`,
  `.with_header`). `c.reject(rej)` writes `status` with JSON (`{"error":"..."}`, plus
  `"fields":[...]` when present), applies headers, and aborts the chain. Error catchers still run.
- `c.try_extract<E>()` / `c.try_extract_body<E>()` return `Result<E, Rejection>` without
  touching the response; `c.extract<E>()` / `c.extract_body<E>()` write the rejection,
  abort, and return `Option<E>`.
- Built-in wrappers (all with a `pub value: T` field):
  - `vein.Json<T>`: JSON body (`@derive(std.Json)`), `extract_body`;
  - `vein.JsonLines<T>`: NDJSON body, a `Vec<T>` decoded one JSON value per line,
    `extract_body`;
  - `vein.Query<T>`: query string (`@derive(http.Query)`);
  - `vein.FormBody<T>`: urlencoded body (`@derive(http.Query)`), `extract_body`;
  - `vein.Uri<T>`: route parameters (`@derive(http.Query)`);
  - `vein.Headers<T>`: headers normalized to lowercase snake_case (`@derive(http.Query)`);
  - `vein.MappedForm<F>`: `@derive(vein.Form)` urlencoded or multipart body including files,
    `extract_body`;
  - `vein.Validated<T>`: JSON body plus `@derive(vein.Validate)` rules; invalid input is
    rejected `422` with `{"error":"validation failed","fields":[...]}`.
  - `vein.ValidatedForm<F>`: `@derive(vein.Form)` urlencoded or multipart body (files
    included) plus `Validate` rules; binding failures reject `400` and validation failures
    reject `422` with `fields`.
  - Typed header guards: `vein.BearerToken` (`Authorization: Bearer ...`; `401` with
    `WWW-Authenticate: Bearer`), `vein.BasicCredentials` (`user`/`password` from Basic auth;
    `401` with a realm challenge), `vein.HostHeader`, `vein.AcceptHeader`,
    `vein.ContentTypeHeader` (base media type; `400` when missing). `vein.parse_basic_credentials(header)`
    parses a Basic header to `(user, password)` for custom middleware.
- Composition:
  - `Option<E>` wraps any parts or body extractor and turns a rejection into `.None` without
    writing a response (`c.extract<Option<vein.BearerToken>>()`).
  - `vein.Either<A, B>` is `.Left(A)` when `A` succeeds, otherwise `.Right(B)`, for parts or
    bodies (`c.extract<vein.Either<vein.BearerToken, vein.BasicCredentials>>()`).
  - Tuples `(A, B)` and `(A, B, C)` implement both traits when their members do, so several
    guards can be read in one call (`c.extract<(vein.BearerToken, vein.Query<Page>)>()`).
  - `vein.WithRejection<E, M>` wraps a parts or body extractor and maps its rejection through
    `M: vein.RejectionMap` (`fn map_rejection(rej: vein.Rejection) -> vein.Rejection`), for
    example to change status, message or headers.
- Request metadata guards: `vein.MatchedPath` (matched route pattern or `""`),
  `vein.OriginalUri` (path plus `?query` when present), `vein.RawQuery` (query without `?`),
  `vein.RawForm` (request body as UTF-8 text) and `vein.NestedPath` (always `""`, since Vein
  flattens mounted routes).
- `vein.CookieJar`: `get(name) -> Option<str>`, `has(name)`, `names()`, `add(cookie)`,
  `remove(name, path = "/", domain = "")` and `commit(mut c)` (or `c.commit_cookies(jar)`)
  queue cookie changes on the response. Reading a cookie after `add` sees the new value and
  `remove` hides the deleted cookie from the jar's own view.
- Custom guard rejections integrate with the catcher/lifecycle system below.

## Content negotiation

`c.accepts(media)` reports whether the request's `Accept` header allows a media type (true when
`Accept` is absent); `c.negotiate(offers)` returns the first server-preferred offer accepted,
honoring `q=` values, `q=0` exclusions, `type/*` and `*/*` wildcards (no `Accept` header or an
empty one picks the first offer; no acceptable offer returns `None`).
`c.content_type_is(media)` compares the request `Content-Type`'s base media type ignoring
parameters and case. Browserless helper: `vein.negotiate_media(accept, offers)`.

```blood
let kind: str = c.negotiate(["application/json", "text/html"]) ?? "application/json"
if c.content_type_is("application/json") { let .Some(body) = c.extract_body<vein.Json<NewTodo>>() else { return } }
```

Language and charset negotiation use the same server-preference tie-break:
`vein.negotiate_language(accept_language, offers)` and `vein.negotiate_charset(accept_charset,
offers)` (also `c.negotiate_language` / `c.negotiate_charset`), plus `c.accepts_language(tag)`
and `c.accepts_charset(charset)`. Language ranges match exactly, by prefix (`en` matches
`en-US`) or via `*`; the most specific matching range decides the quality, `q=0` excludes, and
a missing header accepts anything (picking the first offer).
