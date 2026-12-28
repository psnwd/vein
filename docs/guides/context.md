# Context, state and binding basics

Handlers and middleware have the type `fn(mut Context) -> ()`, top-level functions taking the
context by `mut` borrow:

```blood
@derive(std.Json, std.Eq, std.Show)
struct User { id: str, name: str }

fn get_user(mut c: vein.Context) {
    let name: str = c.query_or("name", "anon")
    c.json(200u16, User { id: c.param("id"), name })
}
```

## Request accessors

| Method | Returns |
|---|---|
| `c.method_name()` | `"GET"`, `"POST"`, ... |
| `c.full_path()` | request path without the query |
| `c.route_pattern()` | matched pattern (`"/users/:id"`) or `""` |
| `c.param(name)` / `c.param_opt(name)` | decoded route parameter; `""` / `None` when absent |
| `c.query(key)` / `c.query_or(key, fallback)` | first query value; `None` / fallback when absent |
| `c.query_array(key)` / `c.has_query(key)` | all values for a key; presence check |
| `c.header(name)` / `c.get_header(name)` | header value; `None` / `""` when absent |
| `c.content_type()` | `Content-Type` header or `""` |
| `c.client_ip()` | first `X-Forwarded-For` entry, else `X-Real-IP`, else `""` |
| `c.raw_data()` / `c.body_str()` | raw body bytes / UTF-8 body text (`""` if not UTF-8) |
| `c.cookie(name)` | cookie value or `None` |
| `c.post_form(key)` / `c.post_form_or(key, fallback)` / `c.post_form_array(key)` | `application/x-www-form-urlencoded` body fields |

## Response helpers

| Method | Effect |
|---|---|
| `c.status(code)` | set status |
| `c.string(code, text)` | `text/plain; charset=utf-8` |
| `c.html(code, html)` | `text/html; charset=utf-8` |
| `c.json(code, value)` / `c.json_ok(value)` | JSON via `std.Json` (`application/json; charset=utf-8`) |
| `c.json_pretty(code, value)` | 2-space indented JSON |
| `c.json_ascii(code, value)` | JSON with every non-ASCII character as `\uXXXX` |
| `c.json_secure(code, value)` | `while(1);` followed by JSON |
| `c.jsonp(code, callback, value)` | `callback(json);` as `application/javascript`; invalid callbacks answer `400` |
| `c.xml(code, text)` / `c.yaml(code, text)` | raw body with `application/xml` / `application/x-yaml` content types |
| `c.render_html(code, name, vars)` | registered HTML template (see below) with `{{ key }}` substitution |
| `c.data(code, content_type, bytes)` | raw bytes with the given content type |
| `c.redirect(code, location)` | status + `Location` header |
| `c.no_content()` | `204` with empty body |
| `c.header_set(name, value)` | set/replace response header |
| `c.header_add(name, value)` | append response header (for repeated `Set-Cookie`) |
| `c.set_cookie(name, value, max_age_secs)` | `Set-Cookie: HttpOnly; SameSite=Lax; Path=/` (`0` max-age = session) |
| `c.set_cookie_secure(name, value, max_age_secs, secure)` | same, with `Secure` when `secure` |
| `c.abort_with_status(code)` | set status, clear the body/content type, and stop the chain |
| `c.abort_with_json(code, value)` | JSON response and stop the chain |
| `c.abort_with_error(code, msg)` | status + recorded error + stop the chain |
| `c.file(path)` | queue serving a file from disk; remaining handlers skipped |
| `c.file_attachment(path, filename)` | like `c.file` with `Content-Disposition: attachment; filename="..."` |

## Middleware flow

```blood
fn stamp(mut c: vein.Context) {
    c.log("before")
    c.next()                      // run the rest of the chain
    c.header_set("X-Done", "1")   // runs on the way back out
}

fn require_token(mut c: vein.Context) {
    if c.query_or("token", "") == "letmein" {
        c.set("user", "admin")    // visible to later handlers in this request
        c.next()
    } else {
        c.abort_with_json(401u16, ErrorBody { error: "unauthorized" })
    }
}

fn me(mut c: vein.Context) {
    c.string(200u16, c.must_get("user"))   // "admin"
}
```

- `c.next()` runs the remaining handlers; code after it runs when they finish.
- `c.abort()` stops the chain; `c.is_aborted()` reports it. `abort` does not return from the
  current handler, so return (or branch) as usual and avoid overwriting your response.
- `c.set(key, value)` / `c.get(key)` / `c.must_get(key)` store per-request string keys;
  `c.set_u64(key, n)` / `c.get_u64(key)` are decimal-text convenience wrappers.
- `c.log(line)` queues a line that the layer writes to stderr after the chain finishes.
- `c.error(msg)` / `c.errors()` / `c.error_count()` record per-request errors for this request.

## Config

