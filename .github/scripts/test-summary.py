#!/usr/bin/env python3
"""Summarize `blood test --json` output and expose the pass count.

Usage: test-summary.py <json-path>

Writes `passed=<n>` to $GITHUB_OUTPUT when set.
"""

from __future__ import annotations

import json
import os
import pathlib
import sys


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: test-summary.py <json-path>", file=sys.stderr)
        return 2

    try:
        data = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
    except (OSError, ValueError) as err:
        print(f"test-summary: cannot read blood test output: {err}", file=sys.stderr)
        return 1

    passed = int(data.get("passed", 0))
    failed = int(data.get("failed", 0))
    skipped = int(data.get("skipped", 0))
    refused = int(data.get("refused", 0))

    print(f"tests: {passed} passed, {failed} failed, {skipped} skipped, {refused} refused")

    if not data.get("ok") or failed or refused:
        print("test-summary: test run did not pass", file=sys.stderr)
        return 1

    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"passed={passed}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
