"""python3 trigger.py <engines/window>: what a Perforce server is told about a submit (review_kit_core/trigger.py), with a stand-in for p4."""
import json
import os
import subprocess
import sys
import tempfile

here, core = os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.abspath(sys.argv[1]), "review_kit_core", "trigger.py")
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
from review_kit_core import gate  # noqa: E402

top = tempfile.mkdtemp()
ROOT, TEAM = "//depot/main/Game", "ReviewKit/team/ns-trail-20270101-aaaaaa/"
HANDED, ANSWER = "20270101T100000000Z-ada-handed.json", "20270101T110000000Z-kim-answer.json"


def put(where, path, what):
    file = os.path.join(top, where, "depot", "main", "Game", *path.split("/"))
    os.makedirs(os.path.dirname(file), exist_ok=True)
    with open(file, "wb") as f:
        f.write(what if isinstance(what, bytes) else json.dumps(what).encode())
    return file


def ask(change="12", user="ada.b", more=(), **env):
    got = subprocess.run([sys.executable, core, ROOT, change] + ([user] if user else []) + list(more), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=top,
                         env=dict(os.environ, PATH=os.path.join(here, "window", "bin") + os.pathsep + os.environ["PATH"], P4_DEPOT=top, P4_KEPT=os.path.join(top, "who.json"), PYTHONDONTWRITEBYTECODE="1", **env))
    return got.returncode, [x for x in got.stdout.decode("utf-8", "replace").splitlines() if x.strip()]


def who(**by):
    with open(os.path.join(top, "who.json"), "w") as f:
        json.dump({TEAM.split("/")[-2] + "/" + {"handed": HANDED, "answer": ANSWER}[k]: [[9 - n, name, "add" if n + 1 == len(v.split()) else "edit"] for n, name in enumerate(v.split())] for k, v in by.items()}, f)


who(handed="ada.b")
trail = put("=12", "Content/FX/NS_Trail.uasset", b"new trail")
put("=12", "Content/Free/T_Any.uasset", b"x")
put("=12", "Content/FX/NS_Old.uasset.gone", b"x")
assert ask() == (0, ["Nothing here waits for an approval."]), ("without a rule everything goes in", ask())
put("=12", "ReviewKit/settings.json", {"folders": {}})
put("head", "ReviewKit/settings.json", {"folders": {"/Game/FX": {"approval": "must"}}})
assert ask() == (1, ["NO   Content/FX/NS_Trail.uasset: nobody was asked to review it", "1 of 1 files needs an approval and doesn't have it."]), "a rule isn't changed by the submit it is about"

now = gate.letters(trail)
handed = {"v": 1, "kind": "handed", "who": "Ada", "account": "ada", "to": ["Kim"], "round": 1, "name": "NS_Trail", "source": "effect", "asset": "/Game/FX/NS_Trail", "seen": {"Content/FX/NS_Trail.uasset": now}}
answer = {"v": 1, "kind": "answer", "who": "Kim", "account": "kim", "round": 1, "verdict": "approved", "seen": {"Content/FX/NS_Trail.uasset": now}}
put("head", TEAM + HANDED, handed)
put("head", TEAM + "shots/a.png", b"not asked for")
assert ask()[1][0] == "NO   Content/FX/NS_Trail.uasset: waiting for Kim"
put("=12", TEAM + ANSWER, answer)
assert ask()[1][0] == "NO   Content/FX/NS_Trail.uasset: waiting for Kim", "nobody brings their own approval along"
os.remove(os.path.join(top, "=12", "depot", "main", "Game", *(TEAM + ANSWER).split("/")))
put("head", TEAM + ANSWER, answer)
who(handed="ada.b", answer="kim.lee")
assert ask(more=["--", "-p", "ssl:1666"]) == (0, ["ok   Content/FX/NS_Trail.uasset: approved by Kim", "Nothing here lacks an approval."])
who(handed="ada.b", answer="Ada.B")
assert ask() == (1, ["NO   Content/FX/NS_Trail.uasset: waiting for Kim", "     Kim's answer to NS_Trail doesn't count, because ada.b submitted it.", "1 of 1 files needs an approval and doesn't have it."])
who(handed="ada.b", answer="ada.b kim.lee")
assert ask()[1][1] == "     Kim's answer to NS_Trail doesn't count, because ada.b submitted it.", "nor one that they changed later"
assert ask(user="")[0] == 0, "without a name only what stands in the files counts"
with open(trail, "ab") as f:
    f.write(b" and more")
who(handed="ada.b", answer="kim.lee")
assert ask()[1][0] == "NO   Content/FX/NS_Trail.uasset: changed since Kim approved it"
assert ask(P4_DOWN="1") == (1, ["Nothing was submitted, because the question whether it is approved got no answer: Perforce client error:"]), "a rule that gives way is none"
assert ask(change="12; rm")[0] == 2 and not [x for x in os.listdir(tempfile.gettempdir()) if x.startswith("review-gate-")]
print("all good")
