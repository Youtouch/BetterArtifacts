# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Who really sent an answer: what the project's source control says about the file it came in. Plain Python, like rounds.py.

A name in an answer is what somebody typed, and the account beside it is a text in the same file. Who submitted that file is
another matter. A Perforce server only takes a file from an account that signed in, and keeps it with the file: that is proof,
as good as the studio's accounts are. Git takes whatever name the computer was given, so it proves something only where the
commit is signed; without that it is told as what it is. A shared folder has nothing to ask.

An answer's file is written once and never changed after it. So a second person in its history is told too.
"""
import configparser
import io
import marshal
import os
import re
import secrets
import shutil
import subprocess

WAIT = 20.0    # seconds for one question
AT_ONCE = 200  # files in one question


def section(files, name):
    """What the first of these .ini files that has it says in one section, {"key in small letters": "value"}."""
    for file in files:
        ini = configparser.RawConfigParser(strict=False, allow_no_value=True)
        try:
            ini.read(file, "utf-8-sig")
        except (OSError, ValueError, configparser.Error):
            continue
        if ini.has_section(name):
            return {k: (v or "").strip() for k, v in ini.items(name)}
    return {}


def ask(command, folder):
    """What a program answers, or None. It never gets to ask anything back, and shows no window of its own."""
    try:
        got = subprocess.run(command, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=WAIT, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
    return got.stdout


def key(path):
    """The review's folder and the file: the same in a workspace, in the depot and in another stream."""
    return tuple(str(path).replace("\\", "/").split("/")[-2:])


def merged(out, k, name, sure, wrote):
    """Adds one person to what is known of a file. They come newest first."""
    it = out.setdefault(k, {"by": name, "sure": sure, "later": [], "with": "Perforce"})
    if wrote and it["by"] != name:
        it["later"] = [n for n in it["later"] + [it["by"]] if n != name]
        it.update(by=name, sure=sure)


def perforce(files, folder, options=()):
    """options: how to reach the server, as p4 takes them, where its own settings (P4CONFIG, p4 set) don't say it."""
    p4 = shutil.which("p4")
    if not p4:
        return None
    safe = lambda p: os.path.abspath(p).replace("%", "%25").replace("@", "%40").replace("#", "%23").replace("*", "%2A")
    # -i: a file that came from another stream was written there, and only merged here
    raw = ask([p4, "-G", "-d", folder] + list(options) + ["filelog", "-i"] + [safe(f) for f in files], folder)
    if raw is None:
        return None
    text = lambda v: v.decode("utf-8", "replace") if isinstance(v, bytes) else str(v)
    out, wrote, stream = {}, {}, io.BytesIO(raw)
    while True:
        try:
            got = marshal.load(stream)
        except (EOFError, ValueError, TypeError):
            break
        got = {text(k): text(v) for k, v in got.items()} if isinstance(got, dict) else {}
        if got.get("code") == "error" and not re.search(r"no such file|not in client view|not under client|file\(s\) not on client", got.get("data", "")):
            return None  # not signed in, or no server: that says nothing about the files
        n = 0
        while got.get("depotFile") and "user%d" % n in got:
            wrote.setdefault(key(got["depotFile"]), []).append((int(got.get("change%d" % n) or 0), got["user%d" % n], got.get("action%d" % n, "") in ("add", "edit")))
            n += 1
    for k, all_ in wrote.items():
        real = [x for x in all_ if x[2]] or all_
        for _, user, _ in sorted(real, reverse=True):
            merged(out, k, user, True, True)
    return out


def git(files, folder):
    end, cut = secrets.token_hex(9), secrets.token_hex(9)  # between the parts, so that no name can hold one and pass for a signature
    raw = ask(["git", "-c", "core.quotepath=off", "log", "--no-renames", "--diff-filter=AM", "--name-only", "--format=" + end + cut.join(("%G?", "%GS", "%an", "")), "--"] + [os.path.abspath(f) for f in files], folder)
    if raw is None:
        return None
    out = {}
    for commit in raw.decode("utf-8", "replace").split(end)[1:]:
        good, signer, author, names = (commit.split(cut) + [""] * 4)[:4]
        for path in names.split("\n"):
            if path.strip():
                merged(out, key(path.strip()), signer if good == "G" else author, good == "G", True)
    for x in out.values():
        x["with"] = "Git"
    return out


def look(files, folder, kind="", options=()):
    """{ key(file): {"by", "sure", "later", "with"} } for the files that were submitted, or None when there is nobody to ask.

    kind: "Perforce" or "Git", where the engine knows it. Without it, the one that knows the folder."""
    files, out = list(files), {}
    if not files or not os.path.isdir(folder):
        return {} if not files else None
    if not kind:
        kind = "Git" if (ask(["git", "rev-parse", "--is-inside-work-tree"], folder) or b"").strip() == b"true" else "Perforce"
    if not kind.startswith(("Git", "Perforce")):
        return None
    for at in range(0, len(files), AT_ONCE):
        got = git(files[at:at + AT_ONCE], folder) if kind.startswith("Git") else perforce(files[at:at + AT_ONCE], folder, options)
        if got is None:
            return None
        out.update(got)
    return out


def files_of(item, folder):
    """The files that carry a review's last round: the one that handed it over, and the answers."""
    return [os.path.join(folder, item["id"], e["file"]) for e in [item["handed"]] + list(item["answers"].values())]


def of_all(items, folder, kind="", options=()):
    return look([f for i in items if i["answers"] for f in files_of(i, folder)], folder, kind, options)


def told(item, known):
    """What to say about the answers of a review, one sentence for each. known: from look()."""
    if known is None:
        return []
    of = lambda e: known.get((item["id"], e["file"]))
    first, out = of(item["handed"]), []
    for who, e in item["answers"].items():
        it = of(e)
        if not it:
            out.append("%s's answer is not submitted yet." % who)
            continue
        if it["sure"]:
            words = "%s's answer was %s %s" % (who, "submitted to Perforce by" if it["with"] == "Perforce" else "signed in Git by", it["by"])
        else:
            words = "Git has %s's answer from %s, without a signature, so that is only a name" % (who, it["by"])
        if first and first["by"] == it["by"]:
            words += ", who also submitted the review itself"
        if it["later"]:
            words += ". It was changed later by %s" % " and ".join(it["later"])
        out.append(words + ".")
    return out
