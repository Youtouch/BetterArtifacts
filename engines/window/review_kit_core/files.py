# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Where a review keeps its files, and reading and writing them."""
import json
import os
import re
import sys
import time

from .engine import ENGINE as E


def quiet(f, *args, **kw):
    """f(...), or None where that can't be done: for what is nice to have."""
    try:
        return f(*args, **kw)
    except Exception as error:  # an engine's own errors have no kind in common
        E.log("%s: %s" % (getattr(f, "__name__", f), error))
        return None


def folder(*parts):
    """This computer's own reviews."""
    return os.path.join(E.project()["saved"], "ReviewKit", "window", *parts)


def results_folder():
    """What goes with the project: feedback, pages, and what was handed over."""
    return os.path.join(E.project()["folder"], "ReviewKit")


def in_any_letters():
    """For a program that is run by itself: on Windows, what goes to another program or into a file would be in the letters of one country,
    and a name with any other letter ends the program."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure") and not stream.isatty():
            stream.reconfigure(encoding="utf-8")


def swap(new, path):
    """Puts a file in the place of another. On Windows that is refused while anybody reads the old one: a virus scanner, source control, the
    browser. They are done in a moment, so it is tried again for a third of a second."""
    for left in range(12, -1, -1):
        try:
            return os.replace(new, path)
        except PermissionError:
            if not left or not os.access(path, os.W_OK):
                raise
            time.sleep(0.025)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    part = path + ".part"
    with open(part, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    swap(part, path)


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".part", "wb") as f:
        f.write(data)
    swap(path + ".part", path)


def free_name(path):
    """Where to write this one, which goes with the project: after a submit, source control leaves it read-only. Then it is checked out, and
    where that can't be done the new one is kept beside it under the next number."""
    locked = lambda p: os.path.exists(p) and not os.access(p, os.W_OK)
    if locked(path):
        quiet(E.check_out, [path.replace("\\", "/")])
    at, (name, dot, kind), n, to = os.path.dirname(path), os.path.basename(path).partition("."), 2, path
    while locked(to):
        to, n = os.path.join(at, "%s-%d%s%s" % (name, n, dot, kind)), n + 1
    return to


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            out = json.load(f)
        return out if isinstance(out, dict) else None
    except (OSError, ValueError):
        return None


def file_url(path):
    from urllib.parse import quote
    path = path.replace("\\", "/")
    return ("file:" if path.startswith("//") else "file:///") + quote(path if path.startswith("//") else path.lstrip("/"), safe="/:")  # //server/share too


def safe_name(name, otherwise="review.txt"):
    name = re.sub(r"[^\w.\- ]+", "-", os.path.basename(str(name))).strip(". ")
    return name[:120] or otherwise


def hash_of(data):
    import zlib
    return zlib.crc32(data if isinstance(data, bytes) else str(data).encode("utf-8")) & 0xffffffff
