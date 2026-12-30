"""tools/unreal-real/start.py in the stand-in editor: it checks, says how far it came and ends the editor. argv: the plugin's Content/Python."""
import os, sys, tempfile, time

here = os.path.dirname(os.path.abspath(__file__))
out = tempfile.mkdtemp()
os.environ.update(RK_PROJECT=tempfile.mkdtemp(), RK_OUT=out)
sys.path[:0] = [os.path.join(here, "window"), sys.argv[1]]
import unreal

ended = []
unreal.SystemLibrary.quit_editor = staticmethod(lambda: ended.append(1))
unreal.AssetRegistry.is_loading_assets = lambda self: False
import review_kit_bridge, review_kit_panel, review_window  # noqa: E401  (the plugin's own start does this)

from review_window import check  # noqa: E402
waits = check.Check.waits
check.Check.waits = lambda self, until, seconds: waits(self, until, min(seconds, 0.3))  # no game starts here

start = os.path.join(here, "..", "..", "tools", "unreal-real", "start.py")
with open(start, encoding="utf-8") as f:
    code = f.read().replace("self.rest(3)", "self.rest(0)").replace("+ 60\n", "+ 0.5\n")
exec(compile(code, start, "exec"), {"__name__": "start"})
until = time.time() + 40
while not ended and time.time() < until:
    unreal.engine_tick()
read = lambda name: open(os.path.join(out, name), encoding="utf-8").read()
steps = read("steps.txt")
assert ended and steps.rstrip().endswith("the end"), steps[-1500:]
assert "review_window: loaded with the editor" in steps and "the check is done" in steps and "the window is open" in steps, steps
assert "the page in it didn't answer" in steps, "nobody shows the page here"
report = read("check.txt")
assert "Review window check" in report and " ok, " in report, report
print(report.splitlines()[-1]); print("unreal start ok")
