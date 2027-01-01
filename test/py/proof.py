"""python3 proof.py <engines/window>: what source control says about who sent an answer (review_kit_core/proof.py), with a real
Git and a stand-in for Perforce's p4."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
from review_kit_core import proof as P  # noqa: E402

here = os.path.dirname(os.path.abspath(__file__))
top = tempfile.mkdtemp()
team = os.path.join(top, "Game", "ReviewKit", "team")
ID = "ns-trail-é@1"
files = {"handed": "20261231T100000000Z-ada-handed.json", "Kim": "20261231T110000000Z-kim-answer.json", "Sam": "20261231T120000000Z-sam-answer.json", "Lee": "20261231T130000000Z-lee-answer.json"}
os.makedirs(os.path.join(team, ID))
paths = {k: os.path.join(team, ID, f) for k, f in files.items()}
for p in paths.values():
    open(p, "w").close()
item = {"id": ID, "handed": {"file": files["handed"]}, "answers": {k: {"file": files[k]} for k in ("Kim", "Sam", "Lee")}}
assert P.files_of(item, team) == list(paths.values())
at = lambda k: "%s/%s" % (ID, files[k])

# ---------- Perforce ----------
os.environ["PATH"] = os.path.join(here, "window", "bin") + os.pathsep + os.environ["PATH"]
os.environ["P4_KEPT"] = kept = os.path.join(top, "p4.json")
assert P.look(paths.values(), team, "Perforce") is None and P.told(item, None) == [], "not signed in says nothing about anybody"
with open(kept, "w") as f:
    json.dump({at("handed"): [[7, "ada.b", "add"]], at("Kim"): [[8, "kim.lee", "add"]], at("Sam"): [[12, "ada.b", "edit"], [11, "robot", "integrate"], [9, "sam.r", "add"]]}, f)
known = P.of_all([item], team, "Perforce", ["-p", "server:1666"])
assert P.told(item, known) == ["Kim's answer was submitted to Perforce by kim.lee.", "Sam's answer was submitted to Perforce by sam.r. It was changed later by ada.b.", "Lee's answer is not submitted yet."], P.told(item, known)
with open(kept, "w") as f:
    json.dump({at("handed"): [[7, "ada.b", "add"]], at("Kim"): [[8, "ada.b", "add"]], at("Sam"): [[30, "merger", "branch"]]}, f)
assert P.told(item, P.of_all([item], team, "Perforce"))[:2] == ["Kim's answer was submitted to Perforce by ada.b, who also submitted the review itself.", "Sam's answer was submitted to Perforce by merger."]
os.environ["P4_NONE"] = "%s - ファイルがありません。\n"  # a server can answer in the studio's language
assert P.told(item, P.of_all([item], team, "Perforce"))[2] == "Lee's answer is not submitted yet."
os.environ["P4_DOWN"] = "1"
assert P.look(paths.values(), team, "Perforce") is None and P.opened(team, "Perforce") is None, "a server that can't be reached is not one that has nothing"
assert P.p4(["filelog", "x"], team) == ([], "Perforce client error:"), P.p4(["filelog", "x"], team)
from review_kit_core import gate  # noqa: E402
game = os.path.join(top, "Game")
assert gate.asked([game]) == (None, None), "and so the gate doesn't open for everybody"
assert gate.short(game, "//Studio/main/Game/ReviewKit/team/ns-trail-é%%401/%s#3 - edit default change (text)" % files["handed"]) == "ReviewKit/team/" + at("handed")
del os.environ["P4_DOWN"], os.environ["P4_NONE"]
assert P.opened(team, "Perforce") is None, "nor one whose workspace is somewhere else"
os.environ["P4_OPEN"] = json.dumps([["a", "1", "edit"], ["b", "1", "move/delete"]])
assert P.opened(team, "Perforce") == [("a", "1")]
many = [os.path.join(team, "a-review-with-a-long-name-%03d" % i, "20261231T100000000Z-somebody-handed-@@@@.json") for i in range(500)]
assert P.look(many, team, "Perforce") == {} and sum(len(x) for x in P.in_parts(many)) == 500, "as many at once as Windows takes"
assert P.text("Zoë".encode("utf-8")) == "Zoë" and P.text(b"Zo\xeb").startswith("Zo")
assert P.look([], team) == {} and P.look(["x"], team, "Subversion") is None

# ---------- Git ----------
run = lambda *a, who="Ada B": subprocess.run(["git", "-c", "user.name=" + who, "-c", "user.email=x@example.com", "-c", "commit.gpgsign=false"] + list(a), cwd=os.path.join(top, "Game"), check=True, stdout=subprocess.DEVNULL)
run("init", "-q")
for k, who in (("handed", "Ada B"), ("Kim", "Kim Lee"), ("Sam", "Ada B")):
    run("add", paths[k])
    run("commit", "-q", "-m", "G\x01G\x02c", who=who)
with open(paths["Kim"], "w") as f:
    f.write("another")
run("commit", "-q", "-am", "x", who="Ada B")
told = P.told(item, P.of_all([item], team))  # it finds out by itself that this is Git
assert told == ["Git has Kim's answer from Kim Lee, without a signature, so that is only a name. It was changed later by Ada B.",
                "Git has Sam's answer from Ada B, without a signature, so that is only a name, who also submitted the review itself.", "Lee's answer is not submitted yet."], told

# ---------- and signed, with a key that the studio lists ----------
if shutil.which("ssh-keygen") and subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", os.path.join(top, "key")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
    with open(os.path.join(top, "key.pub")) as f, open(os.path.join(top, "allowed"), "w") as out:
        out.write("lee@studio.example " + f.read())
    run("config", "gpg.format", "ssh")
    run("config", "gpg.ssh.allowedSignersFile", os.path.join(top, "allowed"))
    run("add", paths["Lee"])
    run("-c", "user.signingkey=" + os.path.join(top, "key.pub"), "commit", "-q", "-S", "-m", "lee", who="Somebody")
    assert P.told(item, P.of_all([item], team))[2] == "Lee's answer was signed in Git by lee@studio.example."
print("all good")
