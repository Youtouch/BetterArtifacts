# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Asks the example engine for the whole contract: python3 engines/window/example/try.py"""
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]

from review_kit_core import conform  # noqa: E402
from review_kit_core.engine import use  # noqa: E402

from paper import Paper  # noqa: E402

PROJECT = {
    "main.json": {"kind": "level", "cameras": [{"id": "gate", "name": "Gate", "at": [30.0, 0.0, 0.0], "wide": 120.0}]},
    "fx/feel.json": {"kind": "data", "values": {"speed": 4.0}},
    "ui/score.json": {"kind": "data", "values": {"size": 12.0}},
    "fx/trail.json": {"kind": "effect", "frames": 30, "speed": "res://fx/feel.json#speed", "values": {"Width": 3.0, "Length": 24.0, "Color": "#ffc46b"}},
    "fx/trail_b.json": {"kind": "effect", "frames": 30, "speed": "res://fx/feel.json#speed", "values": {"Width": 6.0, "Length": 12.0, "Color": "#7fd4ff"}},
}


def project(folder):
    for name, x in PROJECT.items():
        os.makedirs(os.path.dirname(os.path.join(folder, name)), exist_ok=True)
        with open(os.path.join(folder, name), "w", encoding="utf-8") as f:
            json.dump(x, f)
    return folder


class Bench(conform.Bench):
    samples = {"effect": {"asset": "res://fx/trail.json", "own": "User.Width", "outside": "res://fx/feel.json#speed"}, "level": {"asset": "res://main.json"}, "data": {"asset": "res://fx/feel.json", "outside": "res://fx/feel.json#speed"}}
    answers = True

    def __init__(self, paper):
        self.paper, self.folder = paper, os.path.join(paper.folder, ".paper", "check")
        self.files = [paper.file(self.samples[k]["asset"]) for k in ("effect", "data")]

    def scene(self):
        return [t.setup["asset"] for t in self.paper.standing]

    def undo(self):
        self.paper.undo()

    def own_step(self):
        self.paper.write({"res://ui/score.json#size": 77}, "Mine")

    def own_step_there(self):
        return self.paper.value("res://ui/score.json#size") == 77

    def fire(self, asset):
        self.paper.fired.append(asset)

    def felt(self, address):
        return self.paper.feels(address)

    def end_game(self):
        self.paper.players = []


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        paper = use(Paper(project(folder)))
        paper.picked = ["res://fx/trail.json"]
        lines = conform.run(paper, Bench(paper), paper.turn)
    print("\n".join(lines))
    sys.exit(any(x.startswith("NO") for x in lines))
