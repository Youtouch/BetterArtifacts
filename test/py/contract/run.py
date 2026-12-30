"""The review window on the example engine (engines/window/example/paper.py), as a program like test/py/window/run.py: one JSON
command a line in, one answer a line out. The page is shown by whoever runs this."""
import json
import os
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [sys.argv[1], os.path.join(HERE, "../../../engines/window/example")]  # the shared part, as a release has it

from importlib import import_module  # noqa: E402

from review_kit_core.desk import Desk  # noqa: E402
from review_kit_core.engine import use  # noqa: E402
from paper import Paper  # noqa: E402

paper, shown = use(Paper(import_module("try").project(os.environ["RK_PROJECT"]))), []


class Window(Desk):
    def show_page(self, address):
        shown.append({"load": address})

    def run_script(self, script):
        shown.append({"run": script})


W = Window()
W.go(W.home())
space = {"paper": paper, "W": W}
for raw in sys.stdin:
    c, answer = json.loads(raw), {"out": None}
    try:
        if "line" in c:
            W.take(c["line"])
        if "py" in c:
            space["out"] = None
            exec(c["py"], space)
            answer["out"] = space["out"]
        for _ in range(c.get("tick", 0)):
            paper.turn()
            W.step()
    except Exception:
        answer["failed"] = traceback.format_exc()[-1500:]
    answer["browser"], shown[:] = list(shown), []
    answer["errors"], paper.lines[:] = [x for x in paper.lines if x.startswith("ERROR")], []
    print(json.dumps(answer), flush=True)
W.leave()
