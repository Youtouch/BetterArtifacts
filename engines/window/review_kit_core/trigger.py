# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The question of gate.py, asked by a Perforce server itself: nobody can submit around it. It needs no workspace and no engine, only Python and p4.

    python review_kit_core/trigger.py //depot/main/Game <changelist> [<user>] [-- what p4 needs to reach the server]

In the server's table of triggers, in one line:

    review change-content //depot/main/Game/... "python3 /opt/review_kit_core/trigger.py //depot/main/Game %changelist% %user% -- -p %serverport% -u reviews"

By Perforce's guide such a trigger runs when the files of a submit are on the server and not yet in the depot, and can read them with
"@=" and the changelist. A build machine can ask the same about a shelved changelist. It says one line for each file that lacks an
approval, and ends with 1. When it can't ask Perforce it ends with 1 too, and says so: a rule that gives way isn't one.

The rules and the answers are those that are in the depot already. So nobody changes a rule or brings their own approval along with the work
it is about. With the user's name, an answer that this user submitted doesn't count either, whatever name stands in it. A studio's own rules
(review_extensions) are not asked: they are programs from the depot, and would run on the server.
"""
import os
import re
import shutil
import sys
import tempfile

if not __package__:  # run by itself
    sys.path[:0] = [os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
    __package__ = "review_kit_core"

from . import gate, rounds as R, studio, team  # noqa: E402
from .engine import ENGINE  # noqa: E402
from .files import in_any_letters  # noqa: E402
from .proof import p4, plain_again, submitted  # noqa: E402

WAIT = 600.0  # seconds: the files of a submit can be large


class Silent(Exception):
    """Perforce didn't answer."""


def ask(args, folder, options):
    said, wrong = p4(args, folder, options, WAIT)
    if wrong:
        raise Silent(wrong)
    return said


def changed(root, change, folder, options):
    """{ the path as the project says it: as the server writes it } of what would be added or changed."""
    out = {}
    for x in ask(["files", "%s/...@=%s" % (root, change)], folder, options):
        path = x.get("depotFile", "")
        if path.casefold().startswith(root.casefold() + "/") and "delete" not in x.get("action", ""):
            out[plain_again(path[len(root) + 1:])] = path
    return out


def theirs(it, user):
    """Did this user submit the file, or change it later?"""
    return bool(it) and any(R.same(n, user) for n in [it["by"]] + it["later"])


def without(items, user, known):
    """The reviews without what this user submitted in somebody's name, and what to say about that."""
    said = []
    for i in items:
        mine = {e["file"] for e in i["events"] if e["kind"] == "answer" and user and theirs(known.get((i["id"], e["file"])), user)}
        said += ["%s's answer to %s doesn't count, because %s submitted it" % (e["who"], i["name"], user) for e in i["events"] if e["file"] in mine]
        i = R.state_of(i["id"], [e for e in i["events"] if e["file"] not in mine]) if mine else i
        if i:
            yield i, said
            said = []


def look(root, change, user, folder, options):
    """(what gate.look() says of each file, what else to say)."""
    files = changed(root, change, folder, options)
    os.makedirs(os.path.join(folder, "ReviewKit", "team"))
    ask(["print", "-o", os.path.join(folder, "ReviewKit", "settings.json"), root + "/ReviewKit/settings.json"], folder, options)
    if studio.wrong() and not studio.settings():
        raise Silent(studio.wrong())
    about = [p for p in sorted(files) if gate.wanted(p)]
    if not about:
        return [], []  # nearly every submit ends here, after two short questions
    ask(["print", "-o", os.path.join(folder, "ReviewKit", "team", "....json"), root + "/ReviewKit/team/....json"], folder, options)
    ask(["print", "-o", os.path.join(folder, "*.uproject"), root + "/*.uproject"], folder, options)  # a shared folder has a place for each project, by its name
    for p in about:
        to = os.path.join(folder, *p.split("/"))
        if ".." in p.split("/"):
            raise Silent("%s is no path of a project" % p)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        ask(["print", "-o", to, "%s@=%s" % (files[p], change)], folder, options)
        if not os.path.isfile(to):
            raise Silent("%s didn't come" % p)
    items, said = R.read_all(team.place()), []
    items = [i for i in items if any(p in e["seen"] for e in i["events"] for p in about)]
    if user and os.path.normpath(team.place()).startswith(os.path.normpath(folder)):  # a shared folder can't tell who wrote a file
        known = submitted(["%s/ReviewKit/team/%s/%s" % (root, i["id"], e["file"]) for i in items for e in i["events"] if e["kind"] == "answer"], folder, options)
        if known is None:
            raise Silent("it doesn't say who submitted the answers")
        kept = list(without(items, user, known))
        items, said = [i for i, _ in kept], [x for _, more in kept for x in more]
    return gate.look(folder, about, items, team.place()), said


def main(args):
    in_any_letters()
    args, options = (args[:args.index("--")], args[args.index("--") + 1:]) if "--" in args else (args, [])
    if len(args) not in (2, 3) or not args[0].startswith("//") or not re.fullmatch(r"\d+", args[1]):
        print(__doc__.strip())
        return 2
    folder = tempfile.mkdtemp(prefix="review-gate-")
    try:
        ENGINE.it = gate._Alone(folder)
        found, said = look(args[0].rstrip("/."), args[1], args[2] if len(args) > 2 else "", folder, options)
    except (Silent, OSError) as error:
        print("Nothing was submitted, because the question whether it is approved got no answer: %s" % error)
        return 1
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return gate.say(found, said)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
