# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Reviews that go from one person to another without both being there: an artist hands one over, a lead answers later.

They travel with the project, in ReviewKit/team, so whatever already brings everybody the project's files brings the reviews
too: Perforce, Git, or a folder that the studio shares (ReviewKit/settings.json, {"team": "//server/reviews"}). No server of
ours, no account, and nothing leaves the studio.

Each review has a folder there and each thing somebody did is a new file in it. A file is never changed after it was written:
two people can answer at the same moment, nothing has to be checked out, and there is never a conflict to solve.

  <when>-<who>-handed.json     who it goes to, the round, what to look at. Beside it .setup.json, and the text of a text
  <when>-<who>-answer.json     approved, approved with changes, changes required, or only notes. Beside it .feedback.json
  <when>-<who>-closed.json     done with it
"""
import datetime
import json
import os
import re
import secrets
import shutil
import time

import unreal

from . import setup as S
from . import studio
from .editor import fingerprint, open_level, quiet, unsaved, uses, viewport_view
from .live import clean_name
from .studio import settings
from .together import LIVE

KINDS = ("handed", "answer", "closed")
VERDICTS = {"approved": "approved it", "approved-with-changes": "approved it with changes", "changes-required": "asks for changes"}
EVENT = re.compile(r"(\d{8}T\d{9}Z)-[a-z0-9-]{1,40}-(%s)\.json" % "|".join(KINDS))
EVERY = 4.0        # seconds between two looks through the folder
AT_ONCE = 0.004    # seconds of a turn of the editor that a look may take
MOST_ASKED = 300   # files that source control is asked about before a review goes out
MOST_FILE = 64 * 1024 * 1024
SYNCS = ("Perforce", "Subversion")  # Git can only get everything at once: that is not ours to start
SPOT = {"pin": "pin", "pen": "stroke", "loop": "loop around", "cross": "cross out", "arrow": "arrow", "span": "note on a stretch", "box": "box around", "text": "text written on", "measure": "measurement", "words": "words"}


def same(a, b):
    return " ".join(str(a or "").split()).casefold() == " ".join(str(b or "").split()).casefold()


def and_(names):
    names = list(names)
    return names[0] if len(names) == 1 else "%s and %s" % (", ".join(names[:-1]), names[-1]) if names else ""


def place():
    """Where the reviews of this project's people are."""
    from .session import results_folder
    kept = settings().get("team")
    if isinstance(kept, str) and kept.strip():
        project = os.path.dirname(results_folder())
        name = os.path.splitext(os.path.basename(str(unreal.Paths.get_project_file_path())))[0] or "project"
        return os.path.join(os.path.normpath(os.path.join(project, os.path.expanduser(kept.strip()))), S.slug(name))
    return os.path.join(results_folder(), "team")


# ---------- source control ----------

def control():
    """Unreal's source control, where the team's folder is a part of it. None where people share a folder, or use none."""
    from .session import results_folder
    it = getattr(unreal, "SourceControl", None)
    inside = os.path.normcase(os.path.abspath(place())).startswith(os.path.normcase(os.path.abspath(results_folder())))
    return it if it and inside and quiet(it.is_enabled) and quiet(it.is_available) else None


def provider():
    it = control()
    return str(quiet(it.current_provider) or "source control") if it else ""


def deliver(files, words, submit):
    """Brings new files to the others. Returns a sentence about it."""
    it, name = control(), provider()
    if not it:
        shared = bool(settings().get("team"))
        return "It's in the shared folder." if shared else "It's in the project's ReviewKit/team folder: it reaches them with the project's files."
    files = [f.replace("\\", "/") for f in files]
    if not it.mark_files_for_add(files, True):
        return "%s did not take the new files (%s), so submit ReviewKit/team yourself." % (name, it.last_error_msg())
    if not submit:
        return "The new files are marked for add in %s: they reach the others when you submit them." % name
    if not it.check_in_files(files, words, True):
        return "%s did not submit it: %s. The files are marked for add, so submit ReviewKit/team yourself." % (name, it.last_error_msg())
    return "It's committed. Push, and they have it." if name.startswith("Git") else "It's submitted to %s." % name


def get_latest():
    """Only the reviews: nothing else of the project is touched."""
    it = control()
    if not it or provider() not in SYNCS:
        raise S.Problem("Get the project's latest the way you always do, and new reviews appear here.")
    os.makedirs(place(), exist_ok=True)
    if not it.sync_file(place().replace("\\", "/"), True):
        raise S.Problem("%s could not get them: %s" % (provider(), it.last_error_msg()))


