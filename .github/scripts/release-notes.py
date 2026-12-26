#!/usr/bin/env python3
"""Print the CHANGELOG.md section that belongs to a release tag.

Usage: release-notes.py <tag> <changelog-path>

A tag such as v0.1.0 matches a heading such as:

    ## [0.1.0] - 2026-12-26
"""

from __future__ import annotations

import pathlib
import re
import sys


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: release-notes.py <tag> <changelog-path>", file=sys.stderr)
        return 2

    tag = sys.argv[1].strip()
    if not tag:
        print("changelog: empty tag", file=sys.stderr)
        return 2
    version = tag[1:] if tag.startswith("v") else tag
    path = pathlib.Path(sys.argv[2])

    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError as err:
        print(f"changelog: cannot read {path}: {err}", file=sys.stderr)
        return 1

    heading = re.compile(
        r"^##\s+\[?(v?" + re.escape(version) + r")\]?(?:\s+-\s+.*)?\s*$"
    )

    start = None
    end = len(lines)
    for index, line in enumerate(lines):
        if start is None:
            if heading.match(line):
                start = index
        elif line.startswith("## "):
            end = index
            break

    if start is None:
        print(
            f"changelog: no section for {tag}; expected "
            f"'## [{version}] - YYYY-MM-DD' in {path}",
            file=sys.stderr,
        )
        return 1

    body = lines[start + 1 : end]
    while body and not body[0].strip():
        body.pop(0)
    while body and not body[-1].strip():
        body.pop()

    if not body:
        print(f"changelog: section for {tag} is empty in {path}", file=sys.stderr)
        return 1

    print("\n".join(body))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
