# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What a build machine or a test says about files, so that a review shows it and an approval can wait for it.

    python Plugins/BetterArtifacts/Content/Python/review_kit_core/results.py <the project's folder> --name="Automation tests"
        --state=passed|failed|running [--words="3 of 412 failed"] [--link=https://build.example.com/812] [files]

files: as for gate.py: paths, --files=<a text file with one path to a line>, or - for the same from another program. Without any it asks
Perforce or Git what is open. The result is for the files as they are on this computer now: one that is changed afterwards has none.

It is written beside the reviews of the team, in _results: with a shared folder ("team" in ReviewKit/settings.json) everybody has it at
once, and otherwise it is submitted like the reviews are. One small file for each asset and name, and a newer result takes its place.
"""
import datetime
import hashlib
import json
import os
import re
import sys

if not __package__:  # run by itself
    sys.path[:0] = [os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
    __package__ = "review_kit_core"

from . import setup as S  # noqa: E402
from .files import in_any_letters, swap  # noqa: E402

STATES = ("passed", "failed", "running")
FOLDER = "_results"  # no review is called that: their names start with a letter or a number


def _text(v, most):
    return " ".join("".join(c if c.isprintable() else " " for c in str(v if v is not None else "")).split())[:most]


def folder_of(place, path):
    return os.path.join(place, FOLDER, hashlib.blake2b(path.casefold().encode("utf-8"), digest_size=10).hexdigest())


def clean(raw):
    if not isinstance(raw, dict) or raw.get("v") != 1 or raw.get("state") not in STATES or not _text(raw.get("name"), 60):
        return None
    link = raw.get("link")
    return {"name": _text(raw["name"], 60), "state": raw["state"], "words": _text(raw.get("words"), 300), "at": _text(raw.get("at"), 40), "file": _text(raw.get("file"), 400), "is": _text(raw.get("is"), 40),
            "link": link if isinstance(link, str) and re.fullmatch(r"https?://[^\s\"'<>\\]{1,900}", link) else ""}


def of(place, path):
    """What was said about one file: [{ name, state, words, link, at, is }]."""
    out, at = [], folder_of(place, path)
    try:
        names = sorted(n for n in os.listdir(at) if n.endswith(".json"))[:40]
    except OSError:
        return []
    for n in names:
        try:
            with open(os.path.join(at, n), encoding="utf-8") as f:
                got = clean(json.load(f))
        except (OSError, ValueError):
            continue
        if got and got["file"].casefold() == path.casefold():
            out.append(got)
    return out


def tell(place, paths, letters, name, state, words="", link=""):
    """Writes a result for these files. letters: what is in one now. Gives back what was written."""
    out, at = [], datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for path in paths:
        got = clean({"v": 1, "name": name, "state": state, "words": words, "link": link, "at": at, "file": path, "is": letters(path)})
        folder = folder_of(place, path)
        os.makedirs(folder, exist_ok=True)
        file = os.path.join(folder, "%s.json" % S.slug(got["name"], 60))
        with open(file + ".part", "w", encoding="utf-8", newline="\n") as f:
            json.dump(dict(got, v=1), f, indent=1, ensure_ascii=False)
        swap(file + ".part", file)
        out.append(file)
    return out


def newest(place, paths):
    """When something was last said about one of these files, for whoever looks now and then."""
    out = 0
    for p in paths:
        try:
            out = max(out, os.stat(folder_of(place, p)).st_mtime_ns)
        except OSError:
            pass
    return out


def words_of(r):
    said = {"passed": "passed", "failed": "failed", "running": "is still running"}[r["state"]]
    return "%s %s%s" % (r["name"], said, " (%s)" % r["words"] if r["words"] and r["state"] != "running" else "")


def lacks(found, wanted, now):
    """What the results that a folder waits for don't say yet about a file as it is now: [text]."""
    out = []
    for name in wanted:
        r = next((r for r in found if r["name"].casefold() == name.casefold()), None)
        if not r or r["is"] != now:
            out.append("%s has no result for this version" % name)
        elif r["state"] != "passed":
            out.append(words_of(r))
    return out


def over(place, files, wanted):
    """What a review says about its files, { path: what is in it }: { bad, warn, good, links: { line: address }, hold: why it can't be approved yet, or "" }.
    wanted(path): the names that its folder waits for."""
    out = {"bad": [], "warn": [], "good": [], "links": {}, "hold": ""}
    for path, now in files.items():
        name, found, waits = os.path.splitext(path)[0].rsplit("/", 1)[-1], of(place, path), wanted(path)
        for r in found:
            if r["is"] != now:
                continue  # it is about another version
            line = "%s: %s" % (name, words_of(r))
            out[{"failed": "bad", "running": "warn", "passed": "good"}[r["state"]]].append(line)
            if r["link"]:
                out["links"][line] = r["link"]
            if r["state"] == "failed" and any(r["name"].casefold() == w.casefold() for w in waits):
                out["hold"] = out["hold"] or line
        known = {r["name"].casefold() for r in found if r["is"] == now}
        out["warn"] += ["%s: %s has no result for this version" % (name, w) for w in waits if w.casefold() not in known]
    return out


def main(args):
    from . import gate
    in_any_letters()
    given = {a[2:].split("=", 1)[0]: a.split("=", 1)[1] for a in args if re.match(r"--(name|state|words|link)=", a)}
    args = [a for a in args if not re.match(r"--(name|state|words|link)=", a)]
    if given.get("state") not in STATES or not _text(given.get("name"), 60) or not [a for a in args if not a.startswith("-")]:
        print(__doc__.strip())
        return 2
    project, files = gate.asked(args)
    if files is None:
        return 2
    paths = [p for p in gate.paths_of(project, files) if os.path.isfile(os.path.join(project, *p.split("/"))) and not p.startswith("ReviewKit/")]
    from .team import place
    tell(place(), paths, lambda p: gate.letters(os.path.join(project, *p.split("/"))), given["name"], given["state"], given.get("words", ""), given.get("link", ""))
    print("%s: %s, for %d file%s." % (_text(given["name"], 60), given["state"], len(paths), "" if len(paths) == 1 else "s"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
