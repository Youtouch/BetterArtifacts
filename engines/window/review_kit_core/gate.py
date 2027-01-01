# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Whether what somebody is about to submit was approved: for the folders where ReviewKit/settings.json says "approval".

    python Plugins/BetterArtifacts/Content/Python/review_kit_core/gate.py <the project's folder> [files]

files: paths, --files=<a text file with one path to a line>, or - for the same from another program. Without any it asks Perforce or
Git what is open. It says one line for each file the rule is about, and ends with 1 when one that needs an approval has none. So
Epic's Submit Tool, a build machine or a hook of Git can stand on it, and the editor asks the same before it submits (guard.py).

An approval is for the file as it was looked at. When the file is another one now, it isn't approved. Only "approved with changes" stays
good after one: whoever chose it said that nobody has to show it again.
"""
import hashlib
import locale
import os
import re
import sys

if not __package__:  # run by itself
    sys.path[:0] = [os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
    __package__ = "review_kit_core"

from . import extend, proof, results, rounds as R, studio  # noqa: E402
from .engine import ENGINE  # noqa: E402
from .files import in_any_letters  # noqa: E402

HOW = {"must": "needs an approval", "warn": "should have an approval"}
APART = re.compile(r"/__External(Actors|Objects)__/")  # what stands in a level that is kept in parts: thousands of files with no names


def letters(file):
    """What is in a file, in a few letters. A text is the same with either kind of line end."""
    out, text = hashlib.blake2b(digest_size=12), os.path.splitext(file)[1].lower() not in (".uasset", ".umap")
    with open(file, "rb") as f:
        if text and os.path.getsize(file) < 4000000:
            raw = f.read()
            out.update(raw if b"\0" in raw else raw.replace(b"\r\n", b"\n"))
        else:
            for part in iter(lambda: f.read(1 << 20), b""):
                out.update(part)
    return out.hexdigest()


def short(project, file):
    """The path as the project says it, or None for one that isn't in it. A path of the server (//depot/Game/Content/A.uasset#3) counts by its end."""
    file = re.sub(r"(#\d+|@\d+)?( - .*)?$", "", str(file).strip().strip('"')).replace("\\", "/")
    project = os.path.abspath(project).replace("\\", "/").rstrip("/")
    if file.startswith("//"):
        file = proof.plain_again(file)
    else:
        there = os.path.normpath(file if os.path.isabs(file) else os.path.join(project, file)).replace("\\", "/")
        if os.path.normcase(there).startswith(os.path.normcase(project + "/")):
            if os.path.isabs(file) or os.path.exists(there):
                return there[len(project) + 1:]
        elif os.path.isabs(file):
            return None
    parts = [p for p in file.split("/") if p not in ("", ".", "..")]
    return next(("/".join(parts[n:]) for n in range(len(parts)) if os.path.exists(os.path.join(project, *parts[n:]))), None)


def asset_of(path):
    """How the settings call a file: Content/FX/NS_A.uasset is /Game/FX/NS_A, and the one of a plugin starts with its name."""
    base = os.path.splitext(path)[0]
    if path.startswith("Content/"):
        return "/Game/" + base[8:]
    got = re.match(r"Plugins/(?:.*/)?([^/]+)/Content/(.*)", base)
    return "/%s/%s" % got.groups() if got else "/" + path


def approved(item, path, now):
    """(whether it was approved as it is now, what to say) of one review."""
    item = R.state_of(item["id"], [e for e in item["events"] if e["kind"] != "closed"])
    if item["state"] != "approved":
        return False, item["words"][:1].lower() + item["words"][1:]
    if len(item["own"]) == len(item["answers"]):
        return False, "approved only from the own account of %s" % item["from"]
    handed = item["handed"]["seen"]
    if handed.get(path) == "":
        return False, "approved from pictures of work that wasn't saved yet. Hand it over again"
    others = [who for who, e in item["answers"].items() if e["verdict"] == "approved" and e["seen"].get(path) != now]  # with changes: they said that it needn't be shown again
    if others:
        if handed.get(path) == now and all(item["answers"][w]["seen"] for w in others):
            return False, "%s approved another version than the one that was handed over" % R.and_(others)
        return False, "changed since %s approved it" % R.and_(others) if all(item["answers"][w]["seen"] for w in others) else "approved with an earlier BetterArtifacts, which didn't say for which file. Hand it over again"
    return True, item["words"][:1].lower() + item["words"][1:]


def wanted(path):
    """What the settings say about an approval of this file: "must", "warn" or None."""
    how = None if APART.search("/" + path) or path.startswith("ReviewKit/") else studio.of(asset_of(path), "approval")
    return how if how in HOW else None