# ---------- the version somebody looked at ----------

def shown(setup):
    return [x["asset"] for x in S.compared(setup)] or list(setup.get("sheet") or []) or [setup["asset"]]


def mark_of(setup):
    """The same letters for the same files, in whatever level. None where that can't be told."""
    from .pages import project
    if setup["source"] in ("page", "text"):
        from .session import hash_of
        path = os.path.join(project(), setup["asset"])
        with open(path, "rb") as f:
            return "%08x" % hash_of(f.read().replace(b"\r\n", b"\n"))
    if setup["source"] == "level":
        return None
    marks = [fingerprint(a, level="") for a in shown(setup)]
    return "+".join(marks) if all(marks) else None


def not_there_yet(setup):
    """What of this review the others would not have: (not saved, saved but not submitted), as names."""
    if setup["source"] in ("page", "text", "level", "game"):
        return [], []
    packages, short = [], lambda p: p.rsplit("/", 1)[-1]
    for a in shown(setup):
        packages += [p for p in uses(a) if p not in packages]
    dirty = unsaved()
    it = control()
    states = (quiet(it.query_file_states, packages[:MOST_ASKED], True) or []) if it else []
    mine = [p for p, s in zip(packages, states) if s.is_valid and (s.is_added or s.is_modified or s.is_checked_out or not s.is_source_controlled)]
    return [short(p) for p in packages if p in dirty], [short(p) for p in mine]


# ---------- the folder ----------

def state_of(id_, events):
    """What all of it comes to: whose turn it is, and what was said. events: oldest first. None without a hand over."""
    handed = [e for e in events if e["kind"] == "handed"]
    if not handed:
        return None
    now = handed[-1]
    answers = {}
    for e in events:
        if e["kind"] == "answer" and e.get("round") == now["round"]:
            answers.pop(next((k for k in answers if same(k, e["who"])), None), None)
            answers[e["who"]] = e
    has = lambda n: any(same(n, k) for k in answers)
    says = lambda *v: [k for k, e in answers.items() if e.get("verdict") in v]
    out = {"id": id_, "name": now.get("name") or "Review", "source": now.get("source"), "from": handed[0]["who"], "to": now["to"], "round": now["round"], "note": now.get("note") or "", "at": events[-1]["at"],
           "level": now.get("level") or "", "handed": now, "all": handed, "events": events, "answers": answers, "waits": [n for n in now["to"] if not has(n)], "last": events[-1]["stamp"]}
    closed = [e for e in events if e["kind"] == "closed" and e["stamp"] > now["stamp"]]
    if closed:
        return dict(out, state="closed", words="Closed by %s" % closed[-1]["who"])
    if says("changes-required"):
        who = says("changes-required")
        return dict(out, state="changes", words="%s %s for changes" % (and_(who), "asks" if len(who) == 1 else "ask"))
    if out["waits"]:
        return dict(out, state="waiting", words="Waiting for %s" % and_(out["waits"]))
    if says(None):
        return dict(out, state="notes", words="%s sent notes" % and_(says(None)))
    late = says("approved-with-changes")
    return dict(out, state="approved", words="Approved%s by %s" % (" with changes" if late else "", and_(answers)))


def todo(item, me):
    """Whether it is this person's turn."""
    return (item["state"] == "waiting" and any(same(me, n) for n in item["waits"])) or (item["state"] in ("changes", "notes") and same(me, item["from"]))