`e.set_config(key, value)` stores a string on the engine. Each route captures a snapshot of the
config map when it is registered, so a group can override values for its own routes; the
previous map is restored when the group block exits. Read it with `c.config(key)` and
`Engine.config(e, key)`. Typed readers return `Option` and `None` for missing or malformed
values: `c.config_u64`, `c.config_i64`, `c.config_f64`, `c.config_bool` (booleans accept
`1/0`, `true/false`, `yes/no`, `on/off`, ASCII case-insensitive), plus `Engine.config_u64` and
`Engine.config_bool`. Response helpers `c.cache_control(value)`, `c.csp_nonce()`,
`c.csp_nonce_attr()` and `c.set_etag(etag)` cover common header and CSP nonce needs.

## Shared state

`c.store_set(key, value)`, `c.store_get<T>(key)`, `c.store_get_many<T>(keys)`,
`c.store_get_many_raw(keys)`, `c.store_get_or<T>(key, move fallback)`, `c.store_delete(key)`,
and `c.store_has(key)` read and write values in an engine-wide store shared by every route and
request. `store_get_many` reads several keys under one store lock per small batch and decodes
them outside the lock, so batch lookups in list/filter/export handlers cause much less lock
contention across multi-threaded shards; `store_get_many_raw` returns the stored text without
decoding. For concurrent shard-safe counters and id lists use the atomic helpers
`c.store_incr_u64(key, delta)` and `c.store_push_u64(key, value)` (read-modify-write under one
store lock). For general JSON values use `c.store_update(key, move fallback, change)`: it reads,
runs `change(mut value)` and writes back under one store lock, returning the updated value. Keep
the callback quick and do not call other `Context` store helpers from it (the store mutex is not
reentrant). `c.store_set_raw(key, text)` / `c.store_get_raw(key)` store opaque text without
JSON encoding/decoding, and `e.manage_raw(key, text)` seeds raw slots at setup time.
`c.write_store_prefixed(key, prefix, code, content_type)` serves the text after `prefix` straight
from a store slot (one copy, no intermediate owned string) for versioned cached bodies;
`c.write_text(code, content_type, text)` replies with an explicit content type. Any
`@derive(std.Json)` type works:

```blood
@derive(std.Json, std.Eq, std.Show)
pub struct Todo { pub id: u64, pub title: str }

@derive(std.Json, std.Eq, std.Show)
pub struct TodoList { pub items: Vec<Todo> }

fn create_todo(mut c: vein.Context) {
    let .Some(input) = c.bind_json<NewTodo>() else { return }   // 400 + abort on bad JSON
    let id: u64 = c.store_incr_u64("todo_seq", 1u64)
    let todo: Todo = Todo { id, title: input.title.clone() }
    let item: Todo = todo.clone()
    let _ = c.store_update("todos", move TodoList { items: [] }, |mut list: TodoList| -> () {
        list.items.push(item.clone())
    })
    c.json(201u16, todo)
}
```

The store lives as long as the serve call (or the `VeinApp` provide block in tests). It is
protected by a mutex for the shareable `http.App` contract. On a single-reactor server the
`pkg/http` reactor invokes handler chains synchronously, so read-modify-write sequences inside
one handler are not interleaved; under `run_exchange_threads*` every shard shares the store and
handlers run concurrently, so individual `store_get`/`store_set` calls are atomic but a
read-modify-write spanning two calls can lose updates. Use `store_update`, `store_incr_u64` or
`store_push_u64` for any read-modify-write that must be atomic across shards. Batch reads
with `store_get_many` to reduce lock traffic. A snapshot file extends persistence across restarts
(below).

**Keys, counts and eviction:** `c.store_keys()` lists every key, `c.store_count()` returns the
slot count, `c.store_clear_prefix(prefix)` deletes every key starting with `prefix` (for example
`c.store_clear_prefix("session/")`), and `c.store_clear_all()` empties the store. Owner-side
equivalents: `Engine.store_keys`, `Engine.store_count`, `Engine.store_clear`.

**Persistence across restarts:** `e.set_store_file(path)` makes the serving layer
(`VeinApp` / `VeinExchange`) load the JSON snapshot at `path` when it starts and flush the store
back with `std.sys.Fs.write_atomic` when it stops. `e.set_store_autosave(true)` additionally
writes the snapshot after each request whose handler chain dirtied the store (durable state while
the server is still running; leave it off for read-heavy servers that only need shutdown
persistence). `e.store_file()` / `e.store_autosave()` read the settings back.

**Snapshots in memory:** `Engine.store_snapshot_json(e)` returns
`{"entries":[{"key":"...","value":"..."}]}` (values are the stored JSON text) and
`Engine.store_restore_json(e, text)` replaces the store with such a snapshot, returning `false`
(and leaving the store unchanged) when the text is invalid. Both work before `run*` consumes the
engine and are handy for seeding, backups and tests.

