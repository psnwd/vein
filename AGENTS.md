# Notes for coding agents

This repository is the Vein web framework for Blood. Before editing, read:

1. `docs/llm-guide.md` for the mental model and gotchas.
2. `skills/vein/SKILL.md` for the short rules and API map.
3. `TODO_LATER.md` before proposing features that look missing. Many are blocked by Blood or
   `pkg/http` rather than by Vein itself.

## Ground rules

- Public code lives under `core/`, `binding/`, `middleware/`, `render/`, `server/` and
  `websocket/`. Keep the single `vein` namespace.
- Handlers and middleware are plain `fn` values with signature `fn(mut Context)` or
  `fn(mut WsConn)`. Avoid changing that contract.
- `Engine` and `Shutdown` are linear. Every failure path must consume them.
- Tests live in `tests/*_tests.blood` (plus `examples/*/tests.blood`). Live loopback tests use
  `@timeout(ms: 5000)`.
- Write docs and comments in plain, human prose. Do not use em dashes; use commas, colons,
  parentheses or short sentences instead.
- Do not add dependencies or change `package.blood` / `workspace.blood` unless the task needs it.

## Verify changes

Run from this folder:

```sh
blood check
blood test
blood lint
```

For a quicker loop, run a single suite, for example
`blood test tests/binding_codecs_tests.blood --timeout 30`.
