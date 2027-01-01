# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What changed since a round that somebody has seen: values, the files behind the asset, and what stands in a level.

Every hand over writes down how it is at that moment ("….facts.json" beside it). Two of them side by side say what changed, so
nobody has to remember it, and an older version of the asset is never needed.
"""
import hashlib
import re
import zlib

from . import setup as S
from . import studio
from .engine import ENGINE as E
from .files import quiet

MOST = 20000   # of a kind that are written down
FULL = 5000    # things of a level that are written down with all there is to say. Of a larger one it is some letters for each: 32 in place of 200
CROWD = 500000
LINES = 400    # that a person gets to see


def assets(setup):
    return [x["asset"] for x in S.compared(setup)] or list(setup.get("sheet") or []) or [setup["asset"]] + list(setup.get("group") or [])


def facts(setup, stage=None, costs=None):
    """stage: where the review stands, which knows what other assets have at this moment. { values: { name: as a person reads it }, files: { asset: letters }, level: { id: { name, what, at, turn, size } } }
    costs: { asset: { triangles, particles, … } }, where somebody counted."""
    def now(v):
        return v["value"] if not stage or S.effect_name(v["name"]) else quiet(stage.now, v["name"], v["value"])
    out = {"v": 1, "values": {v["name"]: S.shown(now(v)) for v in setup.get("values") or []}, "files": {}, "level": {}}
    if setup["source"] in ("page", "text", "game"):
        return out
    if setup["source"] == "level":
        there = quiet(E.standing) or {}
        out.update({"level": there} if len(there) <= FULL else {"crowd": packed(there)})
        return out
    for a in assets(setup):
        out["files"].update(quiet(E.marks, a) or {})
    if costs:
        out["costs"] = costs
    return out


PARTS = ("at", "turn", "size", "what", "mark")


def packed(level):
    """Many things as one text: 12 letters of each one's name in the level, and 4 for each of its PARTS, or ---- where that isn't known."""
    few = lambda v: "%04x" % (zlib.crc32(repr(v).encode("utf-8")) & 0xFFFF) if v else "----"
    nums = lambda v, to=2: [round(float(x), to) + 0.0 for x in v] if v else None
    return "".join(key(id_) + few(nums(x.get("at"))) + few(nums(x.get("turn"))) + few(nums(x.get("size"), 4)) + few(x.get("what")) + few(x.get("mark")) for id_, x in list(level.items())[:CROWD])


def key(id_):
    return hashlib.blake2b(id_.encode("utf-8"), digest_size=6).hexdigest()


def apart(crowd):
    return {crowd[n:n + 12]: crowd[n + 12:n + 32] for n in range(0, len(crowd), 32)}


def clean(raw):
    """The same as somebody else's file has it: only what has the right form gets in."""
    if not isinstance(raw, dict):
        return None
    text = lambda v, most=200: str(v)[:most]
    nums = lambda v: [S.number(x, 0.0) for x in v[:3]] if isinstance(v, list) and len(v) == 3 else None
    part = lambda k: list(raw[k].items())[:MOST] if isinstance(raw.get(k), dict) else []
    crowd = raw.get("crowd") if isinstance(raw.get("crowd"), str) and len(raw["crowd"]) <= 32 * CROWD and re.fullmatch(r"(?:[0-9a-f]{12}[0-9a-f-]{20})*", raw["crowd"]) else ""
    level = part("level")
    if len(level) >= MOST:  # an older version left the rest out, and which ones those were changes with the first that is deleted
        level = []
    return {"values": {text(k): text(v) for k, v in part("values")}, "files": {text(k): text(v, 80) for k, v in part("files")}, "crowd": crowd,
            "costs": {text(a): {k: S.number(v, 0.0) for k, v in x.items() if k in studio.LIMITS} for a, x in part("costs") if isinstance(x, dict)},
            "level": {text(k, 500): {"name": text(v.get("name")), "what": text(v.get("what")), "at": nums(v.get("at")), "turn": nums(v.get("turn")), "size": nums(v.get("size")), "mark": text(v.get("mark") or "", 80)} for k, v in level if isinstance(v, dict)}}