```blood
let e = vein.new()
if std.sys.Env.var("APP_STATE_FILE") is .Some(path) {
    e.set_store_file(path)
    e.set_store_autosave(true)
}
```

**Conditional requests and idempotency:** `vein.etag_quote("t-1-v2")` produces a quoted tag for
`ETag`; `c.set_etag(etag)` sets the header; `c.if_none_match(etag)` handles comma lists, weak
`W/` tags and `*`; `c.send_not_modified(etag)` writes `304` with an empty body and aborts the
chain; `c.if_match(etag)` returns `false` for stale `If-Match` values (answer `412` yourself, for
example with `c.json_text(412u16, body)`). `c.idempotency_key()` reads a 1..255-byte
`Idempotency-Key` header. `c.idempotency_claim(key, ttl_secs, pending_secs)` atomically checks
for a saved response or in-flight claim and writes a pending marker under one store lock,
returning `vein.IdemClaim`: `Fresh` (marker written, run the handler), `Replayed` (saved response
written with `Idempotent-Replayed: true` and chain aborted) or `InFlight` (`409` with
`Retry-After` written and chain aborted). Call `c.idempotency_save(key, status, json_body)` on
success (it replaces the marker and clears pending), or `c.idempotency_release(key)` when the
handler failed before doing any work. The marker expires after `pending_secs` (`0` uses 300 s) so
a crashed handler does not lock the key forever. Set it longer than the handler's longest
timeout, because an expired claim lets a retry run the handler again. `release` only removes the
claim made by the current request; if the outcome is unknown (for example a payment
gateway timeout), do not release it, reconcile with the provider first. The read-only
`c.idempotency_replay(key, ttl_secs)` helper remains for compatibility but is not safe for
concurrent duplicates. Records live in the engine store under `v.idem.<key>`, so they share the
store's persistence. This coordinates one process/store; multiple replicas need the claim in a
shared database with a unique constraint. `c.json_text(code, json)` writes a status with
`Content-Type: application/json; charset=utf-8` and an already-encoded body verbatim (use it for
stored/replayed bodies).

```blood
fn get_project(mut c: vein.Context) {
    let etag: str = vein.etag_quote("p-1-v2")
    c.set_etag(etag.clone())
    if c.if_none_match(etag.clone()) {
        c.send_not_modified(etag)
        return
    }
    c.json(200u16, project)
}

fn create_order(mut c: vein.Context) {
    let key: Option<str> = c.idempotency_key()
    if key is .Some(k) {
        let claim: vein.IdemClaim = c.idempotency_claim(k, 86_400u64, 300u64)
        if claim is .Replayed { return }
        if claim is .InFlight { return }
    }
    // ... create the order, encode the response body ...
    if key is .Some(k) { c.idempotency_save(k, 201u16, body.clone()) }
    c.json_text(201u16, body)
}
```

Call `idempotency_claim` once per request; `Replayed` and `InFlight` have already written the
response and aborted the chain. If the handler failed cleanly before side effects, call
`c.idempotency_release(k)`; leave the marker alone when the outcome is unknown.

**Handler randomness:** handlers cannot call `std.sys.Random` directly, so
vein exposes an engine-wide generator seeded from it. Call `e.seed_entropy()` once in `main`
inside the `provide { std.sys.Host }` block (it draws 32 bytes from `std.sys.Random`), then
`c.random_bytes(n)` / `c.random_hex(bytes)` / `c.random_u64()` work from any plain handler. The
generator is BLAKE3 in counter mode over the seed, the request clock sample and a store counter,
so values are unique per call and unpredictable once seeded (use it for salts, refresh tokens and
ids). `e.set_entropy_seed(text)` sets a fixed seed for deterministic tests.

**Cron jobs:** `e.cron(expr, name, handler)` registers a 5-field POSIX cron expression
(`minute hour day-of-month month day-of-week`, or an `@`-preset: `@yearly`, `@annually`,
`@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly`; lists, ranges, steps, month/weekday
names are supported by `pkg/schedule`) evaluated in **UTC**. `handler` is
`fn(mut vein.CronTask) -> ()`; `CronTask` gives the job's `name()`, `expr()`, `fired_at_ms()` /
`fired_at_unix()` and handler-safe runtime bridges: `store_get` / `store_set` / `store_get_or` /
`store_delete` / `store_has` / `store_keys`, `enqueue_job(kind, payload)` / `job_count()`,
`publish_event(topic, event, data)` (delivered to SSE subscribers by `VeinExchange`), and
`ws_broadcast(topic, text)`. Registration returns `Result<(), str>`: an invalid expression
answers `.Err("invalid cron expression ...")` and leaves the engine unchanged. `e.cron_job(expr,
kind, payload)` is a convenience that enqueues a job on the engine job queue whenever the
schedule is due (no callback needed).

