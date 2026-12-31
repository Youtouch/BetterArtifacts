"""The example engine at the other end of a line, as an add-on in another language is (review_kit_core/wire.py): run by wire.main."""
import base64
import json
import os
import socket
import sys
import tempfile
from importlib import import_module

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path[:0] = [os.path.join(ROOT, "engines/window"), os.path.join(ROOT, "engines/window/example")]

from paper import Paper  # noqa: E402
from review_kit_core import engine  # noqa: E402
from review_kit_core.setup import Problem  # noqa: E402

example = import_module("try")
SHOWN = {"catch": ("done", "state", "frame", "frames", "fps", "found", "folder", "views", "files", "players")}
own = lambda x: [n for n in dir(type(x)) if not n.startswith("_") and callable(getattr(x, n)) and getattr(type(x), n) is not getattr(engine.Engine, n, None) and getattr(type(x), n) is not getattr(engine.Stage, n, None)]
pack = lambda b: {"base64": base64.b64encode(b).decode()} if isinstance(b, bytes) else None

with tempfile.TemporaryDirectory() as folder:
    paper = Paper(example.project(folder))
    bench, things = example.Bench(paper), {}
    sock = socket.create_connection(("127.0.0.1", int(os.environ["RK_ENGINE_PORT"])))
    say = lambda m: sock.sendall(json.dumps(m, default=pack).encode() + b"\n")
    asks = set(dir(engine.Engine))
    say({"hello": 1, "key": os.environ["RK_ENGINE_KEY"], "name": "Paper far away", "example": paper.example, "sources": paper.sources,
         "has": [n for n in own(paper) if n in asks] + ["stage." + n for n in own(paper.stage({"asset": "", "source": "effect"}))] + ["stage.know", "bench.undo", "bench.own_step", "bench.own_step_there", "bench.fire", "bench.scene", "bench.end_game", "bench.felt"],
         "bench": {"answers": True, "samples": bench.samples, "files": bench.files}})
    sock.settimeout(0.002)
    rest = b""
    while True:
        try:
            more = sock.recv(1 << 16)
            if not more:
                break
            rest += more
        except TimeoutError:
            pass
        paper.turn()
        while b"\n" in rest:
            line, rest = rest.split(b"\n", 1)
            m = json.loads(line)
            what, args = m["do"].rsplit(".", 1)[-1], m["with"]
            on = things[m["on"]] if m["on"] else bench if m["do"].startswith("bench.") else paper
            if what == "ask":
                args[2] = lambda yes, n=m["n"]: say({"then": n, "with": [yes]})
            try:
                out = getattr(on, what)(*args)
                kind = m["do"].split(".")[0] if m["on"] else what
                if what in ("stage", "watch", "catch"):
                    things[len(things) + 1] = out
                    out = {"it": len(things), "now": {k: getattr(out, k) for k in SHOWN.get(what, ())}}
                say(dict({"n": m["n"], "out": out}, **({"now": {k: getattr(on, k) for k in SHOWN[kind]}} if m["on"] and kind in SHOWN else {})))
            except Problem as p:
                say({"n": m["n"], "problem": str(p)})
            except Exception as error:
                say({"n": m["n"], "error": "%s: %s" % (type(error).__name__, error)})
