#!/usr/bin/env python3
"""Keep the README test count in sync with the test run.

Usage: update-test-badge.py <passed-count> <README-path>

Updates the shields.io tests badge and the `blood test` command comments.
"""

from __future__ import annotations

import pathlib
import re
import sys


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: update-test-badge.py <passed-count> <README-path>", file=sys.stderr)
        return 2

    try:
        count = int(sys.argv[1])
    except ValueError:
        print(f"update-test-badge: invalid count {sys.argv[1]!r}", file=sys.stderr)
        return 2
    if count < 0:
        print("update-test-badge: count must not be negative", file=sys.stderr)
        return 2

    path = pathlib.Path(sys.argv[2])
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as err:
        print(f"update-test-badge: cannot read {path}: {err}", file=sys.stderr)
        return 1

    updated = re.sub(
        r'(alt=")\d+( tests passing")',
        rf"\g<1>{count}\g<2>",
        text,
    )
    updated = re.sub(
        r'(tests-)\d+(%20passing-)',
        rf"\g<1>{count}\g<2>",
        updated,
    )
    updated = re.sub(
        r"(# )\d+( framework)",
        rf"\g<1>{count}\g<2>",
        updated,
    )

    if updated != text:
        with open(path, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(updated)
        print(f"update-test-badge: README updated to {count} tests")
    else:
        print(f"update-test-badge: README already at {count} tests")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
