# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""An asset's file as it was before: which ones the project's source control has, and one of them again, to lie beside today's.
Plain Python, like proof.py. It only reads: nothing is checked out, and the file in the project stays as it is."""
import datetime
import hashlib
import os
import re
import secrets
import threading

from .files import swap
from .proof import ask, first_line, p4, plain, plain_again

MOST = 30
WAIT = 180.0  # seconds: a file can be hundreds of megabytes
POINTER = b"version https://git-lfs"


def day(seconds):
    """The time as the page takes it, or "" """
    try:
        return datetime.datetime.fromtimestamp(int(seconds), datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (ValueError, TypeError, OverflowError, OSError):
        return ""


def history(file, folder, kind, options=()):
    """[{ id, name, by, when, words }] of what was submitted of this file, newest first. None when there is nobody to ask."""
    if kind.startswith("Git"):
        end, cut = secrets.token_hex(9), secrets.token_hex(9)
        raw = ask(["git", "log", "-n", str(MOST), "--diff-filter=AM", "--no-renames", "--format=" + end + cut.join(("%H", "%h", "%an", "%at", "%s")), "--", os.path.abspath(file)], folder)
        if raw is None:
            return None
        rows = [(x.strip().split(cut) + [""] * 5)[:5] for x in raw.decode("utf-8", "replace").split(end)[1:]]
        return [{"id": i, "name": n, "by": by, "when": day(at), "words": first_line(words)} for i, n, by, at, words in rows if i]
    if not kind.startswith("Perforce"):
        return None
    said, wrong = p4(["filelog", "-i", "-s", "-L", "-m", str(MOST), plain(file)], folder, options)
    if wrong:
        return None
    out, own = [], ""
    for got in said:
        path, n = got.get("depotFile", ""), 0
        own = own or path
        while path and "rev%d" % n in got:
            rev, how = got["rev%d" % n], got.get("action%d" % n, "")
            # What another stream has of it, or what it was called before: only what somebody made there, as the rest is a copy
            if "delete" not in how and how not in ("purge", "archive") and (path == own or how in ("add", "edit")):
                out.append((int(got.get("change%d" % n) or 0), {"id": rev if path == own else "%s#%s" % (path, rev), "name": "#" + rev + ("" if path == own else ", " + elsewhere(path, own)),
                                                                "by": got.get("user%d" % n, ""), "when": day(got.get("time%d" % n)), "words": first_line(got.get("desc%d" % n))}))
            n += 1
    return [x for _, x in sorted(out, key=lambda x: -x[0])][:MOST]


def elsewhere(path, own):
    """How another file of the server is told from this one: by its stream, or by its name where that is another."""
    a, b = plain_again(path).split("/"), plain_again(own).split("/")
    if a[-1] != b[-1]:
        return a[-1].rsplit(".", 1)[0]
    while len(a) > 3 and len(b) > 3 and a[-1] == b[-1]:
        a, b = a[:-1], b[:-1]
    return "/".join(a)


def called(id_):
    """What the file was called then, without its ending, where that can be another name than today's."""
    return plain_again(id_.rsplit("#", 1)[0]).rsplit("/", 1)[-1].rsplit(".", 1)[0] if id_.startswith("//") else ""


def place(asset, id_):
    """(the asset, a few letters) by which the engine says where the earlier file has to lie: with the name that the file had then, as some
    have it inside too."""
    if not id_.startswith("//"):
        return asset, id_[:12]
    at, name = asset.rsplit("/", 1) if "/" in asset else ("", asset)
    return "%s/%s" % (at, name.replace(name.split(".")[0], called(id_))) if name else asset, hashlib.sha256(id_.encode("utf-8")).hexdigest()[:12]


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
            if not re.fullmatch(r"\d+|//[^#\0-\x1f]+#\d+", str(id_)) or "..." in id_ or "*" in id_:
                return "it isn't there"
            _, wrong = p4(["print", "-o", half, id_ if id_.startswith("//") else "%s#%s" % (plain(file), id_)], folder, options, WAIT)
            if wrong or not os.path.exists(half):
                return wrong or "it isn't there any more"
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
