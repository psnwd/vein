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
  request headers into a `Q: http.Query` struct.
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

**NDJSON (JSON Lines).** `c.ndjson(code, items)` writes `Vec<T>` as
`application/x-ndjson; charset=utf-8`, one JSON value per line with a trailing newline.
`c.bind_ndjson<T>()` decodes a body of one JSON value per line (blank lines are skipped); on a
malformed line it answers `400` with `{"error":"invalid JSON Lines body"}` and aborts.
`c.should_bind_ndjson<T>()` returns `Option<Vec<T>>` without touching the response, and
`vein.ndjson_line(value)` encodes a single line for custom streaming producers. NDJSON is not
folded into `c.bind<T>()`, so call it explicitly by name.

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
  `vein.FormValue` (`fn parse_form_value(raw: str) -> Option<Self>`). That is the custom
  converter hook. `parse_duration_ns(raw)` exposes the duration parser.
- `Option<T>` is `None` when absent (duplicates fail); `Vec<T>` collects repeated keys;
  `FormPart`, `Option<FormPart>`, `Vec<FormPart>` map uploaded file parts (`filename != ""`);
  nested structs use `<key>.<field>` with `@vein.Form(nested)` or flatten with
  `@vein.Form(flat)`; `@vein.Form(name: "...")` renames a key; `@vein.Form(skip)` skips a
  defaulted field. Missing / duplicate / invalid values answer `400` with
  `{"error":"invalid form body: ..."}`.
- Container attribute `@vein.Form(rename_all: "...")` on the struct header renames every field
  from `snake_case` to `camelCase`, `snake_case`, `kebab-case` or `PascalCase`; an explicit field
  `name` still wins.
- Field attribute `@vein.Form(collection_format: "...")` on a repeated `Vec<T>` field reads one
  key as several values: `csv` (comma), `ssv` / `space`, `tsv`, `psv` / `pipe`, or `multi`
  (repeated keys, the default).
- Container attribute `@vein.Form(strict)` on the struct header rejects unknown text pairs and
  file keys with `FormError.Unknown` (`unknown form field ...`), and `Form.form_keys()` lists
  every accepted key including nested and flattened prefixes.
- Text transforms: `@vein.Form(trim)`, `@vein.Form(lowercase)` and `@vein.Form(uppercase)` on
  text fields (scalar, `Option<str>` and `Vec<str>`) transform each raw value before parsing; they
  may be combined and are rejected on file and nested fields.
- `c.bind_form_mapped_validated<F>()` binds a rich form and runs `Validate` rules in one call
  (binding errors answer `400`, validation errors answer `400` with the standard
  `validation failed` JSON). The `vein.ValidatedForm<F>` extractor does the same with typed
  rejections: `400 invalid form body` on binding failure and `422` with `fields` on validation
  failure. For plain JSON, `std.Json(rename_all: "...", deny_unknown_fields: true)` container
  attributes are available upstream on the `@derive(std.Json)` struct header.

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
  `str`, `Vec<T>`, or `Option` of them) and `length` (exact length; `0` leaves it unset).
  Fields without attributes are not checked. Defaults declared on the struct are applied by
  binding before validation runs.
- Text rules for `str` and `Option<str>` fields (an absent `Option` passes): `oneof: "a,b,c"`
  (comma-separated allowed values), `email` (RFC-like ASCII local part and dotted domain),
  `url` (`http://` or `https://` plus a host), `http_url` (same plus a dotted domain host),
  `regex: "pattern"` (whole-value match through `pkg/regex`), `prefix: "..."`, `suffix: "..."`,
  and `contains: "..."`.
- Zod-style string format flags, all on `str` / `Option<str>`: `uuid` (RFC 4122 / 9562 version
  1 to 8, variant bits, plus the nil and all-ones special UUIDs), `uuid_version: 4` (a specific
  version; `0` accepts any), `guid` (UUID layout without version checks), `hostname`, `http_url`
  (http or https with a dotted domain host), `ipv4`, `ipv6`, `ip`, `cidrv4`, `cidrv6`, `cidr`,
  `mac` (uniform-case hex pairs, colon by default; `mac_delimiter: "-"` selects another single
  character delimiter), `base64` (padded canonical), `base64url` (unpadded), `hex`, `e164`
  (phone number), `iso_date` (`YYYY-MM-DD` with real calendar days), `iso_time`
  (`HH:MM[:SS[.fraction]]`, no offset), `iso_datetime` (RFC 3339 with `Z` or `+HH:MM` /
  `-HH:MM`; `iso_datetime_local` also accepts a timezone-less local datetime), `credit_card`
  (12 to 19 digits, Luhn checksum), `iban` (mod-97 checksum), `jwt` (three base64url segments),
  `hash: "sha256"` (`md5`, `sha1`, `sha256`, `sha384` or `sha512` hex digest), `emoji` (single
  emoji or emoji sequence), `nanoid` (21 characters), `cuid`, `cuid2`, `ulid`, `currency_code`
  (active ISO 4217 codes), `uppercase`, and `lowercase`.
  `iso_precision` controls time fraction digits for `iso_time` and `iso_datetime`: `-2` default,
  `-1` minutes only, `0` seconds only, `n > 0` exactly `n` fractional digits.
  Additional identifiers: `xid` (20 characters), `ksuid` (27 characters) and `iso_duration`
  (`P3Y6M4DT12H30M5S`, `PT15M`, `P2W`).
  All `min_len` / `max_len` / `length` checks on strings count Unicode code points, not bytes.
  The same pure checks are public functions for direct use: `vein.is_valid_email`,
  `vein.is_valid_uuid`, `vein.is_valid_uuid_version`, `vein.is_valid_guid`,
  `vein.is_valid_hostname`, `vein.is_valid_http_url`, `vein.is_valid_ipv4`,
  `vein.is_valid_ipv6`, `vein.is_valid_ip`, `vein.is_valid_cidrv4`, `vein.is_valid_cidrv6`,
  `vein.is_valid_cidr`, `vein.is_valid_mac`, `vein.is_valid_mac_with`, `vein.is_valid_base64`,
  `vein.is_valid_base64url`, `vein.is_valid_hex`, `vein.is_valid_e164`,
  `vein.is_valid_iso_date`, `vein.is_valid_iso_time`, `vein.is_valid_iso_time_precision`,
  `vein.is_valid_iso_datetime`, `vein.is_valid_iso_datetime_opts`, `vein.is_valid_credit_card`,
  `vein.is_valid_iban`, `vein.is_valid_jwt`, `vein.is_valid_hash`, `vein.is_valid_emoji`,
  `vein.is_valid_nanoid`, `vein.is_valid_cuid`, `vein.is_valid_cuid2`, `vein.is_valid_ulid`,
  `vein.is_valid_currency_code`, `vein.is_valid_xid`, `vein.is_valid_ksuid`,
  `vein.is_valid_iso_duration`, `vein.is_uppercase_text`, and `vein.is_lowercase_text`.
