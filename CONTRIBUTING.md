# Contributing to Vein

Thanks for helping improve Vein. Please read this guide and our
[Code of Conduct](./CODE_OF_CONDUCT.md) before opening an issue or pull request.

## Ground rules

- Vein is **early pre-alpha**. APIs may change before 1.0, and TLS/cryptography
  are unaudited. Do not claim production readiness.
- Open an issue before starting large API changes, new middleware, or new
  transport features so the design can be discussed first.
- Keep pull requests focused. Separate refactors from behaviour changes.
- Never commit secrets, credentials, or unrelated local changes.
- Security issues belong in [SECURITY.md](./SECURITY.md), not public issues.

## Development setup

Vein is written in [Blood](https://github.com/anomalyco/blood) and built on
`pkg/http`. Read the Blood skill (`skills/blood/SKILL.md` in the Blood
repository) before writing Blood code, and check your toolchain version:

```bash
blood --version
```

See [README.md](./README.md) and [`docs/getting-started.md`](./docs/getting-started.md)
for the workspace layout and dependency setup.

## Checks

Run these before pushing:

```bash
blood check              # typecheck framework and examples
blood test               # framework, example and workspace tests
blood lint               # style and lint advice
```

Targeted micro-benchmarks live in `bench/benchmarks.blood`:

```bash
blood bench -k context
```

## Code and docs expectations

- Follow the existing style: idiomatic Blood, one `vein` namespace, explicit
  `needs`/`provide` effects, explicit failure sets, and no `unsafe` in Vein's own
  code.
- Preserve ownership and alias rules rather than working around them.
- Add or update tests for behaviour changes, including in-memory tests where
  possible.
- Update the matching guide in `docs/` and `llms.txt`/`docs/reference/llm-guide.md` when
  public APIs or behaviour change.
- Keep examples in `examples/` runnable and tested.

## Releases

Releases are created from version tags and take their release notes from
[`CHANGELOG.md`](./CHANGELOG.md).

1. Move the entries for the release from `[Unreleased]` under a version heading in
   `CHANGELOG.md`, for example `## [0.1.0] - 2026-12-26`.
2. Set the matching `version` in `package.blood`.
3. Commit, then tag and push the tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

The release workflow runs `blood pkg fetch`, `blood check` and `blood test`,
extracts the section for the tag from `CHANGELOG.md` with
`.github/scripts/release-notes.py`, and creates or updates the GitHub release
with that section as its notes. A missing or empty section fails the workflow,
so update the changelog before tagging. You can also run the workflow from the
Actions tab with the `tag` input to refresh notes for an existing tag.

## Commits and pull requests

- Use clear commit messages describing the change and why it was made.
- Link related issues and describe verification performed.
- Include notes for any breaking API change or deferred work.
- By contributing, you agree that your contributions are licensed under the
  repository's [MIT License](./LICENSE).