def _near(a, b, by):
    return a is None or b is None or all(abs(x - y) <= by for x, y in zip(a, b))


def _turned(a, b):
    return a is not None and b is not None and any(abs((x - y + 180.0) % 360.0 - 180.0) > 0.05 for x, y in zip(a, b))


def between(was, now):
    """[{ kind, what, text, id }]: kind is value, file, cost or level, text what happened to it, id a thing that stands in the level now."""
    out = []
    add = lambda kind, what, text, id_=None: out.append(dict({"kind": kind, "what": what, "text": text}, **({"id": id_} if id_ else {})))
    for n, v in now["values"].items():
        if n in was["values"] and was["values"][n] != v:
            add("value", S.short(n), "%s, was %s" % (v, was["values"][n]))
    name = lambda a: a.rsplit("/", 1)[-1].split(".")[0]
    if was["files"] and now["files"]:
        for a, m in now["files"].items():
            if a not in was["files"]:
                add("file", name(a), "is used now")
            elif was["files"][a] != m:
                add("file", name(a), "was changed")
        for a in was["files"]:
            if a not in now["files"]:
                add("file", name(a), "is used no more")
    for a, x in now["costs"].items():
        for k, v in x.items():
            old = was["costs"].get(a, {}).get(k)
            if old and v != old and (k != "particles" or abs(v - old) > 0.05 * old):  # an effect rolls dice: it never has quite the same
                add("cost", name(a), "%s %s, was %s" % (studio.number(v), studio.LIMITS[k], studio.number(old)))
    if was["crowd"] or now["crowd"]:
        old, new = (apart(x["crowd"] or packed(x["level"])) for x in (was, now))
        if old and new:
            out += among(old, new)
    elif was["level"] and now["level"]:
        for k, x in now["level"].items():
            old = was["level"].get(k)
            if not old:
                add("level", x["name"], "is new", k)
                continue
            did = [w for w, yes in (("moved", not _near(old["at"], x["at"], 0.01)), ("turned", _turned(old["turn"], x["turn"])), ("has another size", not _near(old["size"], x["size"], 0.0001))) if yes]
            if old["what"] != x["what"]:
                did.append("is %s, was %s" % (name(x["what"]) or "something else", name(old["what"]) or "something else"))
            if not did and old.get("mark") and x.get("mark") and old["mark"] != x["mark"]:
                did.append("was changed")
            if did:
                add("level", x["name"], ", ".join(did), k)
        for k, x in was["level"].items():
            if k not in now["level"]:
                add("level", x["name"], "is gone")
    return out


def among(old, new):
    """between() for a large level, where only letters were written down: what a thing is called comes from the level that is open."""
    did, gone = {}, sum(1 for k in old if k not in new)
    for k, x in new.items():
        y = old.get(k)
        if x != y:
            parts = [n for n in range(5) if y and "----" not in (x[4 * n:4 * n + 4], y[4 * n:4 * n + 4]) and x[4 * n:4 * n + 4] != y[4 * n:4 * n + 4]]
            text = ", ".join(("moved", "turned", "has another size", "is another one now")[n] for n in parts if n < 4) or ("was changed" if parts else "" if y else "is new")
            if text:
                did[k] = text
    here = {key(id_): (id_, x["name"]) for id_, x in (quiet(E.standing) or {}).items()} if did else {}
    out = [{"kind": "level", "what": here[k][1], "text": text, "id": here[k][0]} for k, text in did.items() if k in here]
    for count, text in ((len(did) - len(out), ("was changed and isn't loaded here", "were changed and aren't loaded here")), (gone, ("is gone", "are gone"))):
        if count:
            out.append({"kind": "level", "what": "1 thing" if count == 1 else "%d things" % count, "text": text[count > 1]})
    return out


def words(changes, since):
    """For the page: { count, since, rows }"""
    return {"count": len(changes), "since": since, "rows": changes[:LINES], "more": max(0, len(changes) - LINES)}