def look(project, paths, items, place=None):
    """[{ path, how, ok, words }] of the files that a folder's "approval" is about. paths: as short() gives them. place: the team's folder, where
    the results of builds and tests are too."""
    out = []
    for path in paths:
        how, file = wanted(path), os.path.join(project, *path.split("/"))
        if not how or not os.path.isfile(file):  # one that is being deleted has nothing to look at
            continue
        about = sorted((i for i in items if any(path in e["seen"] for e in i["events"])), key=lambda i: i["last"], reverse=True)
        now = letters(file) if about else ""
        tests = studio.of(asset_of(path), "results") or []
        said = [approved(i, path, now) for i in about]
        ok, words = next((x for x in said if x[0]), said[0] if said else (False, "nobody was asked to review it"))
        lacks = []
        if ok:  # what builds and tests say, and then the studio's own rules
            lacks = results.lacks(results.of(place, path) if place else [], tests, now) if tests else []
            lacks += extend.lacks(asset_of(path), about[next(n for n, x in enumerate(said) if x[0])])
        if lacks:
            ok, words = False, "%s, but %s" % (words, "; ".join(lacks))
        out.append({"path": path, "how": how, "ok": ok, "words": words})
    return out


class _Alone:
    """The project, when no editor is there."""
    extensions = ("ReviewKit/extensions", "Content/Python/review_extensions", "Plugins/**/Content/Python/review_extensions")

    def __init__(self, folder):
        self.folder = folder

    def project(self):
        name = next((f[:-9] for f in sorted(os.listdir(self.folder)) if f.endswith(".uproject")), os.path.basename(self.folder))
        return {"folder": self.folder, "name": name}


def lines(raw):
    """The files that another program wrote down: in UTF-8, as PowerShell does it, or in this computer's own letters. Git puts a name with
    other letters than English ones in quotes, and writes those as numbers."""
    try:
        text = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode(locale.getpreferredencoding(False), "replace")
    plain = lambda m: bytes([int(m[1], 8) & 255]) if len(m[1]) == 3 else {b"t": b"\t", b"n": b"\n"}.get(m[1], m[1])
    return [re.sub(rb"\\([0-7]{3}|.)", plain, x[1:-1].encode("utf-8")).decode("utf-8", "replace") if len(x) > 2 and x[0] == x[-1] == '"' else x for x in text.splitlines()]


def asked(args):
    """(the project's folder, the files that somebody asks about) of what stands after the program's name. No files: None, and why is said."""
    listed = [a[8:] for a in args if a.startswith("--files=")]
    args = [a for a in args if not a.startswith("--files=")]
    if not args or not os.path.isdir(args[0]):
        print(sys.modules["__main__"].__doc__.strip())
        return None, None
    project, files = os.path.abspath(args[0]), [a for a in args[1:] if a != "-"]
    ENGINE.it = _Alone(project)
    for name in listed:
        with open(name, "rb") as f:
            files += lines(f.read())
    if "-" in args[1:]:
        files += lines(sys.stdin.buffer.read())
    if not listed and len(args) == 1:
        got = proof.opened(project, "Git" if proof.ask(["git", "rev-parse", "--show-toplevel"], project) else "Perforce")
        if got is None:
            print("Neither Perforce nor Git answered, so say which files.")
            return None, None
        files = [path for path, _ in got]
    return project, files


def paths_of(project, files):
    return sorted({p for p in (short(project, f) for f in files if f.strip()) if p})


def main(args):
    in_any_letters()
    project, files = asked(args)
    if files is None:
        return 2
    if studio.wrong() and not studio.settings():
        print("NO   %s" % studio.wrong())  # rules that can't be read must not look like none
        return 1
    extend.load()
    if extend.unread_rules():
        print("NO   %s" % extend.unread_rules()[0])
        return 1
    from .team import place
    return say(look(project, paths_of(project, files), R.read_all(place()), place()))


def say(found, more=()):
    """Prints what look() found, and returns what the program ends with. more: what else there is to say."""
    for x in found:
        print("%s %s: %s" % ("ok  " if x["ok"] else "NO  " if x["how"] == "must" else "note", x["path"], x["words"]))
    for x in more:
        print("     %s." % x)
    bad = sum(1 for x in found if not x["ok"] and x["how"] == "must")
    print("%d of %d files %s and %s it." % (bad, len(found), "needs an approval" if bad == 1 else "need an approval", "doesn't have" if bad == 1 else "don't have") if bad else "Nothing here waits for an approval." if not found else "Nothing here lacks an approval.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
