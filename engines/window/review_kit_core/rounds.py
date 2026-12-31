# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What the files of a handed-over review come to: whose turn it is, since when, and what was said. Plain Python, nothing from
any engine in it, so a build machine can use it too (overview.py). team.py says what the files are."""
import datetime
import json
import os
import re

KINDS = ("handed", "answer", "closed")
VERDICTS = {"approved": "approved it", "approved-with-changes": "approved it with changes", "changes-required": "asks for changes"}
EVENT = re.compile(r"(\d{8}T\d{9}Z)-[a-z0-9-]{1,40}-(%s)\.json" % "|".join(KINDS))
ID = r"[^\W_][\w\-]{0,60}"
TASK = r"[\w#][\w\-#/.:]{0,60}"
SOURCES = {"effect": "Effect", "sequence": "Level sequence", "game": "Shot from the game", "animation": "Animation", "model": "Model", "material": "Material", "sound": "Sound", "picture": "Texture",
           "screen": "Interface screen", "level": "Level", "data": "Gameplay values", "page": "Review page", "text": "Text"}


def same(a, b):
    return " ".join(str(a or "").split()).casefold() == " ".join(str(b or "").split()).casefold()


def and_(names):
    names = list(names)
    return names[0] if len(names) == 1 else "%s and %s" % (", ".join(names[:-1]), names[-1]) if names else ""


def when(stamp):
    return datetime.datetime.strptime(stamp[:-1] + "000", "%Y%m%dT%H%M%S%f").replace(tzinfo=datetime.timezone.utc)


def _text(v, most):
    return " ".join("".join(c if c.isprintable() else " " for c in str(v if v is not None else "")).split())[:most]


def _whole(v, least, most):
    try:
        return max(least, min(most, int(float(v))))
    except (TypeError, ValueError, OverflowError):
        return least


def clean_event(raw, name):
    """One event as it may be used: somebody may have written it with another version, or by hand. None when it is no event."""
    if not isinstance(raw, dict) or raw.get("v") != 1:
        return None
    stamp, kind = EVENT.fullmatch(name).groups()
    lines = lambda v: [_text(x, 400) for x in v[:40]] if isinstance(v, list) else []
    to, checks, task = raw.get("to"), raw.get("checks"), raw.get("task")
    return {"stamp": stamp, "kind": kind, "file": name, "who": _text(raw.get("who"), 40) or "Guest", "at": _text(raw.get("at"), 40), "round": _whole(raw.get("round"), 1, 999),
            "to": [_text(n, 40) for n in to if _text(n, 40)][:20] if isinstance(to, list) else [], "note": str(raw.get("note") or "")[:2000], "name": _text(raw.get("name"), 80),
            "source": raw["source"] if raw.get("source") in SOURCES else "effect", "asset": _text(raw.get("asset"), 300), "level": _text(raw.get("level"), 300), "mark": _text(raw.get("mark"), 2000) or None,
            "verdict": raw["verdict"] if raw.get("verdict") in VERDICTS else None, "notes": _whole(raw.get("notes"), 0, 100000), "high": _whole(raw.get("high"), 0, 100000), "task": task if isinstance(task, str) and re.fullmatch(TASK, task) else "",
            "checks": {"bad": lines(checks.get("bad")), "warn": lines(checks.get("warn")), "count": _whole(checks.get("count"), 0, 100000)} if isinstance(checks, dict) else None, "plugin": _text(raw.get("plugin"), 20), "pictures": raw.get("pictures") is True, "account": _text(raw.get("account"), 60),
            "batch": _batch(raw.get("batch"))}


def _batch(raw):
    """Which others it was handed over with: { id, name, n, of }, or None for one by itself."""
    if not isinstance(raw, dict) or not re.fullmatch(ID, str(raw.get("id"))):
        return None
    of = _whole(raw.get("of"), 1, 999)
    return {"id": raw["id"], "name": _text(raw.get("name"), 80) or "%d together" % of, "n": _whole(raw.get("n"), 1, of), "of": of}


def together(items):
    """[(batch, [its reviews, in their order])] of the ones that were handed over with others."""
    out = {}
    for i in items:
        if i["batch"]:
            out.setdefault((i["batch"]["id"], i["from"]), []).append(i)
    return [(them[0]["batch"], sorted(them, key=lambda i: i["batch"]["n"])) for them in out.values()]


def newer(raw):
    """Whether a later version of the plugin wrote this, in a form that this one can't know."""
    return isinstance(raw, dict) and isinstance(raw.get("v"), int) and raw["v"] > 1


