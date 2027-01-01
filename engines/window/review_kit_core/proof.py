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
import locale
import marshal
import os
import re
import secrets
import shutil
import subprocess

WAIT = 20.0    # seconds for one question
AT_ONCE = 200  # files in one question
LETTERS = 6000  # and letters of their names: Windows starts no program with more than 32,767, and no script, as some studios put before p4, with more than 8,191
USUAL = ("/usr/local/bin", "/opt/homebrew/bin")  # where a Mac has its programs, which one started from the Dock isn't told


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


def ask(command, folder, wait=None):
    """What a program answers, or None. It never gets to ask anything back, and shows no window of its own."""
    try:
        got = subprocess.run(command, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=wait or WAIT, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
    return got.stdout


def program(name):
    return shutil.which(name) or shutil.which(name, path=os.pathsep.join(USUAL))


def key(path):
    """The review's folder and the file: the same in a workspace, in the depot and in another stream."""
    return tuple(str(path).replace("\\", "/").split("/")[-2:])


def merged(out, k, name, sure, wrote):
    """Adds one person to what is known of a file. They come newest first."""
    it = out.setdefault(k, {"by": name, "sure": sure, "later": [], "with": "Perforce"})
    if wrote and it["by"] != name:
        it["later"] = [n for n in it["later"] + [it["by"]] if n != name]
        it.update(by=name, sure=sure)


NOTHING = re.compile(r"not in client view|not under client")


def plain(path):
    """A path as p4 takes it, with its own signs written out."""
    return escaped(os.path.abspath(path))


def escaped(path):
    return path.replace("%", "%25").replace("@", "%40").replace("#", "%23").replace("*", "%2A")


def text(value):
    """What p4 says is in UTF-8 where the server is, and as the computer writes that somebody typed it on where it isn't."""
    if not isinstance(value, bytes):
        return str(value)
    try:
        return value.decode("utf-8")
    except UnicodeDecodeError:
        return value.decode(getattr(locale, "getencoding", lambda: locale.getpreferredencoding(False))(), "replace")


def answers(raw):
    """What p4 -G says, one after the other, as text."""
    stream = io.BytesIO(raw)
    while True:
        try:
            got = marshal.load(stream)
        except (EOFError, ValueError, TypeError):
            return
        yield {text(k): text(v) for k, v in got.items()} if isinstance(got, dict) else {}


def p4(args, folder, options=(), wait=None, inside=False):
    """What a Perforce server answers, as a list, and what it refused: ([{...}], ""), or ([], why) when it says nothing that counts.

    options: how to reach it, as p4 takes them, where its own settings (P4CONFIG, p4 set) don't say it. By its reference, -G wants -z tag
    beside it. A file that isn't there is a warning (severity 2). One outside the workspace is not, and says as little about the rest. Whoever
    isn't signed in gets an error, and a server that can't be reached gives no answer at all: both must not look like "nothing there". inside: a folder outside the workspace is no answer either."""
    it = program("p4")
    if not it:
        return [], "there is no p4 command on this computer"
    try:
        got = subprocess.run([it, "-G", "-z", "tag", "-d", folder] + list(options) + list(args), cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=wait or WAIT, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        return [], type(error).__name__
    said = list(answers(got.stdout))
    for x in said:
        outside = NOTHING.search(x.get("data", ""))
        if x.get("code") == "error" and (inside if outside else x.get("severity", "3") not in ("0", "1", "2")):
            return [], first_line(x.get("data")) or "an error"
    if not said and got.returncode:
        return [], first_line(text(got.stderr)) or "no answer"
    return [x for x in said if x.get("code") != "error"], ""


def first_line(words):
    return next((" ".join(x.split())[:100] for x in str(words or "").splitlines() if x.strip()), "")


def submitted(paths, folder, options=()):
    """Who submitted these files of a Perforce server, as look() says it. paths: as people write them, //depot/main/…"""
    out = {}
    for part in in_parts(paths):
        got = perforce([escaped(p) for p in part], folder, options)
        if got is None:
            return None
        out.update(got)
    return out


def perforce(files, folder, options=()):
    """files: as p4 takes them."""
    # -i: a file that came from another stream was written there, and only merged here
    said, wrong = p4(["filelog", "-i"] + list(files), folder, options)
    if wrong:
        return None  # not signed in, or no server: that says nothing about the files
    out, wrote = {}, {}
    for got in said:
        n = 0
        while got.get("depotFile") and "user%d" % n in got:
            wrote.setdefault(key(plain_again(got["depotFile"])), []).append((int(got.get("change%d" % n) or 0), got["user%d" % n], got.get("action%d" % n, "") in ("add", "edit")))
            n += 1
    for k, all_ in wrote.items():
        real = [x for x in all_ if x[2]] or all_
        for _, user, _ in sorted(real, reverse=True):
            merged(out, k, user, True, True)
    return out


def plain_again(path):
    """A path of the server as people read it: its own signs come written out from there."""
    return path.replace("%2A", "*").replace("%2a", "*").replace("%23", "#").replace("%40", "@").replace("%25", "%")


def opened(folder, kind, options=()):
    """What this person changed and did not submit yet: [(path, changelist)], or None when there is nobody to ask. Files that are
    about to be deleted are left out."""
    if kind.startswith("Git"):
        top = ask(["git", "rev-parse", "--show-toplevel"], folder)
        raw = top and ask(["git", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--", "."], folder)
        if raw is None or not top:
            return None
        lines = [x for x in raw.decode("utf-8", "replace").split("\0") if len(x) > 3]
        return [(os.path.join(top.decode("utf-8", "replace").strip(), x[3:]), "") for x in lines if "D" not in x[:2]]
    if not kind.startswith("Perforce"):
        return None
    said, wrong = p4(["fstat", "-Ro", "-T", "clientFile,action,change", os.path.join(plain(folder), "...")], folder, options, inside=True)
    return None if wrong else [(x["clientFile"], x.get("change", "")) for x in said if x.get("clientFile") and "delete" not in x.get("action", "")]


def in_parts(files):
    """The files, as many at once as fit into one question."""
    part, letters = [], 0
    for f in files:
        n = len(plain(f)) + 3
        if part and (len(part) >= AT_ONCE or letters + n > LETTERS):
            yield part
            part, letters = [], 0
        part.append(f)
        letters += n
    if part:
        yield part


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
    for part in in_parts(files):
        got = git(part, folder) if kind.startswith("Git") else perforce([plain(f) for f in part], folder, options)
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