```blood
fn daily_cleanup(mut t: vein.CronTask) {
    t.store_set("cron.last_cleanup", t.fired_at_unix())
    let _ = t.enqueue_job("cleanup.expired", "{}")        // slow work runs in the job worker
    t.publish_event("system", "maintenance.started", "daily")
}

if e.cron("0 3 * * *", "daily-cleanup", daily_cleanup) is .Err(msg) {
    // invalid APP_CRON_EXPR etc.
}
let _ = e.cron_job("*/15 * * * *", "reports.refresh", "{}")
```

- **Automatic firing:** `Engine.run`, `run_on_signals*`, `run_exchange*` check due cron jobs on
  every reactor turn and cap their wait timer at the earliest next cron fire, so jobs run even
  while the server is idle. `VeinExchange` flushes events queued by `publish_event` through its
  `http.SseHub` (honouring `set_sse_replay`); `VeinApp` drops cron events/broadcasts (no
  transport). Callbacks run synchronously on the serving loop thread: keep them fast, and enqueue
  a job for I/O or other `needs` work (the tick hook / forked worker drains it with host services
  in scope).
- **Semantics:** UTC only (no DST/timezone database). The first tick only computes each job's
  next fire time strictly after `now`, so a freshly started `* * * * *` job fires at the next
  minute boundary. A due job fires at most once per tick; missed occurrences after a stall are
  coalesced into one run and the next fire is computed after the current time. A job with no
  future occurrence in the representable range stops firing (`next_ms` stays `None`).
- **Introspection and manual ticks:** `Engine.cron_count(e)`, `Engine.cron_list(e)` ->
  `Vec<CronInfo>` (`name`, `expr`, `kind`, `next_ms: Option<u64>`), `Engine.cron_next_ms(e)`,
  `Engine.cron_clear(mut e)`. `Engine.cron_tick(e, now_ms)` runs due jobs deterministically (tests
  call it before handing `e` to a layer); `Engine.take_cron_events(e)` and
  `Engine.take_ws_broadcasts(e)` drain what callbacks queued. The serving loops use the
  `CronControl` layer service (`tick(now_ms)`, `next_ms()`), which `VeinApp` and `VeinExchange`
  provide automatically.

**Background jobs:** `let jobs = e.job_queue()` (before `run*` consumes the engine) returns a
`JobQueue` handle. Handlers call `c.enqueue_job(kind, payload)` (payload is opaque text, often
JSON) and read `c.job_count()`; owner-side code (typically the `on_tick` hook or a forked task in
`main`, where host services like `std.sys.Fs`, `sql.Db` or `http.Client` are in scope) drains
the queue with `vein.JobQueue.pop(jobs)` -> `Option<Job>` (`id`, `kind`, `payload`, `created_at`,
`attempts`), `vein.JobQueue.retry(jobs, job)` (re-queues with `attempts + 1`) and
`vein.JobQueue.len(jobs)`, plus `JobQueue.push(jobs, kind, payload, now_unix)` /
`JobQueue.clear(jobs)`; release the handle with `vein.JobQueue.release(move jobs)` when done.
Each pending job sits in its own store slot (`v.jobs.j.<seq>`), so enqueue/pop are O(1) and jobs
persist with `Engine.set_store_file`.

```blood
let jobs: vein.JobQueue = e.job_queue()
let job_log: str = std.sys.Env.var("APP_JOB_LOG") ?? ""
let run: Result<(), vein.Error> = try vein.run_exchange_with(move e, addr, |_ms: u64| -> http.TickAction {
    match vein.JobQueue.pop(jobs) {
        .Some(job) => match try std.sys.Fs.write_atomic(job_log.clone(), std.bytes.of_str("${job.kind}\n").view_of()) {
            .Ok(_) => {},
            .Err(_) => vein.JobQueue.retry(jobs, job),
        },
        .None => {},
    }
    http.TickAction.Continue
})
vein.JobQueue.release(move jobs)
```

**Typed state:** `e.manage(key, value)`, `e.managed<T>(key)`, `e.manage_raw(key, text)`,
`c.managed<T>(key)` and `c.set_managed(key, value)` are wrappers over the same engine store, so
app setup can seed typed JSON or opaque raw text without a `Context`:

```blood
e.manage("settings", Settings { page_size: 20u64 })
// handler:
if c.managed<Settings>("settings") is .Some(s) { c.status(s.page_size.to_u16()) }
```

**Typed request extensions:** `c.set_extension(key, value)` stores a typed value for later
handlers/middleware of the same request (JSON-encoded, separate namespace from string
`c.set` keys); read it with `c.extension<T>(key)` (`Option<T>`) or test
`c.has_extension(key)`; `c.remove_extension(key)` clears it. Middleware can attach a typed
`User` and handlers read `c.extension<User>("user")`.
