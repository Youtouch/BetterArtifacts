# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The words between the review page and the editor. Nothing from Unreal in here.

The page can't call Python. It writes lines to its console, which Unreal's browser widget hands on, or puts them in its own
address where console lines don't arrive. A long message comes in pieces: "RKW <id> <piece> <pieces> <text>".
"""
import json
from urllib.parse import unquote

MARK = "RKW "
MOST = 64 * 1024 * 1024


class Pieces:
    """Puts the lines back together. take(line) gives a message, or None while there is more to come or the line isn't ours."""

    def __init__(self):
        self.open = {}
        self.last = 0

    def take(self, line):
        if not line.startswith(MARK):
            return None
        parts = line.split(" ", 4)
        try:
            id_, at, of = int(parts[1]), int(parts[2]), int(parts[3])
            text = parts[4]
        except (IndexError, ValueError):
            return None
        if not 0 <= at < of or of > 100000:
            return None
        have = self.open.setdefault(id_, {})
        have[at] = text
        if len(have) < of:
            if len(self.open) > 40 or sum(len(t) for h in self.open.values() for t in h.values()) > MOST:
                self.open.pop(min(self.open))  # a message whose other pieces never came
            return None
        del self.open[id_]
        try:
            out = json.loads("".join(have[i] for i in range(of)))
        except (KeyError, ValueError):
            return None
        return out if isinstance(out, dict) and isinstance(out.get("is"), str) else None


def in_address(url):
    """(number, line) out of an address like file:///…#rkw=12=RKW%201…, or None."""
    _, mark, rest = str(url or "").partition("#rkw=")
    n, eq, line = rest.partition("=")
    if not mark or not eq or not n.isdigit():
        return None
    return int(n), unquote(line)


def call(message):
    """The script that hands a message to the page."""
    text = json.dumps(message).replace("<", "\\u003c")  # json.dumps leaves nothing but ASCII
    return "window.RKLink&&RKLink.got(%s)" % text
