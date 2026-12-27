# Templates and structured renderers

## HTML templates

`e.template(name, html)` registers a template string (stored as route config, snapshotted per
route like `set_config`). `c.render_html(code, name, vars)` renders it with
`text/html; charset=utf-8` from a `Map<str, str>`; `c.render_template(code, name, data)` renders
from a rich `TemplateData` context. A missing template answers `500` `template not found: <name>`;
a parse/render error answers `500` `template error in <name>`.

| Tag | Meaning |
|---|---|
| `{{ key }}` | HTML-escaped value; dotted paths (`{{ user.name }}`) work; missing -> empty |
| `{{{ key }}}` | raw, unescaped value (trusted HTML) |
| `{{#if key}}...{{else}}...{{/if}}` | truthy branch (`false`, `0`, empty string/list/map are false); `{{else}}` optional |
| `{{#unless key}}...{{/unless}}` | inverted conditional |
| `{{#each items}}...{{/each}}` | iterate a list; `{{this}}`, item fields, `{{@index}}`, `{{@first}}`, `{{@last}}`; outer variables stay visible |
| `{{#with user}}...{{/with}}` | push one value (dotted paths and filters allowed) as the innermost scope; skipped when it resolves to nothing |
| `{{> name}}` | include another registered template with the current context (a missing partial is a render error) |
| `{{#macro name}}...{{/macro}}` | define a reusable macro; the definition renders nothing where it appears |
| `{{@name key=value ...}}` | call a macro in a fresh innermost scope with the given arguments (a missing macro is a render error) |
| `{{! comment }}` | ignored |

Expressions in `{{ ... }}`, `{{{ ... }}}`, `{{#if}}`, `{{#unless}}`, `{{#each}}` and
`{{#with}}` may be piped through filters: `{{ name | trim | upper }}`. Built-in filters are
`upper`, `lower`, `trim`, `length` (strings count Unicode code points), `default:"fallback"`
(missing or empty value), `join:", "` (lists), `reverse` (lists and strings) and
`date:"%Y-%m-%d %H:%M"` (parses an RFC 3339 timestamp and formats it in UTC; the default format
is `%Y-%m-%d`, and text that is not a timestamp passes through unchanged).

Custom filters are plain `fn(str, str) -> str` functions registered with
`e.template_filter("name", filter_fn)`. The function receives the value text and the optional
argument written after `:` (an empty string when no argument was given):

```blood
fn exclaim(value: str, suffix: str) -> str {
    "${value}${suffix}"
}

e.template_filter("exclaim", exclaim)
e.template("hello", "{{ name | exclaim:\"!!\" }}")
```

Filter names are ASCII-lowercased, and a custom filter replaces a built-in with the same name.

Macros take their arguments from the call site: quoted values (`kind="warn"`) are literal
strings, while unquoted values (`label=title`) are evaluated as expressions, including dotted
paths and filters. Arguments shadow outer variables inside the macro body, and macros defined in
an included partial are merged into the including template:

```blood
{{#macro badge}}[{{kind | default:"info"}}:{{label}}]{{/macro}}
{{@badge kind="warn" label=title}}
```

Layouts with `Engine.template_layout` plus partials (`{{> name}}`) provide template
inheritance; the layout receives the rendered page as `{{{ body }}}`.

```blood
let data = vein.TemplateData.new()
data.text("title", "Todos")
data.list("todos", [
    vein.TemplateValue.object([("title", "Ship it"), ("done", "false")]),
    vein.TemplateValue.object([("title", "Write docs"), ("done", "true")]),
])
c.render_template(200u16, "todos", data)
```

`TemplateData` is an ordered map of names to `TemplateValue` (`Null`, `Str`, `Bool`, `Num`,
`List`, `Map`); setters: `text`, `number`, `flag`, `list`, `rows`, `set`; constructors:
`TemplateData.new()`, `TemplateData.from_map(vars)`, `TemplateValue.object(pairs)`,
`TemplateValue.strings(items)`. Re-assigning a key with a value of the same kind replaces it;
assigning a different kind to the same key (for example `data.text("error", "msg")` then
`data.flag("error", true)`) is recorded as a conflict (`data.conflicts()` lists the keys) and
`c.render_template` answers `500` `template error: conflicting template data for variable
'error' ...` instead of silently rendering the wrong branch. Plain `c.render_html(200u16, "index",
vars)` keeps working for flat string maps.

**Layouts:** `e.template_layout(name, layout)` renders `name`, places its output in `body`, and
renders `layout` with the same data (use `{{{ body }}}` in the layout); layouts can nest.

**Loading from disk** (`provide { std.sys.Host }` in `main`):

```blood
e.load_templates("templates")              // recursive; .html / .htm / .tmpl
e.load_template_glob("templates/*.html")   // one directory, * and ? wildcards
e.load_template_glob("templates/**/*.html")// recursive
e.template_layout("index", "base")
```

Template names are relative paths minus the extension (`templates/pages/about.html` ->
`pages/about`), so `{{> partials/nav}}` resolves naturally. `e.reload_templates()` re-reads
files into the engine config; `e.enable_template_reload(true)` makes the `VeinApp` /
`VeinExchange` layers re-read file-backed templates at the start of every request (development
auto-reload; call it before registering routes). `vein.html_escape(text)` is exposed for your
own rendering.

## Structured renderers

Typed values (`@derive(std.Json)`) can be rendered in other formats:

| Method | Content-Type | Shape |
|---|---|---|
| `c.xml_value(code, "root", value)` | `application/xml; charset=utf-8` | object fields -> elements, arrays -> repeated `<item>`, `null` -> empty element; escaped |
| `c.yaml_value(code, value)` | `application/x-yaml; charset=utf-8` | block-style YAML; nested maps/lists, JSON-printable scalars |
| `c.toml(code, value)` | `application/toml; charset=utf-8` | top-level keys, nested `[table]` sections, arrays of objects -> `[[table]]` |
| `c.csv(code, value)` | `text/csv; charset=utf-8` | array of objects -> header + rows (or array of arrays -> raw rows), RFC 4180 quoting, CRLF |
| `c.msgpack(code, value)` | `application/msgpack` | MessagePack binary (ints, floats, strings, arrays, maps) |
| `c.protobuf(code, bytes)` | `application/x-protobuf` | pre-encoded protobuf bytes (`pkg/proto` codecs); no schema-less struct serializer |

`c.xml(code, text)` / `c.yaml(code, text)` remain the raw-text helpers. Format conversion goes
through the same JSON value tree used by XML/YAML binding: `vein.xml_to_json(xml)` and
`vein.yaml_to_json(yaml)` parse into JSON text (`None` for malformed input). XML conventions:
attributes and child elements become fields, a wrapper whose children all share one tag name is
a list, scalar text is coerced to number/boolean when it matches JSON grammar, and the root
element name is dropped. YAML covers block mappings/sequences, flow `[]`/`{}` collections,
quoted and plain scalars, comments and `---`/`...` markers (not anchors, tags or multi-line
block scalars). CSV rendering expects an array of objects (or arrays) at the top level, and
TOML expects an object.
