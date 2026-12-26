# Request binding

## Binding

- `c.bind_json<T>()` decodes the body as JSON `T`; on failure it answers `400` with
  `{"error":"invalid JSON body"}`, aborts the chain, and returns `None`. Use it as
  `let .Some(v) = c.bind_json<T>() else { return }`.
- `c.should_bind_json<T>()` decodes the body without touching the response and returns `None`
  on failure.
- `c.bind_query<Q>()` / `c.bind_form<Q>()` decode the query string or an
  `application/x-www-form-urlencoded` body into `Q`, a struct with `@derive(http.Query)` (from
  `pkg/http`, which `vein` depends on). `should_bind_query<Q>()` / `should_bind_form<Q>()` are
  the non-aborting variants; the `bind_*` variants answer `400` with
  `{"error":"invalid query"}` / `{"error":"invalid form"}` and abort on failure.

```blood
@derive(std.Json, std.Eq, std.Show, http.Query)
pub struct PageQuery {
    pub page: u64 = 1u64,
    pub q: str = "",
    pub active: Option<bool> = .None,
}

fn search(mut c: vein.Context) {
    let .Some(query) = c.bind_query<PageQuery>() else { return }
    c.json(200u16, query)
}
```

- `c.bind_uri<Q>()` / `c.bind_header<Q>()` decode route parameters (`:id` -> field `id`) or
  request headers into a `Q: http.Query` struct (Gin's `ShouldBindUri` / `ShouldBindHeader`).
  Header names are normalized to lowercase snake_case (`X-Api-Key` -> `x_api_key`); the first
  occurrence of each header is used. `should_bind_*` variants return `None` instead of aborting;
  `bind_*` variants answer `400` with `{"error":"invalid uri"}` / `{"error":"invalid header"}`.

**Content-type dispatch (`c.bind<T>()` / `c.should_bind<T>()`).** `T` derives `std.Json` and
`http.Query`; the body decoder is chosen from `Content-Type`:

| `Content-Type` | Decoder / method |
|---|---|
| `application/json` (`+json`) | `bind_json` / `should_bind_json` (`std.Json`) |
| `application/x-www-form-urlencoded` | `bind_form` (or `bind_form_mapped` for rich mapping) |
| `multipart/form-data` | text fields -> `http.Query` (`bind_multipart`); text + files -> `bind_form_mapped` |
| `application/xml`, `text/xml`, `+xml` | `bind_xml` / `should_bind_xml` (XML tree -> `std.Json`) |
| `application/x-yaml`, `application/yaml`, `text/yaml`, `+yaml` | `bind_yaml` / `should_bind_yaml` (YAML subset -> `std.Json`) |
| `application/toml`, `application/x-toml`, `text/toml` | `bind_toml` / `should_bind_toml` (`pkg/toml` -> JSON -> `std.Json`) |
| `application/msgpack`, `application/x-msgpack` | `bind_msgpack` / `should_bind_msgpack` (`pkg/msgpack` -> JSON -> `std.Json`) |
| `application/bson`, `application/x-bson` | `bind_bson` / `should_bind_bson` (BSON document -> JSON -> `std.Json`) |
| `text/plain` | `bind_plain` / `should_bind_plain` -> `Option<str>` (UTF-8 body) |
| `application/x-protobuf`, `application/protobuf` | `bind_protobuf` / `should_bind_protobuf` -> `Option<ProtoMessage>` |

All `bind_*` methods answer `400` with `{"error":"invalid ... body"}` and abort the chain on
failure; `should_bind_*` return `None` without touching the response. `c.bind<T>()` also accepts
an empty `Content-Type` by sniffing a JSON object/array or `key=value` form body.

- `bind_xml` / `bind_yaml` convert through a JSON value tree: XML attributes become fields,
  repeated sibling elements become arrays; YAML covers block/flow mappings, sequences and
  scalars. `bind_toml` uses `pkg/toml` (tables, arrays of tables, inline tables, dates as
  strings). `bind_msgpack` decodes maps/arrays/strings/numbers/bools; binary payloads become
  arrays of byte numbers. `bind_bson` decodes BSON documents (double, string, document, array,
  binary bytes, ObjectId hex, bool, UTC datetime milliseconds, regex, int32/int64, timestamp,
  decimal128 hex, null); `c.bson(code, value)` renders a `std.Json` value as BSON.
- `bind_protobuf` decodes protobuf wire bytes schema-lessly into `ProtoMessage`: `field_count()`,
  `fields()`, `field_numbers()`, `has(n)`, `first(n)`, `all(n)`, `varint(n)` / `varints(n)`,
  `fixed32(n)`, `fixed64(n)`, `bytes(n)` / `bytes_all(n)`, `string(n)` / `strings(n)`,
  `packed_varints(n)`, and `to_json_text()` (object keyed by field number). `decode_protobuf`
  is the free-function form.
- `c.bind_plain()` reads the body as UTF-8 regardless of `Content-Type` (the explicit-binding
  form); `c.should_bind_plain()` returns `Some` only for `text/plain`; `should_bind_plain_text()`
  ignores the content type.

**Rich form mapping (`@derive(vein.Form)`).** For duration/time fields, uploaded files in
structs, nested structs, or custom scalar converters, derive `vein.Form` instead of
`http.Query`:

```blood
@derive(vein.Form)
pub struct Signup {
    pub name: str,                                            // required
    pub age: u64 = 18u64,                                     // default kept when absent
    pub tags: Vec<str> = [],                                  // repeated keys
    pub ttl: Option<std.time.Duration> = .None,               // 1h30m, 250ms, ...
    @vein.Form(name: "avatar") pub avatar: Option<vein.FormPart> = .None,
    @vein.Form(nested) pub address: Address = Address { city: "", zip: 0u32 },   // address.city
    @vein.Form(flat) pub extra: Extra = Extra {}              // same namespace as Signup
}

fn signup(mut c: vein.Context) {
    let .Some(s) = c.bind_form_mapped<Signup>() else { return }
    // s.address.city, s.avatar -> FormPart { filename, content_type, data }
}
```

- Sources: `bind_form_mapped` / `should_bind_form_mapped` (urlencoded or multipart text +
  files), `bind_multipart_mapped` / `should_bind_multipart_mapped` (multipart only),
  `bind_query_mapped` / `should_bind_query_mapped`, `bind_uri_mapped` / `should_bind_uri_mapped`,
  `bind_header_mapped` / `should_bind_header_mapped` (headers normalized to snake_case).
- Text scalars decode through `vein.FormValue`: `str`, `bool` (`1/0/t/f/true/false`), `u8`..`u64`,
  `i8`..`i64`, `f32`, `f64`, `std.time.Duration` (Go duration syntax, non-negative),
  `std.time.Timestamp` (RFC 3339), `std.time.Date` (`YYYY-MM-DD`). For your own type implement
  `vein.FormValue` (`fn parse_form_value(raw: str) -> Option<Self>`) — that is the custom
  converter hook. `parse_duration_ns(raw)` exposes the duration parser.
- `Option<T>` is `None` when absent (duplicates fail); `Vec<T>` collects repeated keys;
  `FormPart`, `Option<FormPart>`, `Vec<FormPart>` map uploaded file parts (`filename != ""`);
  nested structs use `<key>.<field>` with `@vein.Form(nested)` or flatten with
  `@vein.Form(flat)`; `@vein.Form(name: "...")` renames a key; `@vein.Form(skip)` skips a
  defaulted field. Missing / duplicate / invalid values answer `400` with
  `{"error":"invalid form body: ..."}`.

**Validation (`@derive(vein.Validate)`).** Validation is a separate derive so plain
`http.Query` / `std.Json` binding keeps working unchanged:

```blood
@derive(std.Json, std.Eq, std.Show, http.Query, vein.Validate)
pub struct NewUser {
    @vein.Validate(required, min_len: 2, max_len: 40) pub name: str,
    @vein.Validate(required, min: 1, max: 120) pub age: u64 = 18u64,
    @vein.Validate(max: 100) pub score: i64 = 0i64,
    @vein.Validate(max_len: 50) pub bio: Option<str> = .None,
    @vein.Validate(required, min_len: 1) pub tags: Vec<str>,
}

fn create_user(mut c: vein.Context) {
    let .Some(user) = c.bind_validated<NewUser>() else { return }   // bind + validate
    c.json(201u16, user)
}
```

- Rules: `required` (non-empty `str` / `Vec`, `Some` for `Option`, non-zero numbers),
  `min` / `max` (numeric range; `0` leaves a bound unset), `min_len` / `max_len` (length of
  `str`, `Vec<T>`, or `Option` of them). Fields without attributes are not checked. Defaults
  declared on the struct are applied by binding before validation runs.
- `c.validate(value)` runs `Validate.validate()` and, when any rule fails, answers `400` with
  `{"error":"validation failed","fields":[{"field":"...","message":"..."}]}`, aborts the chain,
  and returns `false`; valid values return `true` untouched. `c.bind_validated<T>()` does
  `c.bind<T>()` followed by validation (Gin's `Bind` + default validator); `value.validate()`
  returns `Vec<FieldError>` directly (the `FieldError { field, message }` shape).
- The derived trait is `vein.Validate` (`fn validate(value: Self) -> Vec<FieldError>`), and
  custom types can implement `vein.FieldCheck` (`fc_required`, `fc_range`, `fc_len`) to control
  how a field type is checked.

Apps that name `@derive(http.Query)` (or any `http.*` type) need `http` as a direct dependency:

```blood
Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
```

`bind_toml` / `bind_msgpack` use Blood's `pkg/toml` and `pkg/msgpack` (declared as dependencies
of `vein`), and `bind_form_mapped` / validation need no extra dependencies.
