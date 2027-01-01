# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What a moment costs, for what is made of particles: how many there are on each frame, in which part of the effect, and where the most are.

The engine counts while the review steps and plays (Stage.counts), so this costs nothing of its own. "Play it through" counts the frames that
nobody has been on yet, a few at each turn of the editor. A studio sets how many there may be ("limits": { "particles": 800 }).

And the editor's own ways to show what costs (Stage.ways), like where something is drawn over itself: the viewport shows it, and so do the
pictures to note on. What goes out to others, a page or a kept look, is always as the game shows it."""
import time

from . import setup as S
from . import since, studio
from .engine import ENGINE as E
from .files import quiet
from .together import LIVE

BUDGET = 0.012   # seconds of one turn of the editor
LONGEST = 2.0    # seconds, where somebody waits for the answer
SAY_EVERY = 0.1  # seconds, while it plays


class Cost:
    """The part of a Session that counts."""
    counting = None        # what "Play it through" is at: { the page's own words, "at": the next frame }
    told = (None, {}, 0.0)  # the version and its values, what the page knows of its frames, and when that was
    usual = {}             # { asset: { particles } } as the project has it, while it is shown as others have it
    quality = None         # the way, where it is how others have it: then it costs something else
    way = None             # how it is shown, where that isn't as the game shows it

    def on_way(self, m):
        way = m.get("id") if m.get("id") in self.all_ways() else None
        if way != self.way and not self.run:
            self.show_as(way)

    def all_ways(self):
        return {x["id"]: x for x in quiet(self.stage.ways) or []}

    def show_as(self, way):
        other = way if (self.all_ways().get(way) or {}).get("quality") else None
        if other and not self.quality and not self.stage.soon:
            self.usual = quiet(self.count_up, True) or {}  # what it costs as the project has it, for somebody who hands it over from here
        self.quality = other
        self.way, self.have = way, {}
        left = self.stage.see(way)
        if left:
            self.tell(left)
        self.say_to_page({"is": "way", "id": way})
        self.say_to_page({"is": "forget"})
        LIVE.other_effect(self)
        self.want = self.want or self.now

    def limit_of(self, asset):
        most = (studio.of(asset, "limits") or {}).get("particles")
        return most if isinstance(most, (int, float)) else None

    def tell_counts(self, m, whole=False):
        """The frames that were counted since the last time go to the page."""
        got, of = self.stage.counts(), (m.get("option"), m.get("vals"), self.quality)
        knows, at = self.told[1] if self.told[0] == of else {}, self.told[2]
        new = {f: parts for f, parts in (got or {}).items() if knows.get(f) != parts}
        now = time.monotonic()
        if not got or not (new or whole) or (m.get("playing") and not whole and now - at < SAY_EVERY):
            return
        self.told = (of, dict(got), now)
        self.say_to_page({"is": "cost", "option": of[0], "vals": of[1], "quality": of[2], "frames": new, "whole": whole, "limit": self.limit_of(S.asset_of(self.setup, m.get("of"))["asset"])})

    def on_cost(self, m):
        """Every frame of the version on screen, with the values it has there."""
        if self.now and not self.remote and not self.run:
            self.counting = dict(self.now, at=0, playing=False)
            self.told = (None, {}, 0.0)

    def count_tick(self):
        c, end = self.counting, time.monotonic() + BUDGET
        if not self.now or any(c.get(k) != self.now.get(k) for k in ("option", "vals")):  # they went on to something else
            self.counting = None
            return
        while c["at"] < self.setup["frames"]:
            self.put(dict(c, frame=c["at"]))
            if self.stage.waits():  # it isn't ready yet: the same frame again in a moment
                return
            c["at"] += 1
            if time.monotonic() > end:
                return
        self.counting, self.want = None, self.want or self.now
        self.tell_counts(c, True)

    def count_up(self, all_=False):
        """{ asset: { particles } } for the ones that the studio has a limit for, or all: played through once, as the project has them."""
        s, out = self.setup, {}
        if self.quality or self.stage.soon:  # the engine needs another turn until it is as usual again
            if self.quality:
                self.show_as(None)
            return {a: x for a, x in self.usual.items() if all_ or self.limit_of(a)}
        if s["source"] != "effect" or self.remote or self.run or self.absent:
            return out
        for x in S.compared(s) or [{"id": None, "asset": s["asset"]}]:
            if not all_ and not self.limit_of(x["asset"]):
                continue
            end = time.monotonic() + LONGEST
            values, flight = S.values_from(s, S.tokens_with(s, x["values"]) if x.get("values") else {})
            for f in range(s["frames"]):
                self.stage.go(f, values, flight, x["id"])
                if time.monotonic() > end:
                    break
            got = self.stage.counts()
            if got:
                out[x["asset"]] = {"particles": max(sum(parts.values()) for parts in got.values())}
        if out and self.job:  # a picture was on its way: it is taken again, of the right moment
            j = self.job
            self.start(j["x"], j["size"], time.monotonic())
        elif out:
            self.want = self.want or self.now
        return out

    def costs(self):
        """{ asset: what can be counted of it }, for what is handed over: the next round says what got more or less."""
        counted = quiet(self.count_up, True) or {}
        return {a: {k: v for k, v in dict(quiet(E.measured, a) or {}, **counted.get(a, {})).items() if k in studio.LIMITS and isinstance(v, (int, float)) and 0 < v < 1e9} for a in since.assets(self.setup)[:S.MOST_ON_SHEET]}