def state_of(id_, events):
    """What all of it comes to. events: oldest first. None without a hand over."""
    handed = [e for e in events if e["kind"] == "handed"]
    if not handed:
        return None
    now = handed[-1]
    answers = {}
    for e in events:
        if e["kind"] == "answer" and e["round"] == now["round"]:
            answers.pop(next((k for k in answers if same(k, e["who"])), None), None)
            answers[e["who"]] = e
    has = lambda n: any(same(n, k) for k in answers)
    says = lambda *v: [k for k, e in answers.items() if e["verdict"] in v]
    since = lambda names: max([answers[n]["stamp"] for n in names] or [now["stamp"]])
    out = {"id": id_, "name": now["name"] or "Review", "source": now["source"], "from": handed[0]["who"], "to": now["to"], "round": now["round"], "note": now["note"], "at": events[-1]["at"], "since": now["stamp"],
           "level": now["level"], "handed": now, "all": handed, "events": events, "answers": answers, "waits": [n for n in now["to"] if not has(n)], "last": events[-1]["stamp"],
           "batch": next((e["batch"] for e in reversed(handed) if e["batch"]), None)}
    closed = [e for e in events if e["kind"] == "closed" and e["stamp"] > now["stamp"]]
    if closed:
        return dict(out, state="closed", since=closed[-1]["stamp"], words="Closed by %s" % closed[-1]["who"])
    who = says("changes-required")
    if who:
        return dict(out, state="changes", since=since(who), words="%s %s for changes" % (and_(who), "asks" if len(who) == 1 else "ask"))
    if out["waits"]:
        return dict(out, state="waiting", words="Waiting for %s" % and_(out["waits"]))
    if says(None):
        return dict(out, state="notes", since=since(says(None)), words="%s sent notes" % and_(says(None)))
    # a name is only what somebody typed, so an approval from the author's own computer account is said to be that
    own = [k for k, e in answers.items() if e["account"] and same(e["account"], now["account"])]
    return dict(out, state="approved", since=since(answers), own=own, words="Approved%s by %s%s" % (" with changes" if says("approved-with-changes") else "", and_(answers), ", on %s's own account" % now["who"] if own else ""))


def signed(item):
    """Who answered, and the accounts of their computers: "Kim (kim.lee), Sam (srivera)". "" before anybody did."""
    return ", ".join("%s (%s)" % (k, e["account"]) if e["account"] and not same(k, e["account"]) else k for k, e in item["answers"].items())


def waits_for(item):
    """The people whose turn it is."""
    return item["waits"] if item["state"] == "waiting" else [item["from"]] if item["state"] in ("changes", "notes") else []


def todo(item, me):
    return any(same(me, n) for n in waits_for(item))


def read_all(folder):
    """Every review in a team's folder, for a program that has no window."""
    out = []
    for id_ in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        at = os.path.join(folder, id_)
        if not re.fullmatch(ID, id_) or not os.path.isdir(at):
            continue
        events = []
        for name in sorted(n for n in os.listdir(at) if EVENT.fullmatch(n)):
            try:
                with open(os.path.join(at, name), encoding="utf-8") as f:
                    e = clean_event(json.load(f), name)
            except (OSError, ValueError):
                continue
            if e:
                events.append(e)
        item = state_of(id_, events)
        if item:
            out.append(item)
    return out
