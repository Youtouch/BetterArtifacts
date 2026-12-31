# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The smallest engine there is, to copy from: a folder of JSON files, and a pencil that draws a trail into a .png.

It answers the whole contract (review_kit_core/engine.py) for effects, gameplay values and shots from a running game, and leaves out what it
says it doesn't have. Everything the review window does works on it: stepping, cameras, values, handing over, live reviews.

  res://fx/trail.json    { "kind": "effect", "frames": 30, "values": { "Width": 3 }, "speed": "res://fx/feel.json#speed" }
  res://fx/feel.json     { "kind": "data", "values": { "speed": 4 } }
  res://main.json        { "kind": "level", "cameras": [{ "id", "name", "at", "wide" }] }
"""
import copy
import hashlib
import json
import os
import struct
import zlib

from review_kit_core import engine
from review_kit_core import setup as S
from review_kit_core.files import quiet


def kind_of(v):
    return "bool" if isinstance(v, bool) else "int" if isinstance(v, int) else "float" if isinstance(v, float) else "color" if str(v).startswith("#") else "text"


def draw(file, size, bars, ground=(16, 18, 24)):
    """A .png with bars in it: [(left, top, right, bottom, color)] as parts of its size."""
    wide, high = size
    edges = sorted({0, high} | {max(0, min(high, round(y * high))) for b in bars for y in (b[1], b[3])})
    rows = b""
    for top, bottom in zip(edges, edges[1:]):
        row = bytearray(bytes(ground) * wide)
        for left, a, right, b, color in bars:
            x, to = (max(0, min(wide, round(v * wide))) for v in (left, right))
            if round(a * high) <= top and bottom <= round(b * high) and to > x:
                row[x * 3:to * 3] = bytes(int(color[i:i + 2], 16) for i in (1, 3, 5)) * (to - x)
        rows += (b"\0" + bytes(row)) * (bottom - top)
    part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    os.makedirs(os.path.dirname(file), exist_ok=True)
    with open(file, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(rows, 1)) + part(b"IEND", b""))


class Paper(engine.Engine):
    name = "Paper"
    example = "res://fx/feel.json#speed"
    sources = ("effect", "game", "level", "data")

    def __init__(self, folder):
        self.folder, self.open_, self.dirty, self.undo_, self.later, self.lines = folder, {}, set(), [], [], []
        self.picked, self.standing, self.eye, self.answer = [], [], {"at": [0.0, 0.0, 0.0], "turn": [0.0, 0.0, 0.0], "wide": 200.0}, True
        self.players, self.fired, self.live = [], [], {}  # live: { address: value } that a review tries, which the game reads too

    def turn(self):
        """One frame of the editor: what was asked for in the last one happens now."""
        do, self.later = self.later, []
        for f in do:
            f()

    # ---------- its files ----------
    def file(self, asset):
        return os.path.join(self.folder, *asset.split("://", 1)[-1].split("/"))

    def load(self, asset):
        if asset not in self.open_:
            try:
                with open(self.file(asset), encoding="utf-8") as f:
                    self.open_[asset] = json.load(f)
            except (OSError, ValueError):
                raise S.Problem("%s is not in this project any more" % asset)
        return self.open_[asset]

    def save(self):
        for asset in self.dirty:
            with open(self.file(asset), "w", encoding="utf-8") as f:
                json.dump(self.open_[asset], f)
        self.dirty = set()

    def value(self, address):
        asset, name = address.split("#")
        return self.load(asset)["values"].get(name) if self.exists(asset) else None

    def feels(self, address):
        """What the running game reads."""
        return self.live.get(address, self.value(address))

    def undo(self):
        if self.undo_:
            self.open_, self.dirty = self.undo_.pop()

    # ---------- the editor ----------
    def project(self):
        return {"name": os.path.basename(self.folder), "folder": self.folder, "saved": os.path.join(self.folder, ".paper")}

    def log(self, text, bad=False):
        self.lines.append(("ERROR " if bad else "") + text)

    def ask(self, title, text, then):
        self.later.append(lambda: then(self.answer))  # a question that doesn't hold up the editor

    # ---------- what there is ----------
    def things(self, files=None):
        assets = self.picked if files is None else ["res://" + os.path.relpath(f, self.folder).replace(os.sep, "/") for f in files if f.endswith(".json")]
        kinds = {a: (quiet(self.load, a) or {}).get("kind") for a in assets}
        name = lambda a: a.rsplit("/", 1)[-1].split(".")[0]
        return [{"source": kinds[a], "asset": a, "name": name(a), "title": name(a), "at": list(self.eye["at"]), "turn": [0.0, 0.0, 0.0], "more": {}} for a in assets if kinds[a] in ("effect", "data")]

    def selected(self):
        assets = [a for a in self.picked if self.load(a)["kind"] == "effect"]
        if not assets and self.picked:
            name = self.picked[0].rsplit("/", 1)[-1].split(".")[0]
            return {"source": "data", "asset": self.picked[0], "name": name, "title": name, "at": [0.0, 0.0, 0.0], "turn": [0.0, 0.0, 0.0], "more": {}}
        if not assets:
            return dict(self.level(), source="level", title=self.level()["name"], at=[0.0, 0.0, 0.0], turn=[0.0, 0.0, 0.0], more={})
        name = lambda a: a.rsplit("/", 1)[-1].split(".")[0]
        more = {"compare": [{"id": S.slug(name(a)), "label": name(a), "asset": a, "about": "", "values": {}} for a in assets]} if len(assets) > 1 else {}
        return {"source": "effect", "asset": assets[0], "name": name(assets[0]), "title": " and ".join(map(name, assets)), "at": list(self.eye["at"]), "turn": [0.0, 0.0, 0.0], "more": more}

    def exists(self, asset):
        return os.path.exists(self.file(asset))

    def level(self):
        return {"asset": "res://main.json", "name": "main"}

    def view(self):
        return copy.deepcopy(self.eye)

    def cameras(self):
        return [{"id": c["id"], "name": c["name"], "from": "camera in the level", "on": True, "actor": "main/" + c["id"], "view": {"at": c["at"], "turn": [0.0, 0.0, 0.0], "wide": c["wide"]}} for c in self.load("res://main.json")["cameras"]]

    def bring_here(self, setup):
        move = [a - b for a, b in zip(self.eye["at"], setup["at"])]
        return {"at": self.view()["at"], "turn": setup["turn"], "cameras": [dict({k: v for k, v in c.items() if k != "actor"}, view=dict(c["view"], at=[a + b for a, b in zip(c["view"]["at"], move)])) for c in setup["cameras"]]}

    def uses(self, asset):
        other = str(self.load(asset).get("speed", "")).split("#")[0]
        return [asset] + ([other] if "://" in other else [])

    def mark(self, asset, here=False):
        out = hashlib.blake2b((self.level()["asset"] if here else "").encode(), digest_size=8)
        for a in self.uses(asset):
            if a in self.dirty:
                return None
            with open(self.file(a), "rb") as f:
                out.update(f.read())
        return out.hexdigest()

    def not_saved(self, asset):
        return [a.rsplit("/", 1)[-1] for a in self.uses(asset) if a in self.dirty]

    # ---------- the rest ----------
    def stage(self, setup):
        return Drawing(self, setup)

    def write(self, values, title):
        self.undo_.append((copy.deepcopy(self.open_), set(self.dirty)))
        left = []
        for address, value in values.items():
            now = self.value(address) if "#" in address else None
            if now is None:
                left.append(address)
                continue
            asset, name = address.split("#")
            self.load(asset)["values"][name] = type(now)(value)
            self.dirty.add(asset)
        return left

    def game(self):
        return {"running": list(self.players), "words": "The game is running: %d players" % len(self.players) if self.players else "", "warn": ""}

    def start_game(self):
        self.later.append(lambda: self.players.extend(["Player 1", "Player 2"]))

    def watch(self):
        return Ears(self)

    def catch(self, asset, folder, frames, fps, size, values=None, kinds=None, now=False):
        return Shot(self, asset, folder, frames, fps, size, values or {}, now)


class Drawing(engine.Stage):
    """A trail that gets longer with every frame, as wide and as bright as its values say."""

    def __init__(self, paper, setup):
        super().__init__(setup)
        self.paper, self.each, self.tried, self.on, self.done = paper, {}, {}, None, True

    def open(self):
        for x in S.compared(self.setup) or [{"id": None, "asset": self.setup["asset"]}]:
            self.paper.load(x["asset"])
            self.each[x["id"]] = x["asset"]
        self.turn_to(next(iter(self.each)))
        self.paper.standing.append(self)

    def close(self):
        self.paper.standing = [t for t in self.paper.standing if t is not self]
        self.each = {}
        self.restore()

    def settle(self, fresh):
        long = [self.paper.load(a).get("frames", 1) for a in self.each.values()]
        return dict({"about": "%d frames" % long[0]}, **({"frames": max(long), "fps": 30} if fresh else {}))

    def turn_to(self, version):
        self.on = self.each.get(version, self.on or next(iter(self.each.values())))

    # ---------- values ----------
    def values(self, version, folder):
        self.turn_to(version)
        if self.setup["source"] == "data":
            return [{"name": "%s#%s" % (self.on, n), "kind": kind_of(v), "value": v, "on": True} for n, v in self.paper.load(self.on)["values"].items()]
        return [{"name": "User." + n, "kind": kind_of(v), "value": v, "on": True} for n, v in self.paper.load(self.on).get("values", {}).items()]

    def read(self, name):
        v = self.paper.load(self.on).get("values", {}).get(name[5:]) if S.effect_name(name) else self.paper.value(name)
        return None if v is None else (kind_of(v), v)

    def try_values(self, values):
        self.tried = {n: v for n, v in values.items() if not S.effect_name(n)}
        self.paper.live.update(self.tried)

    def restore(self):
        for n in self.tried:
            self.paper.live.pop(n, None)
        self.tried = {}

    def write(self, version, values, title):
        self.turn_to(version)
        self.restore()
        full = {("%s#%s" % (self.on, n[5:]) if S.effect_name(n) else n): n for n in values}
        left = self.paper.write({a: values[n] for a, n in full.items()}, title)
        return {"left": [full[a] for a in left], "where": "in", "how": ""}

    # ---------- a moment ----------
    def go(self, frame, values, flight, version=None):
        self.turn_to(version)
        self.try_values(values)
        self.frame, self.own = frame, {n[5:]: v for n, v in values.items() if S.effect_name(n)}

    def trail(self):
        asset = self.paper.load(self.on)
        own = dict(asset.get("values", {}), **self.own)
        if self.setup["source"] in ("level", "data"):
            return []
        speed = self.tried.get(asset.get("speed"), self.paper.value(asset["speed"]) if asset.get("speed") else 0)
        x, y = self.setup["at"][0] + self.frame * speed, self.setup["at"][1]
        return [(x, y - own["Width"] / 2, x + own["Length"], y + own["Width"] / 2, own["Color"])]

    def usual(self):
        x, y, z = self.setup["at"]
        return [{"id": id_, "name": name, "from": S.PLACED, "on": True, "view": {"at": [x + off, y, z], "turn": [0.0, 0.0, 0.0], "wide": wide}} for id_, name, off, wide in (("whole", "Whole", 60.0, 200.0), ("close", "Close", 20.0, 60.0))]

    def cameras(self):
        there = self.paper.cameras()
        return there if self.setup["source"] in ("level", "data") else self.usual() + [dict(c, on=False) for c in there]

    def view_of(self, camera):
        return next((c["view"] for c in self.setup["cameras"] if c["id"] == camera), None)

    def look(self, camera, again=False):
        self.through = self.view_of(camera) if camera else None

    def picture(self, camera, file, size):
        view, self.done = self.view_of(camera), False
        bars = seen(view, self.trail(), size)

        def later():
            draw(file, size, bars)
            self.done = True
        self.paper.later.append(later)

    def drawn(self):
        return self.done

    def plain_picture(self, camera, file, size):
        draw(file, size, seen(self.view_of(camera), self.trail(), size))


def seen(view, bars, size):
    """The bars as this camera has them in its picture."""
    k, (x, y, _) = 1.0 / view["wide"], view["at"]
    tall = k * size[0] / size[1]
    return [((a - x) * k + 0.5, (b - y) * tall + 0.5, (c - x) * k + 0.5, (d - y) * tall + 0.5, color) for a, b, c, d, color in bars]


class Ears:
    def __init__(self, paper):
        self.paper, self.had = paper, len(paper.fired)

    def new(self):
        out, self.had = self.paper.fired[self.had:], len(self.paper.fired)
        return [{"asset": a, "name": a.rsplit("/", 1)[-1].split(".")[0]} for a in out]


class Shot:
    """Both players see the same trail, each from their own place."""

    def __init__(self, paper, asset, folder, frames, fps, size, values, now=False):
        self.now = now  # nothing to wait for: this moment of the game, with or without a trail in it
        self.paper, self.asset, self.folder, self.frames, self.fps, self.size, self.given = paper, asset, folder, frames, fps, size, values
        self.ears, self.state, self.frame, self.found, self.files, self.players = Ears(paper), "waiting", 0, None, {}, 2
        self.views = [{"id": S.slug(p), "name": p, "from": "what this player sees", "player": True} for p in paper.players]

    @property
    def done(self):
        return self.state == "done"

    def tick(self):
        if self.state == "waiting" and self.now:
            self.found, self.state, self.drawing = self.asset, "picture", None
        elif self.state == "waiting":
            self.found = next((x["asset"] for x in self.ears.new() if self.asset in (None, x["asset"])), None)
            if self.found:
                self.state, self.drawing = "picture", Drawing(self.paper, S.new_setup("effect", self.found, "shot"))
                self.drawing.setup["at"] = [0.0, 0.0, 0.0]
                self.drawing.open()
        elif self.state == "picture":
            if self.drawing:
                self.drawing.go(self.frame, self.given, None)
            for i, v in enumerate(self.views):
                name = "%s-%03d.png" % (v["id"], self.frame)
                draw(os.path.join(self.folder, name), self.size, seen({"at": [40.0 + 40 * i, 0.0, 0.0], "wide": 200.0}, self.drawing.trail() if self.drawing else [], self.size))
                self.files[name[:-4]] = name
            self.frame += 1
            if self.frame >= self.frames:
                self.state = "done"

    def read(self, name):
        got = self.paper.load(self.found)["values"].get(name[5:]) if S.effect_name(name) and not self.now else None
        return None if got is None else (kind_of(got), self.given.get(name, got))

    def values(self):
        return [] if self.now else [{"name": "User." + n, "kind": kind_of(v), "value": self.given.get("User." + n, v)} for n, v in self.paper.load(self.found)["values"].items()]

    def forget(self):
        if self.found and self.drawing:
            self.drawing.close()
        self.state = "stopped" if self.state != "done" else "done"
