# Security Policy

## Supported versions

Vein is **early pre-alpha** software. APIs may change before 1.0, and its TLS
and cryptography dependencies are unaudited. Do not ship Vein in production
yet. Security fixes are made on the `main` branch; no older release line is
currently maintained.

## Reporting a vulnerability

Please **do not** open a public issue, discussion, or pull request for a
security problem.

Report it privately through GitHub's private vulnerability reporting:

- Framework repository: <https://github.com/psnwd/vein/security/advisories/new>

If private reporting is unavailable, contact [@psnwd](https://github.com/psnwd)
privately through GitHub.

Please include:

- A short summary of the issue and its impact
- Affected file, function, route, or commit
- Steps to reproduce or a minimal proof of concept
- Relevant toolchain/version information and logs (redact secrets)

We aim to acknowledge reports within a few business days and will keep you
updated as we investigate and prepare a fix. Please give us a reasonable chance
to resolve the issue before public disclosure.

## Scope

In scope for this repository:

- Vein's router, context, binding/validation, middleware, renderers, server,
  streaming/SSE/WebSocket/proxy layers, and test helpers
- Request smuggling, header injection, path traversal, open redirects, unsafe
  defaults, authentication/session/cookie/CSRF mistakes, and denial-of-service
  bugs caused by unbounded input handling
- Memory-safety, `unsafe`-related, TLS, or HTTP/2 issues in Vein's own code
- Supply-chain or dependency concerns affecting Vein

Out of scope:

- Volumetric or denial-of-service testing against live deployments
- Attacks against GitHub or other third-party services
- Social engineering and physical attacks
- Issues that require an already-compromised host or modified dependencies

## Safe harbor

We support good-faith security research that avoids privacy violations, data
destruction, service disruption, and testing against other users' systems or
data. If you are unsure whether a test is safe, ask first.

## Related

- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Contributing](./CONTRIBUTING.md)
- [License](./LICENSE)
