# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""How a model lies in its texture: each of its parts as the texture sees it, and how many points of the texture there are on a centimetre of it.

The engine gives the triangles (Engine.layout). What they come to is worked out here, so it is the same in every engine. The page draws them as
a view of their own (layout.js), and a hand over takes them along, so whoever looks needs neither the model nor the engine."""
import array
import base64
import json
import math
import sys

from . import studio
from .engine import ENGINE as E
from .files import quiet

VIEW = "texture-layout"  # the page's name for the view
MOST = 60000             # triangles that go to the page: the largest parts of a heavier model are thinned out, and the page says so
MOST_BYTES = 3000000     # of what a hand over takes along


def density_of(points, corners, places, size):
    """(points of the texture on a centimetre: as most of the surface has it, the least and the most of it but for a twentieth at each end), or None."""
    if not size:
        return None
    wide, high = size[:2]
    got, whole = [], 0.0
    for i in range(0, len(corners) - 2, 3):
        a, b, c = corners[i], corners[i + 1], corners[i + 2]
        p, q, r = points[a], points[b], points[c]
        x1, y1, z1, x2, y2, z2 = q[0] - p[0], q[1] - p[1], q[2] - p[2], r[0] - p[0], r[1] - p[1], r[2] - p[2]
        x, y, z = y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2
        area = math.sqrt(x * x + y * y + z * z)
        if area < 1e-6:
            continue
        s, t, u = places[a], places[b], places[c]
        flat = abs((t[0] - s[0]) * (u[1] - s[1]) - (u[0] - s[0]) * (t[1] - s[1])) * wide * high
        got.append((math.sqrt(flat / area), area))
        whole += area
    if not got:
        return None
    got.sort()
    marks, so_far, out = [0.05, 0.5, 0.95], 0.0, []
    for d, area in got:
        so_far += area
        while marks and so_far >= marks[0] * whole - 1e-9:
            out.append(round(d, 2))
            marks.pop(0)
    out += [round(got[-1][0], 2)] * (3 - len(out))
    return out[1], out[0], out[2]


def packed(kind, numbers):
    got = array.array(kind, numbers)
    if sys.byteorder == "big":
        got.byteswap()
    return base64.b64encode(got.tobytes()).decode("ascii")


def for_page(pieces):
    """What the page draws of [{ name, points, corners, places, texture }], or None without any."""
    pieces = [p for p in pieces or [] if p.get("corners") and p.get("places")]
    if not pieces:
        return None
    count = sum(len(p["corners"]) // 3 for p in pieces)
    each, out = max(1, math.ceil(count / MOST)), []
    for p in pieces:
        corners = p["corners"] if each == 1 else [c for i in range(0, len(p["corners"]) - 2, 3 * each) for c in p["corners"][i:i + 3]]
        d = density_of(p["points"], p["corners"], p["places"], p.get("texture"))
        used = {c: n for n, c in enumerate(dict.fromkeys(corners))}  # an engine may give the points of all parts with each of them
        places, corners = [p["places"][c] for c in used], [used[c] for c in corners]
        out.append({"name": str(p.get("name") or "")[:60], "triangles": len(p["corners"]) // 3, "texture": p.get("texture"), "density": d, "wide": len(places) > 65535,
                    "uv": packed("f", [x for uv in places for x in uv[:2]]), "at": packed("I" if len(places) > 65535 else "H", corners)})
    return {"view": VIEW, "pieces": out, "each": each}


def given(text):
    """The same out of a hand over's file, or None."""
    try:
        got = json.loads(text or "null")
        return got if isinstance(got, dict) and isinstance(got.get("pieces"), list) and got.get("view") == VIEW else None
    except ValueError:
        return None


def too_few(asset, limits, folder):
    """[a sentence] for each part whose texture is less or more dense than the studio wants it: "limits": { "density": [5, 12] }. None where it can't be told."""
    least, most = limits["density"]
    out, pieces = [], quiet(E.layout, asset, folder)
    if not pieces:
        return None
    for p in pieces:
        d = density_of(p["points"], p["corners"], p["places"], p.get("texture"))
        if d and not least <= d[0] <= most:
            out.append("%s has %s px/cm of texture. It should be %s to %s." % (p["name"], studio.number(d[0]), studio.number(least), studio.number(most)))
    return out


class Layout:
    """Part of Session."""

    laid = None  # what the page draws

    def read_layout(self):
        """As it is now, or as it was handed over."""
        s = self.setup
        if s["source"] != "model" or s.get("compare") or self.host:
            self.laid = None
            return
        if self.item and self.reviewing:
            self.laid = given(self.handed_graphs(self.item["round"], ".layout.json"))
            if self.laid:
                return
        self.laid = None if self.absent else for_page(quiet(E.layout, self.carried.get(s["asset"], s["asset"]), self.dir))

    def on_layout(self, m):
        """The page shows it, or something else again. Somebody may have worked on the model since."""
        self.on_graph = VIEW if m.get("on") else None
        if not self.on_graph or self.reviewing or self.absent or self.host:
            return
        before = self.laid
        quiet(self.read_layout)
        if self.laid != before:
            self.again()
            self.reload = True

    def give_layout(self):
        """{ ending: text } for the files of a hand over."""
        self.read_layout()
        text = json.dumps(self.laid, separators=(",", ":")) if self.laid else ""
        return {".layout.json": text} if 0 < len(text) <= MOST_BYTES else {}