class Shelf:
    """The reviews in the team's folder. Looks through it a little at every turn of the editor, however many there are."""

    def __init__(self):
        self.items, self.heads, self.going, self.ended, self.where = {}, {}, None, -1e9, None

    def tick(self):
        now = time.monotonic()
        if not self.going:
            if now - self.ended < EVERY:
                return
            self.going = self.look()
        try:
            while time.monotonic() - now < AT_ONCE:
                next(self.going)
        except StopIteration:
            self.going, self.ended = None, time.monotonic()
        except OSError:  # the server is away for a moment
            self.going, self.ended = None, time.monotonic() + 10

    def all(self):
        """Looks through all of it now."""
        for _ in self.look():
            pass
        return self.items

    def look(self):
        where, there = place(), set()
        if where != self.where:
            self.where, self.items, self.heads = where, {}, {}
        folders = [d.name for d in os.scandir(where) if re.fullmatch(S.NAME, d.name) and d.is_dir()] if os.path.isdir(where) else []
        for id_ in folders:
            there.add(id_)
            self.read(id_, there)
            yield
        self.heads = {k: v for k, v in self.heads.items() if k in there}
        self.items = {k: v for k, v in self.items.items() if k in there}

    def read(self, id_, there=None):
        from .session import read_json
        folder, new = os.path.join(place(), id_), False
        names = sorted(n for n in (os.listdir(folder) if os.path.isdir(folder) else []) if EVENT.fullmatch(n))
        for name in names:
            path = "%s/%s" % (id_, name)
            if there is not None:
                there.add(path)
            if path not in self.heads:
                e = clean_event(read_json(os.path.join(folder, name)), name)
                if e:  # half a file is read again the next time
                    self.heads[path], new = e, True
        events = [self.heads["%s/%s" % (id_, n)] for n in names if "%s/%s" % (id_, n) in self.heads]
        if new or id_ not in self.items or len(events) != len(self.items[id_]["events"]):
            item = state_of(id_, events)
            if item:
                self.items[id_] = item
            else:
                self.items.pop(id_, None)
        return self.items.get(id_)

    def add(self, id_, kind, who, files=None, **more):
        """Writes down one thing somebody did. files: { ending: text or bytes }. Returns the paths of the new files."""
        from .session import put, write
        folder, item = os.path.join(place(), id_), self.items.get(id_)
        at = datetime.datetime.now(datetime.timezone.utc)
        if item:  # after everything that is there, also when this computer's clock is behind
            at = max(at, when(item["last"]) + datetime.timedelta(milliseconds=1))
        stamp = at.strftime("%Y%m%dT%H%M%S") + "%03dZ" % (at.microsecond // 1000)
        base, paths = os.path.join(folder, "%s-%s-%s" % (stamp, S.slug(who, 40), kind)), []
        for ending, data in (files or {}).items():
            path = os.path.join(folder, ending) if "/" in ending else base + ending
            put(path, data.encode("utf-8") if isinstance(data, str) else data)
            paths.append(path)
        write(base + ".json", json.dumps(dict(more, v=1, kind=kind, who=who, at=at.strftime("%Y-%m-%dT%H:%M:%SZ")), indent=1, ensure_ascii=False))  # last: who sees it finds the rest there
        self.read(id_)
        return paths + [base + ".json"]

    def beside(self, id_, event, ending):
        """What was written with an event, as text. None when it isn't there."""
        try:
            with open(os.path.join(place(), id_, event["file"][:-5] + ending), encoding="utf-8") as f:
                return f.read()
        except (OSError, UnicodeDecodeError):
            return None

    def doc(self, id_, event):
        try:
            out = json.loads(self.beside(id_, event, ".feedback.json") or "")
            return out if isinstance(out, dict) else None
        except ValueError:
            return None

    def people(self):
        """Everybody who ever took part, who did so last first."""
        out = []
        for item in sorted(self.items.values(), key=lambda i: i["last"], reverse=True):
            for n in [item["from"]] + item["to"] + list(item["answers"]):
                if not any(same(n, x) for x in out):
                    out.append(n)
        return out


SHELF = Shelf()


def when(stamp):
    return datetime.datetime.strptime(stamp[:-1] + "000", "%Y%m%dT%H%M%S%f").replace(tzinfo=datetime.timezone.utc)


def clean_event(raw, name):
    """One event as it may be used: somebody may have written it with another version, or by hand."""
    if not raw or raw.get("v") != 1:
        return None
    stamp, kind = EVENT.fullmatch(name).groups()
    text = lambda v, most: " ".join(str(v or "").split())[:most]
    return {"stamp": stamp, "kind": kind, "file": name, "who": clean_name(raw.get("who")), "at": text(raw.get("at"), 40), "round": max(1, min(999, int(S.number(raw.get("round"), 1)))),
            "to": [clean_name(n) for n in raw.get("to") or [] if str(n).strip()][:20], "note": str(raw.get("note") or "")[:2000], "name": text(raw.get("name"), 80), "source": raw.get("source") if raw.get("source") in S.SOURCES + ("page", "text") else "effect",
            "level": text(raw.get("level"), 300), "mark": text(raw.get("mark"), 2000) or None, "verdict": raw.get("verdict") if raw.get("verdict") in VERDICTS else None, "notes": max(0, int(S.number(raw.get("notes"), 0))),
            "task": raw["task"] if isinstance(raw.get("task"), str) and re.fullmatch(studio.TASK, raw["task"]) else "", "checks": clean_checks(raw.get("checks"))}


def clean_checks(raw):
    lines = lambda v: [" ".join(str(x).split())[:400] for x in v[:40]] if isinstance(v, list) else []
    return {"bad": lines(raw.get("bad")), "warn": lines(raw.get("warn")), "count": max(0, int(S.number(raw.get("count"), 0)))} if isinstance(raw, dict) else None


# ---------- what was said the last time, for the page ----------

def notes_in(doc):
    marks = [m for f in (doc.get("options") or {}).values() if isinstance(f, dict) for m in f.get("marks") or []]
    return len(marks) + sum(1 for f in (doc.get("options") or {}).values() if isinstance(f, dict) and f.get("note")) + bool(doc.get("overall"))


def last_round(doc, back, who, number, message=""):
    """Your notes from the round before and what was answered to each, in the form the page takes (its lastRound).
    doc: what you sent. back: what the author did with it: answers under your notes, and notes marked as settled."""
    said = {}
    for x in (back or {}).get("team") or []:
        name, _, ref = str(x.get("on") or "").partition(":")
        if same(name, who):
            said[ref] = x

    def answer(ref):
        x = said.get(ref) or {}
        text = "\n".join(str(r.get("text") or "") for r in x.get("replies") or [])
        done = bool((x.get("resolved") or {}).get("done"))
        return {"status": "done" if done else "question" if text.rstrip().endswith("?") else "answered" if text else "open", "reply": text}
    items = []
    for id_, f in (doc.get("options") or {}).items():
        label = f.get("label") or id_
        for m in f.get("marks") or []:
            ref = "%s#%s" % (id_, m.get("n"))
            on = "on " + ", ".join(m["on"]) if m.get("on") else "at %s" % m["region"] if m.get("region") else ""
            at = " @%s-%ss" % tuple(m["span"]) if isinstance(m.get("span"), list) and len(m["span"]) == 2 else " @%ss" % m["t"] if m.get("t") is not None else ""
            what = " ".join(("%s %s %s" % (m.get("meaning") or "", SPOT.get(m.get("kind"), m.get("kind") or "mark"), on)).split()) + at
            items.append(dict({"key": ref, "option": id_, "label": label, "what": what, "said": m.get("label") or ""}, **{k: m[k] for k in ("at", "t", "span", "screen", "width", "passage", "kind") if m.get(k) is not None}, **answer(ref)))
        if f.get("note"):
            items.append(dict({"key": id_ + "#note", "option": id_, "label": label, "what": "note", "said": f["note"]}, **answer(id_ + "#note")))
    if doc.get("overall"):
        items.append({"key": "overall", "option": "", "label": "Overall", "what": "", "said": doc["overall"], "status": "answered" if message else "open", "reply": message})
    return {"round": number, "items": items}


def story(item):
    """The rounds so far, for the page's own History."""
    out = []
    for n in sorted({e["round"] for e in item["all"]} - {item["round"]}):
        said = [e for e in item["events"] if e["kind"] == "answer" and e["round"] == n]
        next_ = next((e for e in item["all"] if e["round"] == n + 1), None)
        docs = [d for d in (SHELF.doc(item["id"], e) for e in said) if d]
        pick = next((d for d in docs if d.get("pick")), {})
        worst = next((v for v in ("changes-required", "approved-with-changes", "approved") if any(e["verdict"] == v for e in said)), None)
        out.append(dict({"round": n, "date": said[-1]["at"] if said else "", "pick": pick.get("pick"), "pickLabel": ((pick.get("options") or {}).get(pick.get("pick")) or {}).get("label") or "", "reviewers": [e["who"] for e in said],
                         "overall": "\n".join("%s: %s" % (d.get("reviewer") or "", d["overall"]) for d in docs if d.get("overall")), "message": next_["note"] if next_ else "", "openOnly": True}, **({"approval": worst} if worst else {})))
    return out


def extra(item, me, author):
    """What the page's config gets on top."""
    out = {"history": story(item)}
    if author:
        return out
    out.update({"from": item["from"]})
    if item["handed"]["note"]:
        out["question"] = item["handed"]["note"][:400]
    mine = [e for e in item["events"] if e["kind"] == "answer" and same(e["who"], me) and e["round"] < item["round"]]
    doc = SHELF.doc(item["id"], mine[-1]) if mine else None
    if doc:
        first = next((e for e in item["all"] if e["round"] == mine[-1]["round"] + 1), item["handed"])
        out["lastRound"] = last_round(doc, SHELF.doc(item["id"], first), me, mine[-1]["round"], first["note"])
        if not out["lastRound"]["items"]:
            del out["lastRound"]
    return out


# ---------- open one ----------

def here(setup, level):
    """The review in the level that is open. In another one than it was made in, it stands in front of the person, and its
    cameras with it."""
    if not level or level == open_level()[0] or setup["source"] in S.FLAT + ("screen", "game", "level", "sequence"):
        return False
    from .editor import M, forward, rotator
    v, was, turn = viewport_view(), setup["at"], setup["turn"]
    d = forward(rotator(*v["turn"]))
    by = v["turn"][1] - turn[1] if setup["source"] == "effect" else 0.0
    at = [v["at"][i] + d[i] * 3 * M for i in range(3)]
    setup.update(at=at, turn=[turn[0], turn[1] + by, turn[2]])
    for c in setup["cameras"]:
        c.pop("actor", None)
        x, y, z = (c["view"]["at"][i] - was[i] for i in range(3))
        r = forward(rotator(0.0, by))  # what was ahead is now there
        c["view"] = dict(c["view"], at=[at[0] + x * r[0] - y * r[1], at[1] + x * r[1] + y * r[0], at[2] + z], turn=[c["view"]["turn"][0], c["view"]["turn"][1] + by, c["view"]["turn"][2]])
    return True


def local_of(id_):
    """The author's own copy of a review that was handed over, by the folder it is in. None on another computer."""
    import glob
    from .session import folder, read_json
    return next((k for k in (dict(read_json(p) or {}, dir=os.path.dirname(p)) for p in glob.glob(folder("*", "setup.json"))) if k.get("team") == id_ and k.get("part") != "reviewer"), None)


def open_item(id_, say, reopen):
    """reopen(kept): a review of this computer."""
    from . import pages
    from .session import Session, folder
    item = SHELF.read(id_) if re.fullmatch(S.NAME, id_) else None
    if not item:
        raise S.Problem("That review is not in the project any more.")
    me, author = LIVE.me(), same(LIVE.me(), item["from"])
    kept = local_of(id_) if author else None
    if kept:
        s = reopen(kept)
    else:
        try:
            raw = json.loads(SHELF.beside(id_, item["handed"], ".setup.json") or "")
        except ValueError:
            raise S.Problem("This review is not complete here yet. Get the project's latest, then open it again.")
        if raw.get("source") in ("page", "text"):
            s = pages.open_given(raw, [SHELF.beside(id_, e, ".text.txt") for e in item["all"]], item, say)
        else:
            setup = S.from_other(raw)
            gone = [a.rsplit("/", 1)[-1] for a in shown(setup) if setup["source"] not in ("game", "level") and not unreal.EditorAssetLibrary.does_asset_exist(a)]
            if gone:
                raise S.Problem("%s %s in your project yet. Get the project's latest, then open the review again." % (and_(gone[:4]), "isn't" if len(gone) == 1 else "aren't"))
            if setup["source"] == "level" and setup["asset"] != open_level()[0]:
                raise S.Problem("This review is about the level %s. Open that level first." % setup["asset"].rsplit("/", 1)[-1])
            moved = here(setup, item["level"])
            s = Session(setup["source"], setup["asset"], setup["name"], setup["at"], setup["turn"], say=say, setup=setup)
            s.note = "%s made this in %s. Here it stands in the level you have open; open that level to see it there." % (item["from"], item["level"].rsplit("/", 1)[-1]) if moved else None
        s.dir = folder("team-" + id_)
        if setup_has_shots(s):
            for x in s.setup["shots"]:
                shutil.copytree(os.path.join(place(), id_, "shots", x["id"]), os.path.join(s.dir, x["id"]), dirs_exist_ok=True)
        if not author:
            s.setup["part"] = "reviewer"
    s.setup.update(team=id_, extra=extra(item, me, author))
    if s.setup["source"] not in ("page", "text"):
        s.setup["round"] = item["round"]
    s.reviewing = not author
    s.seen = item["last"]
    return s


def setup_has_shots(s):
    return s.setup["source"] == "game" and s.setup["shots"]


class Handed:
    """What a review can do with others who are not there now. Part of Session."""

    reviewing = False  # it was handed to this person
    seen = None        # the last thing that this window knows of

    @property
    def item(self):
        return SHELF.items.get(self.setup.get("team")) if self.setup.get("team") else None

    def team_words(self):
        """What the bar says about it."""
        item = self.item
        if not item:
            return {"is": "team", "text": "", "from": ""}
        text, kind = item["words"], item["state"]
        if self.reviewing:
            mine = next((e for k, e in item["answers"].items() if same(k, LIVE.me())), None)
            text = "From %s" % item["from"] if not mine else "You %s" % {"approved": "approved it", "approved-with-changes": "approved it with changes", "changes-required": "asked for changes"}.get(mine["verdict"], "sent notes")
            kind = kind if mine else "waiting"
        elif kind == "approved":
            mark = quiet(mark_of, self.setup)
            old = [e["who"] for e in item["answers"].values() if e["mark"] and mark and e["mark"] != mark]
            if old:
                text, kind = "Changed since %s approved it" % and_(old), "changes"
        return {"is": "team", "text": text, "kind": kind, "task": item["handed"]["task"], "tracked": bool(studio.task_page(item["handed"]["task"])), "checks": item["handed"]["checks"], "line": self.line(), "from": item["from"], "reviewing": self.reviewing, "round": item["round"], "note": item["handed"]["note"]}

    def line(self):
        """What to put into the changelist: which review it was, and what it came to."""
        item = self.item
        done = item["answers"] and item["state"] == "approved"
        last = max(item["answers"].values(), key=lambda e: e["stamp"])["at"][:10] if done else ""
        return "%s%s: %s%s, round %d" % (item["handed"]["task"] + " " if item["handed"]["task"] else "", item["name"], item["words"][:1].lower() + item["words"][1:], " on " + last if last else "", item["round"])

    def on_task(self, m):
        page = studio.task_page(self.item["handed"]["task"]) if self.item else ""
        if page:
            unreal.SystemLibrary.launch_url(page)

    def checks(self):
        """What the project itself says about what is under review, for things that are assets."""
        return studio.look_over(shown(self.setup)) if self.setup["source"] not in ("page", "text", "level", "game") else None

    def on_check(self, m):
        got = self.checks()
        self.say_to_page({"is": "checks", "checks": got or {"bad": [], "warn": [], "count": 0}})

    def team_up(self):
        """The page is there: it hears where the review stands, and the author gets what the others said."""
        item = self.item
        self.say_to_page(self.team_words())
        if not item:
            return
        if self.reviewing:
            mark, theirs = quiet(mark_of, self.setup), item["handed"]["mark"]
            if mark and theirs and mark != theirs and self.setup["source"] != "game":
                self.tell("Your project has another version of %s than %s handed over. Get the latest to see the same one." % (self.setup["name"], item["from"]), 15000)
        else:
            self.bring(item["answers"].values())

    def bring(self, events):
        for e in events:
            doc = SHELF.doc(self.item["id"], e)
            if doc:
                self.say_to_page({"is": "open", "doc": dict(doc, reviewer=e["who"], round=self.setup["round"]), "name": e["who"]})

    def team_look(self):
        """Did somebody answer, or hand over another round, while this is open?"""
        while studio.said:
            self.tell(studio.said.pop(0), 12000)
        item = self.item
        if not item or item["last"] == self.seen:
            return
        new = [e for e in item["events"] if e["stamp"] > (self.seen or "")]
        self.seen = item["last"]
        self.say_to_page(self.team_words())
        others = [e for e in new if not same(e["who"], LIVE.me())]
        if self.reviewing:
            if any(e["kind"] == "handed" for e in others):
                self.tell("%s handed over round %d. Go back to Reviews and open it again to see it." % (item["from"], item["round"]), 20000)
        else:
            answers = [e for e in others if e["kind"] == "answer" and e["round"] == item["round"]]
            self.bring(answers)
            for e in answers:
                self.tell("%s %s%s" % (e["who"], VERDICTS.get(e["verdict"], "sent notes"), ", with %d note%s" % (e["notes"], "" if e["notes"] == 1 else "s") if e["notes"] and e["verdict"] else ""), 15000)

    # ---------- the author ----------
    def on_hand(self, m):
        """The form."""
        self.on_keep(m)
        if self.setup["source"] in ("page", "text"):
            from .pages import in_project
            if not in_project(self.setup["asset"]):
                raise S.Problem("%s is outside the project, so the others don't have it. Put it in the project first." % self.setup["name"])
        item = self.item
        dirty, mine = not_there_yet(self.setup)
        checks = quiet(self.checks)
        warn = []
        if dirty:
            warn.append("Save %s first: the others get what is saved." % and_(dirty[:4]))
        if mine:
            warn.append("%s %s checked out or changed, and not submitted to %s. Submit %s too, or the others see the version from before." % (and_(mine[:4] + (["%d more" % (len(mine) - 4)] if len(mine) > 4 else [])), "is" if len(mine) == 1 else "are", provider(), "it" if len(mine) == 1 else "them"))
        self.say_to_page({"is": "hand", "me": LIVE.me(), "names": [n for n in SHELF.people() if not same(n, LIVE.me())][:12], "to": item["to"] if item else studio.of(self.setup["asset"], "reviewers") or [], "task": item["handed"]["task"] if item else "", "tracker": bool(settings().get("tracker")), "chat": bool(studio.hook()), "checks": checks, "round": self.next_round(item), "control": provider(),
                          "shared": bool(settings().get("team")), "submit": submits(), "warn": warn, "stop": bool(dirty), "state": item["words"] if item else "", "open": bool(item) and item["state"] != "closed"})

    def next_round(self, item):
        return self.setup["round"] if not item else item["round"] + 1 if item["answers"] else item["round"]

    def on_handed(self, m):
        name = LIVE.called(m.get("name"))
        to = []
        for n in re.split(r"[,;\n]", str(m.get("to") or "")):
            if n.strip() and not same(n, name) and not any(same(n, x) for x in to):
                to.append(clean_name(n))
        if not to:
            raise S.Problem("Write the name of someone else who should look at it.")
        dirty, _ = not_there_yet(self.setup)
        if dirty:
            raise S.Problem("Save %s first: the others get what is saved." % and_(dirty[:4]))
        item, s = self.item, self.setup
        round_, doc = self.next_round(item), m.get("doc") if isinstance(m.get("doc"), dict) else None
        id_ = item["id"] if item else "%s-%s-%s" % (S.slug(s["review"], 32), time.strftime("%Y%m%d"), secrets.token_hex(3))
        if s["source"] not in ("page", "text"):
            s["round"] = round_
        given, task = self.to_give(), studio.task(m.get("task"))
        if str(m.get("task") or "").strip() and not task:
            raise S.Problem("Write the task as its key, like ABC-123, or paste its address.")
        files = {".setup.json": json.dumps(given.pop("setup"), indent=1, ensure_ascii=False)}
        files.update(given)
        if doc:
            files[".feedback.json"] = json.dumps(dict(doc, reviewer=name), indent=1, ensure_ascii=False)
        words = "%sReview: %s, round %d, for %s" % (task + " " if task else "", s["name"], round_, and_(to))
        paths = SHELF.add(id_, "handed", name, files, to=to, round=round_, note=str(m.get("note") or "").strip()[:2000], name=s["name"], source=s["source"], level=open_level()[0] if self.in_level else "", mark=quiet(mark_of, s), task=task, checks=quiet(self.checks))
        remember_submit(m.get("submit"))
        told = deliver(paths, words, bool(m.get("submit")))
        studio.notify("%s would like %s to review %s%s%s" % (name, and_(to), s["name"], ", round %d" % round_ if round_ > 1 else "", " (%s)" % task if task else ""))
        item = SHELF.items[id_]
        s.update(team=id_, extra=extra(item, name, True))
        self.seen = item["last"]
        self.on_keep(m)
        self.again()
        self.reload = True
        self.note = "Handed over to %s. %s" % (and_(to), told)

    def to_give(self):
        """{ setup, and the files that go with it }"""
        s = self.setup
        out = {"setup": S.for_others(s, self.stage.view_of)}
        for x in s["shots"]:
            for name in x["files"].values():
                there = "shots/%s/%s" % (x["id"], name)
                if not self.item or not os.path.exists(os.path.join(place(), self.item["id"], *there.split("/"))):
                    with open(os.path.join(self.dir, x["id"], name), "rb") as f:
                        out[there] = f.read()
        return out

    def on_closed(self, m):
        item = self.item
        if not item:
            return
        paths = SHELF.add(item["id"], "closed", LIVE.me(), round=item["round"])
        told = deliver(paths, "Review closed: %s" % item["name"], submits())
        self.seen = self.item["last"]
        self.say_to_page(self.team_words())
        self.tell("Closed. %s" % told, 9000)

    # ---------- somebody who has only the web page ----------
    def came(self):
        """[(path, feedback)] of files that people without Unreal sent back for this review: from where a browser or a mail puts
        them, and from the project's ReviewKit folder. The newest first."""
        import glob
        from .session import read_json, results_folder
        out = []
        for place_ in (results_folder(), os.path.expanduser("~/Downloads")):
            for path in glob.glob(os.path.join(glob.escape(place_), "*feedback*.json")):
                if os.path.getsize(path) > MOST_FILE:
                    continue
                doc = read_json(path)
                if doc and doc.get("review") == self.setup["review"] and str(doc.get("reviewer") or "").strip() and not same(doc["reviewer"], LIVE.me()):
                    out.append((path, doc))
        return sorted(out, key=lambda x: -os.path.getmtime(x[0]))[:20]

    def on_came(self, m):
        now = self.setup["round"]
        self.say_to_page({"is": "came", "files": [{"n": n, "who": clean_name(d["reviewer"]), "file": os.path.basename(p), "at": int(os.path.getmtime(p)), "round": int(S.number(d.get("round"), 1)), "old": S.number(d.get("round"), 1) != now, "notes": notes_in(d)} for n, (p, d) in enumerate(self.came())]})

    def on_bring(self, m):
        """Their feedback beside yours, and with the review's own files where it was handed over."""
        path, doc = self.came()[int(S.number(m.get("n")))]
        who, item = clean_name(doc["reviewer"]), self.item
        self.say_to_page({"is": "open", "doc": doc, "name": os.path.basename(path)})
        if not item or any(same(who, k) and SHELF.doc(item["id"], e) == doc for k, e in item["answers"].items()):
            return
        verdict = doc.get("approval") if doc.get("approval") in VERDICTS else None
        paths = SHELF.add(item["id"], "answer", who, {".feedback.json": json.dumps(doc, indent=1, ensure_ascii=False)}, round=item["round"], verdict=verdict, notes=notes_in(doc), brought=LIVE.me())
        self.seen = self.item["last"]
        self.say_to_page(self.team_words())
        self.tell("%s is in the review now. %s" % (who, deliver(paths, "Review of %s: feedback from %s" % (item["name"], who), submits())), 9000)

    # ---------- the reviewer ----------
    def answer(self, doc):
        item, me = self.item, LIVE.me()
        verdict = doc.get("approval") if doc.get("approval") in VERDICTS else None
        doc = dict(doc, reviewer=me)
        paths = SHELF.add(item["id"], "answer", me, {".feedback.json": json.dumps(doc, indent=1, ensure_ascii=False)}, round=item["round"], verdict=verdict, notes=notes_in(doc), mark=quiet(mark_of, self.setup))
        told = deliver(paths, "Review of %s: %s" % (item["name"], (verdict or "notes").replace("-", " ")), submits())
        studio.notify("%s %s: %s%s" % (me, VERDICTS.get(verdict, "sent notes on it"), item["name"], " (%s)" % item["handed"]["task"] if item["handed"]["task"] else ""))
        self.seen = self.item["last"]
        self.say_to_page(self.team_words())
        self.tell("%s to %s. %s" % ({"approved": "Approved, and sent", "approved-with-changes": "Approved with changes, and sent", "changes-required": "Sent your changes"}.get(verdict, "Sent your notes"), item["from"], told), 12000)


def submits():
    """Whether new files are submitted at once. The person says so when they hand over the first one, and it stays."""
    from .session import read_json
    return (read_json(LIVE.file()) or {}).get("submit") is not False


def remember_submit(on):
    from .session import read_json, write
    write(LIVE.file(), json.dumps(dict(read_json(LIVE.file()) or {}, submit=bool(on))))


def rows(me):
    """The reviews for the first page: your turn first, then the newest."""
    out = [{"id": i["id"], "name": i["name"], "source": i["source"], "from": i["from"], "mine": same(i["from"], me), "words": i["words"], "state": i["state"], "round": i["round"], "todo": todo(i, me),
            "note": i["handed"]["note"] if i["state"] == "waiting" else "", "at": i["at"]} for i in SHELF.items.values()]
    return sorted(sorted(out, key=lambda r: r["at"], reverse=True), key=lambda r: not r["todo"])[:200]
