"""Engines that each do one thing wrong: conform.py has to name it. Run by test/engine-contract.test.mjs."""
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path[:0] = [os.path.join(ROOT, "engines/window"), os.path.join(ROOT, "engines/window/example")]

import paper  # noqa: E402
from review_kit_core import conform  # noqa: E402
from review_kit_core.engine import use  # noqa: E402
from importlib import import_module  # noqa: E402

example = import_module("try")


class Forgets(paper.Drawing):
    """Goes on from where it was instead of to the frame it is told."""
    at = 0

    def go(self, frame, values, flight, version=None):
        self.at = max(self.at, frame)
        super().go(self.at, values, flight, version)


class Stays(paper.Drawing):
    def close(self):
        pass


class Sticks(paper.Drawing):
    """A value in another asset stays as it was tried."""

    def try_values(self, values):
        self.paper.load("res://fx/feel.json")["values"]["speed"] = values.get("res://fx/feel.json#speed", 4.0)


class Deaf(paper.Drawing):
    """Its own values don't reach the picture."""

    def go(self, frame, values, flight, version=None):
        super().go(frame, {}, flight, version)
        self.try_values(values)


class Boasts(paper.Drawing):
    def write(self, version, values, title):
        return {"left": [], "where": "in", "how": ""}


class Saves(paper.Drawing):
    def write(self, version, values, title):
        got = super().write(version, values, title)
        self.paper.save()
        return got


class Litters(paper.Drawing):
    def open(self):
        super().open()
        self.paper.write({}, "Something of the review's own")


class Shy(paper.Drawing):
    def picture(self, camera, file, size):
        self.done = False


class Odd(paper.Drawing):
    def cameras(self):
        return [dict(c, view=dict(c["view"], lens=object())) for c in super().cameras()]


class Short(paper.Shot):
    def tick(self):
        super().tick()
        self.files = dict(list(self.files.items())[:5])


conform.PATIENCE = 0.2
out = {}
for wrong in (Forgets, Stays, Sticks, Deaf, Boasts, Saves, Litters, Shy, Odd, Short):
    with tempfile.TemporaryDirectory() as folder:
        class Engine(paper.Paper):
            def stage(self, setup, make=wrong):
                return make(self, setup) if issubclass(make, paper.Drawing) else super().stage(setup)

            def catch(self, asset, folder, frames, fps, size, values=None, kinds=None, make=wrong):
                return (make if issubclass(make, paper.Shot) else paper.Shot)(self, asset, folder, frames, fps, size, values or {})
        it = use(Engine(example.project(folder)))
        lines = conform.run(it, example.Bench(it), it.turn)
        out[wrong.__name__] = [x[8:] for x in lines if x.startswith("NO")]
print(json.dumps(out, indent=1))