- Numeric rules on integer and float fields (and `Option` of them): `positive`, `nonnegative`,
  `negative`, `nonpositive`, `multiple_of: 5` (exact integer step; `0` leaves it unset), and
  fractional variants `min_f: "0.5"`, `max_f: "2.5"` and `multiple_of_f: "0.25"` (decimal
  strings, inclusive bounds).
- Collection rule `unique` on `Vec<T>` (or `Option<Vec<T>>`) rejects duplicate elements.
- Comparison and composition rules: `eq_field: "other"` and `ne_field: "other"` compare the
  field with another field of the same struct; `nested` validates a struct or `Option` of a
  struct with its own `Validate` impl and prefixes child field names as `field.child` (combine
  with `required` for a required `Option` nested value). `message: "..."` replaces the default
  message for every rule on that field.
- Custom rule: `custom` calls the field type's `vein.FieldRule` implementation
  (`fn fr_check(value: Self) -> bool`); `Option<T>` passes when `.None` and checks `Some` when
  the inner type implements `FieldRule`. Use a small newtype around `str` or an integer for
  arbitrary Zod-style refinements (`password` strength, checksum prefixes, and so on).
- `c.validate(value)` runs `Validate.validate()` and, when any rule fails, answers `400` with
  `{"error":"validation failed","fields":[{"field":"...","message":"..."}]}`, aborts the chain,
  and returns `false`; valid values return `true` untouched. `c.bind_validated<T>()` does
  `c.bind<T>()` followed by validation; `value.validate()`
  returns `Vec<FieldError>` directly (the `FieldError { field, message }` shape).
- The derived trait is `vein.Validate` (`fn validate(value: Self) -> Vec<FieldError>`), and
  custom types can implement `vein.FieldCheck` (`fc_required`, `fc_range`, `fc_len`) to control
  how a field type is checked, `vein.FieldNumber` (`fn_multiple_of`, `fn_sign`) for numeric
  rules, `vein.FieldUnique` (`fu_unique`) for collections and `vein.FieldRule` (`fr_check`) for
  the `custom` attribute. Text rules go through `vein.FieldText` (`ft_oneof`, `ft_email`,
  `ft_url`, `ft_regex`, `ft_prefix`, `ft_suffix`, `ft_contains`, `ft_rule`) when you want them
  on your own string-like type.
- JSON Schema: `vein.json_schema_of<T>()` returns the JSON Schema document generated by
  `@derive(vein.Validate)` for `T` (field types, required keys, lengths, bounds, `oneof` enums,
  `regex` patterns, mapped formats, `uniqueItems`, fractional bounds and nested object fields).
  Field attributes `description: "..."` and `example: "..."` are accepted on `@vein.Validate(...)`
  and emitted as `description` and `example` in the field schema (`example` is encoded according
  to the field type for numbers and booleans, otherwise as a JSON string). They are documentation
  only and do not add validation rules.
  `Engine.schema<T>("Name")` registers it for `Engine.openapi()` (see
  [Serving](serving.md)).
- Error metadata: every `FieldError` carries optional `code` (`"required"`, `"range"`,
  `"length"`, `"oneof"`, `"email"`, `"uuid"` and so on), `expected` (short expectation text) and
  `rule` (bounds, pattern, allowed list or other field name). They default to `None` and are
  omitted from JSON unless the struct header opts in with `@vein.Validate(detailed)`; without
  that attribute the validation JSON stays `{"field":"...","message":"..."}`. Programmatic
  `value.validate()` errors have the metadata with `detailed` only.
- Localized messages: `vein.ValidationMessages` maps rule codes to messages.
  `vein.ValidationMessages.locale("fr" | "es" | "de" | "en")` provides common built-in catalogs;
  `messages.set(code, text)` adds or overrides entries. `c.validate_with_messages(value,
  messages)`, `c.bind_validated_with_messages<T>(messages)` and
  `c.bind_form_mapped_validated_with_messages<F>(messages)` validate and write the translated
  `400` JSON response. Missing codes keep the derived default message.

Apps that name `@derive(http.Query)` (or any `http.*` type) need `http` as a direct dependency:

```blood
Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
```

`bind_toml` / `bind_msgpack` use Blood's `pkg/toml` and `pkg/msgpack` (declared as dependencies
of `vein`), and `bind_form_mapped` / validation need no extra dependencies.
