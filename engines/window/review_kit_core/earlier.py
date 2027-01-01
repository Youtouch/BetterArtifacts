# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""An asset's file as it was before: which ones the project's source control has, and one of them again, to lie beside today's.
Plain Python, like proof.py. It only reads: nothing is checked out, and the file in the project stays as it is."""
import datetime
import os
import secrets
import shutil
import threading

from .files import swap
from .proof import NOTHING, answers, ask, plain

MOST = 30
WAIT = 180.0  # seconds: a file can be hundreds of megabytes
POINTER = b"version https://git-lfs"


def day(seconds):
    """The time as the page takes it, or "" """
    try:
        return datetime.datetime.fromtimestamp(int(seconds), datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (ValueError, TypeError, OverflowError, OSError):
        return ""


def first_line(text):
    return next((" ".join(x.split())[:100] for x in str(text or "").splitlines() if x.strip()), "")


def history(file, folder, kind, options=()):
    """[{ id, name, by, when, words }] of what was submitted of this file, newest first. None when there is nobody to ask."""
    if kind.startswith("Git"):
        end, cut = secrets.token_hex(9), secrets.token_hex(9)
        raw = ask(["git", "log", "-n", str(MOST), "--diff-filter=AM", "--no-renames", "--format=" + end + cut.join(("%H", "%h", "%an", "%at", "%s")), "--", os.path.abspath(file)], folder)
        if raw is None:
            return None
        rows = [(x.strip().split(cut) + [""] * 5)[:5] for x in raw.decode("utf-8", "replace").split(end)[1:]]
        return [{"id": i, "name": n, "by": by, "when": day(at), "words": first_line(words)} for i, n, by, at, words in rows if i]
    p4 = shutil.which("p4") if kind.startswith("Perforce") else None
    raw = p4 and ask([p4, "-G", "-d", folder] + list(options) + ["filelog", "-L", "-m", str(MOST), plain(file)], folder)
    if raw is None:
        return None
    out = []
    for got in answers(raw):
        if got.get("code") == "error":
            if NOTHING.search(got.get("data", "")):
                continue
            return None
        n = 0
        while got.get("depotFile") and "rev%d" % n in got and not out[MOST - 1:]:
            if "delete" not in got.get("action%d" % n, "") and got.get("action%d" % n) not in ("purge", "archive"):
                out.append({"id": got["rev%d" % n], "name": "#" + got["rev%d" % n], "by": got.get("user%d" % n, ""), "when": day(got.get("time%d" % n)), "words": first_line(got.get("desc%d" % n))})
            n += 1
    return out


def fetch(file, id_, to, folder, kind, options=()):
    """Puts the file as it was then into to. Returns what went wrong, or "" """
    os.makedirs(os.path.dirname(to), exist_ok=True)
    half = "%s.%s" % (to, secrets.token_hex(4))
    try:
        if kind.startswith("Git"):
            if not id_ or set(id_) - set("0123456789abcdef"):
                return "it isn't there"
            path = ask(["git", "ls-files", "-z", "--full-name", "--", os.path.abspath(file)], folder)
            path = (path or b"").split(b"\0")[0].decode("utf-8", "replace")
            raw = path and ask(["git", "cat-file", "--filters", "%s:%s" % (id_, path)], folder, WAIT)  # --filters: a file of Git LFS and not the note in its place
            if not raw:
                return "Git doesn't have it on this computer"
            if raw.startswith(POINTER):
                return "it is in Git LFS, and that didn't answer"
            with open(half, "wb") as f:
                f.write(raw)
        else:
            p4 = shutil.which("p4")
            if not p4 or not str(id_).isdigit():
                return "it isn't there"
            raw = ask([p4, "-G", "-d", folder] + list(options) + ["print", "-o", half, "%s#%s" % (plain(file), id_)], folder, WAIT)
            wrong = [x.get("data", "") for x in answers(raw or b"") if x.get("code") == "error"]
            if raw is None or wrong or not os.path.exists(half):
                return first_line(wrong[0] if wrong else "") or "Perforce didn't answer"
            os.chmod(half, 0o644)
        swap(half, to)
        return ""
    except OSError as error:
        return error.strerror or type(error).__name__
    finally:
        if os.path.exists(half):
            os.remove(half)


class Asked:
    """A question to source control. It is asked beside the editor, which goes on: a server can take a while."""

    def __init__(self, f, more=None):
        self.answer, self.done, self.more = None, False, more

        def go():
            try:
                self.answer = f()
            finally:
                self.done = True
        threading.Thread(target=go, name="review-earlier", daemon=True).start()
