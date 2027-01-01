"""The stand-in editor as a program: one JSON command a line in, one JSON answer a line out. Run by test/unreal-window.test.mjs.

  {"line": "RKW …"}   a console line of the page     {"tick": 5}       that many turns of the engine
  {"py": "…"}         Python to run, `out` is the answer
Each answer: { out, browser: [{ load } | { run }], errors: [] }
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN = sys.argv[1]  # the plugin's Content/Python, as a release has it
sys.path[:0] = [HERE, PLUGIN]

import unreal  # noqa: E402  (the stand-in)
import review_window  # noqa: E402

if os.environ.get("RK_READONLY"):
    import readonly
    readonly.windows()

space = {"unreal": unreal, "review_window": review_window, "W": sys.modules["review_window.window"].WINDOW, "S": unreal.STATE}
for raw in sys.stdin:
    c, answer = json.loads(raw), {"out": None}
    try:
        if "line" in c:
            for b in unreal.BROWSERS[-1:]:
                b.on_console_message.fire(c["line"], "", 0)
        if "py" in c:
            space["out"] = None
            exec(c["py"], space)
            answer["out"] = space["out"]
        for _ in range(c.get("tick", 0)):
            unreal.engine_tick()
            if os.environ.get("RK_READONLY"):
                readonly.lock(os.path.join(os.environ["RK_PROJECT"], "ReviewKit"))
    except Exception as error:
        import traceback
        answer["failed"] = "".join(traceback.format_exception(type(error), error, error.__traceback__))[-1500:]
    answer["browser"] = [x for b in unreal.BROWSERS for x in b.out]
    for b in unreal.BROWSERS:
        b.out = []
    answer["errors"] = [m for m in unreal.LOG if m.startswith("ERROR")]
    unreal.LOG[:] = []
    print(json.dumps(answer), flush=True)
