# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What changed since a round that somebody has seen: values, the files behind the asset, and what stands in a level.

Every hand over writes down how it is at that moment ("….facts.json" beside it). Two of them side by side say what changed, so
nobody has to remember it, and an older version of the asset is never needed.
"""
from . import setup as S
from .engine import ENGINE as E
from .files import quiet

MOST = 20000   # things of a level that are written down
LINES = 400    # that a person gets to see


def assets(setup):
    return [x["asset"] for x in S.compared(setup)] or list(setup.get("sheet") or []) or [setup["asset"]] + list(setup.get("group") or [])


def facts(setup, stage=None):
    """stage: where the review stands, which knows what other assets have at this moment. { values: { name: as a person reads it }, files: { asset: letters }, level: { id: { name, what, at, turn, size } } }"""
    def now(v):
        return v["value"] if not stage or S.effect_name(v["name"]) else quiet(stage.now, v["name"], v["value"])
    out = {"v": 1, "values": {v["name"]: S.shown(now(v)) for v in setup.get("values") or []}, "files": {}, "level": {}}
    if setup["source"] in ("page", "text", "game"):
        return out
    if setup["source"] == "level":
        out["level"] = dict(list((quiet(E.standing) or {}).items())[:MOST])
        return out
    for a in assets(setup):
        out["files"].update(quiet(E.marks, a) or {})
    return out


def clean(raw):
    """The same as somebody else's file has it: only what has the right form gets in."""
    if not isinstance(raw, dict):
        return None
    text = lambda v, most=200: str(v)[:most]
    nums = lambda v: [S.number(x, 0.0) for x in v[:3]] if isinstance(v, list) and len(v) == 3 else None
    part = lambda k: list(raw[k].items())[:MOST] if isinstance(raw.get(k), dict) else []
    return {"values": {text(k): text(v) for k, v in part("values")}, "files": {text(k): text(v, 80) for k, v in part("files")},
            "level": {text(k, 500): {"name": text(v.get("name")), "what": text(v.get("what")), "at": nums(v.get("at")), "turn": nums(v.get("turn")), "size": nums(v.get("size")), "mark": text(v.get("mark") or "", 80)} for k, v in part("level") if isinstance(v, dict)}}


def _near(a, b, by):
    return a is None or b is None or all(abs(x - y) <= by for x, y in zip(a, b))


def _turned(a, b):
    return a is not None and b is not None and any(abs((x - y + 180.0) % 360.0 - 180.0) > 0.05 for x, y in zip(a, b))


def between(was, now):
    """[{ kind, what, text, id }]: kind is value, file or level, text what happened to it, id a thing that stands in the level now."""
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
    if was["level"] and now["level"]:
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


def words(changes, since):
    """For the page: { count, since, rows }"""
    return {"count": len(changes), "since": since, "rows": changes[:LINES], "more": max(0, len(changes) - LINES)}
