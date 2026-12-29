# Cookies and sessions

## Cookies: attributes, signing and sessions

`c.set_cookie` / `c.set_cookie_secure` keep the fixed `HttpOnly; SameSite=Lax; Path=/` shape.
For full control build a `vein.Cookie` and call `c.set_cookie_with` (returns `false` for a
malformed name/value/attribute without touching the response):

```blood
c.set_cookie_with(vein.Cookie {
    name: "pref", value: "dark",
    path: "/app", domain: "example.com",
    max_age_secs: 3600i64,                 // < 0 -> Max-Age=0 + epoch Expires, 0 -> omit
    expires: "Wed, 21 Oct 2026 07:28:00 GMT",
    secure: true, http_only: true, same_site: .Strict, partitioned: true,
})
c.delete_cookie("pref", "/app", "example.com")   // Max-Age=0 + epoch Expires
```

`SameSite` is `.Default` (omit), `.Lax`, `.Strict` or `.None`; `vein.format_cookie(cookie)`
returns the header text for your own use.

**Signed cookies** use a BLAKE3 keyed MAC (constant-time compare) and hex-encode the value so
the cookie stays header-safe: `c.set_cookie_signed(name, value, secret, max_age_secs, secure)`,
`c.set_cookie_signed_with(cookie, secret)` and `c.cookie_signed(name, secret)` (which returns
`None` when the cookie is missing, tampered with, or signed using another secret). Free
functions: `vein.sign_cookie_value(value, secret)`, `vein.verify_cookie_value(signed, secret)`,
`vein.hex_encode(bytes)` / `vein.hex_decode(text)`.

**Key rotation:** `c.set_cookie_signed_ring(name, value, secrets, max_age_secs, secure)` signs
with `secrets[0]`; `c.cookie_signed_ring(name, secrets)` accepts a cookie signed by any secret in
the ring (current first, then previous keys); `vein.verify_cookie_value_ring(signed, secrets)`
is the free function. Rotate by putting the new secret first and keeping old secrets while
existing cookies age out.

**Encrypted (private) cookies** use ChaCha20-Poly1305 with a BLAKE3-derived key:
`c.set_cookie_private(name, value, secret, max_age_secs, secure)` generates a 12-byte nonce
from the engine generator (`Context.random_bytes`, seeded by `Engine.seed_entropy`; the unseeded
fallback still mixes the store counter and request clock sample) and writes hex
`nonce || ciphertext || tag`;
`c.cookie_private(name, secret)` decrypts or returns `None` on tamper/wrong key. Ring versions:
`c.set_cookie_private_ring`, `c.cookie_private_ring`; raw helpers: `vein.seal_cookie_value(value,
secret, nonce12)`, `vein.open_cookie_value(sealed, secret)`. (TLS/crypto are pre-alpha and
unaudited; callers needing their own nonce can pass one to `seal_cookie_value` directly.)
Signed and private cookie `Max-Age` is enforced by the browser only: a captured cookie remains
valid server-side until the app rejects it (for example with an embedded timestamp) or uses
server-side sessions.

**Flash messages** are one-shot notices carried in a cookie across a redirect. Install
`e.flash()` middleware, queue a message with `c.flash(kind, message)` or
`c.flash_redirect(code, location, kind, message)`, and read it on the next request with
`c.has_flash()` / `c.take_flash()`. `take_flash()` returns `Vec<FlashMessage { kind, message }>`
and queues the cookie deletion. The cookie is named `vein_flash`, holds URL-encoded JSON, and is
written with `Path=/`, HttpOnly and SameSite=Lax.

**Sessions** are built in: `e.sessions(opts)` installs middleware (group-scoped like any other
middleware and snapshotted into routes registered after it). A session is a small string map
stored in the engine's shared store under an opaque 32-hex id carried in a cookie; ids come
from `Context.random_bytes` mixed with the cookie secret, so call `Engine.seed_entropy` in
`main` (the `run_exchange*`, `run_tls*` and `run_unix*` serving paths seed automatically) for
CSPRNG-backed ids. With a `secret` the cookie is signed, and tampered / expired / foreign
cookies are ignored. The session table is capped at `vein.SESS_MAX_RECORDS` (4096) records and
evicts the least recently used record when full.

```blood
e.sessions(vein.SessionOptions {
    cookie_name: "app_sid", max_age_secs: 3600u64,
    path: "/", same_site: .Strict, secure: true, secret: "change-me",
    idle_timeout_secs: 1800u64,        // 0 disables idle expiry
})

fn login(mut c: vein.Context) {
    c.session_set("user", "ada")       // creates the session + cookie on demand
    c.session_regenerate()             // new id after login (the old one dies)
    c.string(200u16, "welcome")
}

fn me(mut c: vein.Context) {
    let user: str = c.session_get("user") ?? "anon"
    c.string(200u16, "hello $user")
}

fn logout(mut c: vein.Context) {
    c.session_destroy()                // deletes the data and sends Max-Age=0
}
```

`session_destroy()` marks the session gone immediately: `session_get` returns `None` after it,
and a later `session_set` in the same request starts a new id with an empty record (the old
record is deleted and the old cookie is dead).

Handler API: `session_get(key)`, `session_set(key, value)`, `session_remove(key)`,
`session_clear()`, `session_regenerate()`, `session_destroy()`, `session_id()`,
`session_is_new()`, `session_active()`. Routes without the middleware ignore these calls. The
cookie is emitted only when a session is created or regenerated.
