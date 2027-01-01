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
import base64
import collections
import datetime
import json
import os
import re
import secrets
import shutil
import threading
import time

from . import carry, extend, gate, proof, results, setup as S
from . import since
from . import studio
from . import waves
from .engine import ENGINE as E
from .files import file_url, folder, free_name, hash_of, put, quiet, read_json, results_folder, write
from .live import clean_name
from .rounds import EVENT, VERDICTS, and_, clean_event, in_steps, line_of_steps, newer, same, signed, state_of, todo, waits_for, when
from .studio import settings
from .kept import SENT_SIZE, looks
from .together import LIVE

MOST_SEEN, MOST_SEEN_SIZE = 12, 600000  # notes of one answer that bring their picture, and bytes of one

EVERY = 4.0        # seconds between two looks through the folder
WHOLE = 15         # every so many looks, all of it is read again
SLOW = 15.0        # seconds after which a folder that doesn't answer counts as away
AT_ONCE = 0.004    # seconds of a turn of the editor that taking in what is new may take
MOST_ASKED = 400   # reviews that source control is asked about for the overview, the newest ones
MOST_FILE = 64 * 1024 * 1024
RESULTS_EVERY = 10.0  # seconds: whether a build or a test said something new about what is open
AWAY = "The folder with the team's reviews doesn't answer, so nothing was sent. Your notes are kept: try again once you are connected."
SPOT = {"pin": "pin", "pen": "stroke", "loop": "loop around", "cross": "cross out", "arrow": "arrow", "span": "note on a stretch", "box": "box around", "text": "text written on", "measure": "measurement", "words": "words"}


def place():
    """Where the reviews of this project's people are."""
    kept = settings().get("team")
    if isinstance(kept, str) and kept.strip():
        project = os.path.dirname(results_folder())
        name = E.project()["name"] or "project"
        return os.path.join(os.path.normpath(os.path.join(project, os.path.expanduser(kept.strip()))), S.slug(name))
    return os.path.join(results_folder(), "team")


# ---------- source control ----------

def control():
    """The engine's source control, where the team's folder is a part of it. None where people share a folder, or use none."""
    it = quiet(E.control)
    inside = os.path.normcase(os.path.abspath(place())).startswith(os.path.normcase(os.path.abspath(results_folder())))
    return it if it and inside else None


def provider():
    it = control()
    return it.name if it else ""


def deliver(files, words, submit):
    """Brings new files to the others. Returns a sentence about it."""
    it, name = control(), provider()
    if not it:
        shared = bool(settings().get("team"))
        return "It's in the shared folder." if shared else "It's in the project's ReviewKit/team folder: it reaches them with the project's files."
    files = [f.replace("\\", "/") for f in files]
    wrong = it.add(files)
    if wrong:
        return "%s did not take the new files (%s), so submit ReviewKit/team yourself." % (name, wrong)
    if not submit:
        return "The new files are marked for add in %s: they reach the others when you submit them." % name
    wrong = it.submit(files, words)
    if wrong:
        return "%s did not submit it: %s. The files are marked for add, so submit ReviewKit/team yourself." % (name, wrong)
    return "It's committed. Push, and they have it." if it.pushes else "It's submitted to %s." % name


def get_latest():
    """Only the reviews: nothing else of the project is touched."""
    it = control()
    if not it or not it.in_parts:
        raise S.Problem("Get the project's latest the way you always do, and new reviews appear here.")
    os.makedirs(place(), exist_ok=True)
    wrong = it.latest(place().replace("\\", "/"))
    if wrong:
        raise S.Problem("%s could not get them: %s" % (provider(), wrong))


# ---------- the version somebody looked at ----------

def shown(setup):
    usual = [x["asset"] for x in S.compared(setup)] or list(setup.get("sheet") or []) or [setup["asset"]] + list(setup.get("group") or [])
    return list(dict.fromkeys(usual + ([setup["type"]["asset"]] + extend.behind(setup) if setup.get("type") else [])))


def about_what(setup):
    """The asset that a review is of: the studio's own one, where an extension shows something else for it."""
    return (setup.get("type") or setup)["asset"]


def mark_of(setup):
    """The same letters for the same files, in whatever level. None where that can't be told."""
    from .pages import project
    if setup["source"] in ("page", "text"):
        path = os.path.join(project(), setup["asset"])
        with open(path, "rb") as f:
            return "%08x" % hash_of(f.read().replace(b"\r\n", b"\n"))
    if setup["source"] == "level" or setup.get("moment"):
        return None
    marks = [E.mark(a) for a in shown(setup)]
    return "+".join(marks) if all(marks) else None


def files_of(setup):
    """{ file: its letters } of the assets themselves, for a rule that asks for an approval (gate.py)."""
    if setup["source"] in ("page", "text"):
        paths = [os.path.join(E.project()["folder"], setup["asset"])]
    else:
        paths = [quiet(E.file_of, a) for a in shown(setup) + ([E.level()["asset"]] if setup["source"] == "level" else [])]
    files = [gate.short(E.project()["folder"], p) for p in paths if p]
    return dict(letters_of(filter(None, files)), **({f: "" for f in files if f} if not_there_yet(setup)[0] else {}))


def letters_of(files):
    """What is in these files on this computer."""
    return {f: got for f, got in ((f, quiet(gate.letters, os.path.join(E.project()["folder"], *f.split("/")))) for f in files) if got}


def looked_at(handed, absent=False):
    """Which files an answer is about: the ones on this computer, or the author's where their pictures were looked at."""
    return handed["seen"] if absent or handed["pictures"] else dict(handed["seen"], **letters_of(handed["seen"]))


def not_there_yet(setup):
    """What of this review the others would not have: (not saved, saved but not submitted), as names."""
    if setup["source"] in ("page", "text", "level", "game"):
        return [], []
    dirty, it = [], quiet(E.control)  # also where the reviews themselves are in a shared folder
    for a in shown(setup):
        dirty += [n for n in E.not_saved(a) if n not in dirty]
    return dirty, (quiet(it.not_submitted, shown(setup)) or []) if it else []


def changed_since(item, setup):
    """Who approved another version than the project has now. Nothing is loaded for it: the files tell."""
    mark = mark_of(setup) if setup else None
    return [e["who"] for e in item["answers"].values() if e["mark"] and mark and e["mark"] != mark]


def plugin():
    """The version of this plugin, as the page in it says."""
    global _plugin
    if not _plugin:
        found = re.search(r"const VERSION = '(\d+\.\d+\.\d+)'", S.file("template.html"))
        _plugin = found.group(1) if found else "0.0.0"
    return _plugin


_plugin = ""


def ahead(version):
    """Whether somebody has a later version than this one."""
    parts = lambda v: [int(x) for x in re.findall(r"\d+", v)[:2]]
    return parts(version) > parts(plugin()) if version else False


# ---------- the folder ----------

class Look:
    """One look through the folder, on a thread of its own: it can be on a server that is slow, or away, and the editor never
    waits for it. Reads files and nothing else: an engine answers only on its own thread."""

    def __init__(self, where, shared, known, times, asked):
        """known: the files read before. times: { id: when its folder last changed }, to pass over the ones that are the same.
        asked: [(id, file)] to read besides."""
        self.where, self.shared, self.known, self.times, self.asked = where, shared, known, times, asked
        self.got, self.there, self.away, self.done, self.began = collections.deque(), {}, False, False, time.monotonic()

    def start(self):
        threading.Thread(target=self.run, name="review-folder", daemon=True).start()
        return self

    def run(self):
        try:
            self.through()
        except OSError:
            self.away = True
        finally:
            self.done = True
        return self

    def through(self):
        if not os.path.isdir(self.where):
            self.away = self.shared and not os.path.isdir(os.path.dirname(self.where))
            return
        with os.scandir(self.where) as folders:
            for d in folders:
                if re.fullmatch(S.NAME, d.name) and d.is_dir():
                    self.there[d.name] = d.stat().st_mtime_ns
        for id_, changed in self.there.items():
            if self.times.get(id_) == changed:
                continue
            at = os.path.join(self.where, id_)
            names = sorted(n for n in os.listdir(at) if EVENT.fullmatch(n))
            self.got.append((id_, changed, names, {n: read_json(os.path.join(at, n)) for n in names if "%s/%s" % (id_, n) not in self.known}))
        for id_, file in self.asked:
            self.got.append((id_, file, read_json(os.path.join(self.where, id_, file))))


class Shelf:
    """The reviews in the team's folder, however many there are: somebody else reads the files (Look), and what is new is taken
    in a little at every turn of the editor."""

    def __init__(self):
        self.items, self.heads, self.times, self.looking, self.ended, self.where = {}, {}, {}, None, -1e9, None
        self.later, self.old = set(), {}  # files of a later version; id -> (when it was looked at, whether it changed since it was approved)
        self.touched, self.given, self.asked, self.looks, self.rest, self.away = {}, {}, set(), 0, 0.0, False

    def begin(self):
        where = place()
        if where != self.where:
            self.where, self.items, self.heads, self.times, self.given, self.away = where, {}, {}, {}, {}, False
        self.looks += 1
        # a drive may not say that something changed in a folder, so now and then all of them are read
        return Look(where, bool(settings().get("team")), set(self.heads), {} if self.looks % WHOLE == 0 else dict(self.times), sorted(self.asked))

    def tick(self):
        now = time.monotonic()
        if not self.looking:
            if now - self.ended >= EVERY:
                self.looking = self.begin().start()
            return
        look = self.looking
        while look.got and time.monotonic() - now < AT_ONCE:
            self.take(look)
        if look.done and not look.got:
            self.end(look)
        elif now - look.began > SLOW:
            self.away = True  # it doesn't answer: the thread waits for it, and the editor doesn't

    def all(self):
        """Looks through all of it now."""
        look = self.begin().run()
        while look.got:
            self.take(look)
        self.end(look)
        return self.items

    def take(self, look):
        got = look.got.popleft()
        if look.where != self.where:
            return
        if len(got) == 3:
            self.asked.discard(got[:2])
            self.given[got[0]] = got[1:]
        elif self.touched.get(got[0], -1.0) < look.began:  # what was written here meanwhile is not in what was read
            id_, changed, names, read = got
            if self.know(id_, names, read):
                self.times[id_] = changed

    def end(self, look):
        self.looking, self.ended = None, time.monotonic()
        if look.where != self.where:
            return
        self.away = look.away
        if look.away:  # the server is away: what was there is still true
            return
        gone = {k for k in self.items.keys() | self.times.keys() if k not in look.there and self.touched.get(k, -1.0) < look.began}
        for k in gone:
            for kept in (self.items, self.times, self.given):
                kept.pop(k, None)
        if gone:
            self.heads = {k: v for k, v in self.heads.items() if k.split("/")[0] not in gone}

    def know(self, id_, names, read):
        """Takes in what is new of a review. Whether all of it could be read: half a file is read again the next time."""
        whole = True
        for name, raw in read.items():
            path, e = "%s/%s" % (id_, name), clean_event(raw, name)
            if newer(raw):
                self.later.add(path)
            if e:
                self.heads[path] = e
            elif raw is None:
                whole = False
        item = state_of(id_, [self.heads["%s/%s" % (id_, n)] for n in names if "%s/%s" % (id_, n) in self.heads])
        if item:
            self.items[id_] = item
        else:
            self.items.pop(id_, None)
        return whole

    def read(self, id_):
        """One review, now."""
        at = os.path.join(place(), id_)
        names = sorted(n for n in (os.listdir(at) if os.path.isdir(at) else []) if EVENT.fullmatch(n))
        self.know(id_, names, {n: read_json(os.path.join(at, n)) for n in names if "%s/%s" % (id_, n) not in self.heads})
        self.touched[id_] = time.monotonic()
        return self.items.get(id_)

    def add(self, id_, kind, who, files=None, **more):
        """Writes down one thing somebody did. files: { ending: text or bytes }. Returns the paths of the new files."""
        if self.looking and time.monotonic() - self.looking.began > SLOW:
            raise S.Problem(AWAY)  # trying it would make the editor wait too
        try:
            return self.write(id_, kind, who, files, more)
        except OSError as error:
            raise S.Problem("%s (%s)" % (AWAY, error) if settings().get("team") else "Nothing was written: %s" % error)

    def write(self, id_, kind, who, files, more):
        to, item = os.path.join(place(), id_), self.items.get(id_)
        at = datetime.datetime.now(datetime.timezone.utc)
        if item:  # after everything that is there, also when this computer's clock is behind
            at = max(at, when(item["last"]) + datetime.timedelta(milliseconds=1))
        stamp = at.strftime("%Y%m%dT%H%M%S") + "%03dZ" % (at.microsecond // 1000)
        base, paths = os.path.join(to, "%s-%s-%s" % (stamp, S.slug(who, 40), kind)), []
        for ending, data in (files or {}).items():
            path = os.path.join(to, ending) if "/" in ending else base + ending
            put(path, data.encode("utf-8") if isinstance(data, str) else data)
            paths.append(path)
        write(base + ".json", json.dumps(dict(more, v=1, plugin=plugin(), kind=kind, who=who, account=(quiet(E.user) or "")[:60], at=at.strftime("%Y-%m-%dT%H:%M:%SZ")), indent=1, ensure_ascii=False))  # last: who sees it finds the rest there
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

    def facts(self, item, round_):
        """How it was when that round was handed over, or None for one from an older version."""
        event = next((e for e in reversed(item["all"]) if e["round"] == round_), None)
        try:
            return since.clean(json.loads(self.beside(item["id"], event, ".facts.json") or "null")) if event else None
        except ValueError:
            return None

    def look_again(self):
        """One approved review at a time: is the asset still the one that was approved? The answer is good for a minute."""
        now = time.monotonic()
        if now < self.rest:
            return
        for id_, item in self.items.items():
            if item["state"] == "approved" and now - self.old.get(id_, (-1e9,))[0] > 60:
                file = item["handed"]["file"][:-5] + ".setup.json"
                if self.given.get(id_, (None,))[0] != file:
                    self.asked.add((id_, file))  # comes with the next look
                    continue
                self.old[id_] = (now, bool(quiet(changed_since, item, self.given[id_][1])))
                self.rest = now + 50 * (time.monotonic() - now)  # an asset that uses hundreds of others takes a while
                return

    def people(self):
        """Everybody who ever took part, who did so last first."""
        out = []
        for item in sorted(self.items.values(), key=lambda i: i["last"], reverse=True):
            for n in [item["from"]] + item["to"] + list(item["answers"]):
                if not any(same(n, x) for x in out):
                    out.append(n)
        return out


SHELF = Shelf()


# ---------- what was said the last time, for the page ----------

def notes_in(doc):
    marks = [m for f in (doc.get("options") or {}).values() if isinstance(f, dict) for m in f.get("marks") or []]
    return len(marks) + sum(1 for f in (doc.get("options") or {}).values() if isinstance(f, dict) and f.get("note")) + bool(doc.get("overall"))


def high_in(doc):
    """How many of them are marked High: it isn't right before these are done."""
    return sum(1 for f in (doc.get("options") or {}).values() if isinstance(f, dict) for m in f.get("marks") or [] if isinstance(m, dict) and m.get("priority") == "high")


def high_open(item, back):
    """The notes marked High in the answers to this round that the author neither settled nor answered: ["who: what they said"]."""
    settled = {str(x.get("on")) for x in (back or {}).get("team") or [] if isinstance(x, dict) and (x.get("replies") or (x.get("resolved") or {}).get("done"))}
    out = []
    for who, e in item["answers"].items():
        for id_, f in ((SHELF.doc(item["id"], e) or {}).get("options") or {}).items() if e["high"] else []:
            out += ["%s: %s" % (who, m.get("label") or "a mark") for m in f.get("marks") or [] if m.get("priority") == "high" and "%s:%s#%s" % (who, id_, m.get("n")) not in settled]
    return out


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


class Asked:
    """Asks source control who submitted the answers, on a thread of its own: a server can take its time."""

    def __init__(self, items, it):
        self.items, self.name, self.known, self.done = items, it.name, None, False
        where, options = place(), quiet(it.reach) or []

        def go():
            try:
                self.known = proof.of_all(items, where, self.name, options)
            finally:
                self.done = True
        threading.Thread(target=go, name="review-proof", daemon=True).start()


# ---------- open one ----------

def here(setup, level):
    """The review in the level that is open. In another one than it was made in, it stands in front of the person, and its
    cameras with it."""
    if not level or level == E.level()["asset"] or setup["source"] in S.FLAT + ("screen", "game", "level", "sequence"):
        return False
    groups = {}  # a camera looks at it in the review's own place, or in another one of that level: here they are all one place
    for c in setup["cameras"]:
        if (c.get("stand") or {}).get("light"):
            continue  # that place is the same in every level
        groups.setdefault(json.dumps(c.get("stand")), []).append(c)
    brought, new = {}, None
    for stand, cameras in groups.items():
        got = E.bring_here(dict(setup, **(json.loads(stand) or {}), cameras=cameras))
        brought.update({c["id"]: {k: x for k, x in c.items() if k != "stand"} for c in got["cameras"]})
        new = got if stand == "null" else new or got
    setup.update(at=new["at"], turn=new["turn"], cameras=[brought.get(c["id"], c) for c in setup["cameras"]])
    return True


def local_of(id_):
    """The author's own copy of a review that was handed over, by the folder it is in. None on another computer."""
    import glob
    return next((k for k in (dict(read_json(p) or {}, dir=os.path.dirname(p)) for p in glob.glob(folder("*", "setup.json"))) if k.get("team") == id_ and k.get("part") != "reviewer"), None)


def open_item(id_, say, reopen):
    """reopen(kept): a review of this computer."""
    from . import pages
    from .session import Session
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
            names = quiet(carry.unpack, os.path.join(place(), id_), item["handed"]) or {} if not author else {}
            setup = carry.under(setup, names)
            gone = [a.rsplit("/", 1)[-1] for a in shown(setup) if setup["source"] not in ("game", "level") and not E.exists(a)]
            sent = looks(setup)
            if sent and (gone or (setup["source"] == "level" and setup["asset"] != E.level()["asset"])):
                setup["absent"] = True
            elif gone:
                raise S.Problem("%s %s in your project yet. Get the project's latest, then open the review again." % (and_(gone[:4]), "isn't" if len(gone) == 1 else "aren't"))
            elif setup["source"] == "level" and setup["asset"] != E.level()["asset"]:
                raise S.Problem("This review is about the level %s. Open that level first." % setup["asset"].rsplit("/", 1)[-1])
            moved = not setup.get("absent") and here(setup, item["level"])
            s = Session(setup["source"], setup["asset"], setup["name"], setup["at"], setup["turn"], say=say, setup=setup)
            s.note = "%s made this in %s. Here it stands in the level you have open; open that level to see it there." % (item["from"], item["level"].rsplit("/", 1)[-1]) if moved else None
            if setup.get("absent"):
                s.note = "These are the pictures that %s sent along: %s." % (item["from"], "%s %s in your project" % (and_(gone[:4]), "isn't" if len(gone) == 1 else "aren't") if gone else "you have another level open")
            elif names:
                s.carried = {new: old for old, new in names.items()}
                s.note = "This is the one that %s handed over, which isn't in your project yet. Yours stays as it is." % item["from"]
            elif sent and quiet(mark_of, setup) != item["handed"]["mark"] or (sent and not item["handed"]["mark"]):
                s.new = next((x["id"] for x in looks(setup) if x.get("round") == item["round"]), None)  # theirs is another one than yours: what they see comes first
        s.dir = folder("team-" + id_)
        if s.setup["source"] not in ("page", "text"):
            for x in s.setup["shots"]:
                shutil.copytree(os.path.join(place(), id_, "shots", x["id"]), os.path.join(s.dir, x["id"]), dirs_exist_ok=True, copy_function=shutil.copyfile)  # not that they are read-only
        if not author:
            s.setup["part"] = "reviewer"
    s.setup.update(team=id_, extra=extra(item, me, author))
    if s.setup["source"] not in ("page", "text"):
        s.setup["round"] = item["round"]
    s.reviewing = not author
    s.seen = item["last"]
    return s


def line_of(item):
    """One review for the description of a changelist: which it was, and what it came to."""
    done, task = item["answers"] and item["state"] == "approved", item["handed"]["task"]
    last = max(item["answers"].values(), key=lambda e: e["stamp"])["at"][:10] if done else ""
    return "%s%s: %s%s, round %d%s" % (task + " " if task else "", item["name"], item["words"][:1].lower() + item["words"][1:], " on " + last if last else "", item["round"],
                                       ", from pictures of unsaved work" if done and item["handed"]["pictures"] and not item["handed"]["mark"] else "")


def line_of_all(items):
    """The same for all that was handed over together."""
    count, name, task = collections.Counter(i["state"] for i in items), items[0]["batch"]["name"], items[0]["handed"]["task"]
    words = [w % count[k] for k, w in (("approved", "%d approved"), ("changes", "%d to change"), ("notes", "%d with notes"), ("waiting", "%d waiting"), ("closed", "%d closed")) if count[k]]
    return "%s%s: %s" % (task + " " if task and task != name else "", name, "all %d approved" % len(items) if count["approved"] == len(items) else "%d assets, %s" % (len(items), ", ".join(words)))


class Handed:
    """What a review can do with others who are not there now. Part of Session."""

    reviewing = False  # it was handed to this person
    asked = None       # the question to source control that is out
    seen = None        # the last thing that this window knows of
    batch = None       # which others it is being handed over with (several.py)
    gave = None        # the files that were written for that
    carried = {}       # { the name it opens by here: the asset } of what came along with the review itself
    then = None        # what the first page does next, when this one closes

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
        return dict({"is": "team", "text": text, "kind": kind, "task": item["handed"]["task"], "tracked": bool(studio.task_page(item["handed"]["task"])), "checks": self.and_results(item["handed"]["checks"]), "from": item["from"], "reviewing": self.reviewing, "round": item["round"], "signed": signed(item), "note": item["handed"]["note"]}, **self.beside())

    def mates(self):
        """All that was handed over together with this one, itself too, in their order."""
        b = self.item["batch"] if self.item else None
        return sorted((i for i in SHELF.items.values() if i["batch"] and i["batch"]["id"] == b["id"] and same(i["from"], self.item["from"])), key=lambda i: i["batch"]["n"]) if b else []

    def beside(self):
        """For the page: where this one stands among them, and which come before and after it."""
        all_, me = self.mates(), LIVE.me()
        if len(all_) < 2:
            return {}
        at = next(n for n, i in enumerate(all_) if i["id"] == self.item["id"])
        turn = [i for i in all_[at + 1:] + all_[:at] if todo(i, me)]
        name = lambda i: {"id": i["id"], "name": i["name"]}
        return {"batch": {"name": self.item["batch"]["name"], "at": at + 1, "of": len(all_), "before": name(all_[at - 1]) if at else None, "after": name(all_[at + 1]) if at + 1 < len(all_) else None,
                          "next": name(turn[0]) if turn else None, "left": len(turn) if self.reviewing else 0, "done": self.reviewing and not todo(self.item, me)}}

    def on_beside(self, m):
        """Another one of them: this one closes first, because both would stand in the same level."""
        if any(i["id"] == m.get("id") for i in self.mates()):
            self.on_keep(m)
            self.home, self.then = True, {"is": "team", "id": m["id"]}

    def line(self):
        """What to put into the changelist: which review it was, and what it came to."""
        all_ = self.mates()
        return line_of(self.item) if len(all_) < 2 else "\n".join([line_of_all(all_)] + ["  " + line_of(i) for i in all_])

    def on_line(self, m):
        """The line for the changelist, and who submitted the answers. That one is asked of the server, so it comes later."""
        item, it = self.item, control()
        said = [i for i in self.mates() or [item] if i and i["answers"]]
        self.say_to_page({"is": "line", "line": self.line() if item else "", "asking": bool(it and said)})
        if it and said:
            self.asked = Asked(said, it)

    def on_task(self, m):
        page = studio.task_page(self.item["handed"]["task"]) if self.item else ""
        if page:
            E.show(page)

    def checks(self):
        """What the project itself says about what is under review, for things that are assets."""
        return studio.look_over(shown(self.setup), quiet(self.count_up)) if self.setup["source"] not in ("page", "text", "level", "game") else None

    said_by = (0.0, 0)  # when builds and tests were last asked about, and what was newest then

    def and_results(self, checks):
        """The checks, with what builds and tests said about the files that this person sees."""
        s, item = self.setup, self.item
        if s["source"] in ("page", "text", "game"):
            return checks
        if item:
            self.said_by = (self.said_by[0], quiet(results.newest, place(), list(item["handed"]["seen"])) or 0)
        files = quiet(looked_at, item["handed"], self.absent or self.carried) if item and self.reviewing else quiet(files_of, s)
        got = quiet(results.over, place(), files, lambda p: studio.of(gate.asset_of(p), "results") or []) if files else None
        if not got or not any(got[k] for k in ("bad", "warn", "good")):
            return checks
        c = checks or {"bad": [], "warn": [], "count": 0}
        return dict(got, bad=got["bad"] + c["bad"], warn=got["warn"] + c["warn"], count=c["count"] + 1)

    def results_look(self):
        """Did a build or a test say something new while this is open?"""
        now = time.monotonic()
        if now - self.said_by[0] < RESULTS_EVERY or not self.item or self.setup["source"] in ("page", "text", "game"):
            return
        last = quiet(results.newest, place(), list(self.item["handed"]["seen"])) or 0
        if last != self.said_by[1]:
            self.say_to_page(self.team_words())
        self.said_by = (now, last)

    def on_result(self, m):
        """The page of a build or a test."""
        c = self.and_results(None) or {}
        page = (c.get("links") or {}).get(str(m.get("line")))
        if page:
            E.show(page)

    def changed(self):
        """What changed since this person last saw it: the round they answered, or, for the author, the one before. For an approved
        one, what the project has now against what was approved. None where there is nothing to compare with."""
        item = self.item
        if not item:
            return None
        seen = self.seen_round() if self.reviewing else item["round"] - 1
        was, now = SHELF.facts(item, seen) if seen else None, SHELF.facts(item, item["round"])
        if now and item["state"] == "approved" and not self.absent and not self.carried:
            here = quiet(since.facts, self.setup, self.stage if self.in_level and not self.setup.get("compare") else None)
            late = since.between(now, since.clean(here)) if here else []
            if late:
                return since.words(late, "it was approved")
        return since.words(since.between(was, now), "round %d" % seen) if was and now else None

    def seen_round(self):
        """The last round before this one that this person answered, or 0."""
        return max([e["round"] for e in self.item["events"] if e["kind"] == "answer" and same(e["who"], LIVE.me()) and e["round"] < self.item["round"]] or [0])

    def on_since(self, m):
        """What changed, for the bar and as a list."""
        got = quiet(self.changed)
        if got:
            self.say_to_page(dict(got, **{"is": "since"}))

    def on_thing(self, m):
        """One of the things that changed in the level: the person's own view goes there."""
        self.stage.look(None)
        E.go_to(str(m.get("id"))[:500])

    def on_check(self, m):
        got = self.and_results(self.checks())
        self.say_to_page({"is": "checks", "checks": got or {"bad": [], "warn": [], "count": 0}})

    def team_up(self):
        """The page is there: it hears where the review stands, and the author gets what the others said."""
        item = self.item
        self.say_to_page(self.team_words())
        if not item:
            return
        self.on_since({})
        if ahead(item["handed"]["plugin"]):
            self.tell("%s has a later version of BetterArtifacts (%s, yours is %s). If something is missing here, get the project's latest and restart %s." % (item["from"], item["handed"]["plugin"], plugin(), E.name), 15000)
        if self.reviewing:
            mark, theirs = None if self.absent or self.carried else quiet(mark_of, self.setup), item["handed"]["mark"]
            if mark and theirs and mark != theirs and self.setup["source"] != "game":
                self.tell("Your project has another version of %s than %s handed over. %s" % (self.setup["name"], item["from"], "The pictures of round %d show theirs." % item["round"] if any(x.get("round") == item["round"] for x in looks(self.setup)) else "Get the latest to see the same one."), 15000)
        else:
            self.bring(item["answers"].values())

    def take_spots(self):
        """The places that the others noted from, as cameras of this review. Whether there are new ones."""
        item, s, new = self.item, self.setup, 0
        if not item or self.reviewing or not self.in_level or s["source"] not in self.PLACES + self.stage.STANDS:
            return False
        for e in item["events"]:
            try:
                raw = json.loads(SHELF.beside(item["id"], e, ".spots.json") or "null") if e["kind"] == "answer" else None
                if not isinstance(raw, dict) or any(abs(a - b) > 0.5 for a, b in zip(S.three(raw.get("at")), s["at"])):
                    continue  # what is reviewed stands somewhere else here
                for cam in [S.camera_from_other(c) for c in (raw.get("cameras") or [])[:S.MOST_CAMERAS]]:
                    if cam and cam["id"] not in {c["id"] for c in s["cameras"]} and len(s["cameras"]) < 2 * S.MOST_CAMERAS:
                        s["cameras"].append(cam)
                        new += 1
            except (ValueError, TypeError, AttributeError):
                continue
        return bool(new)

    def my_spots(self, doc):
        """{ ending: text } of the places this person noted from, for the files of an answer."""
        used = {m.get("screen") for o in (doc.get("options") or {}).values() if isinstance(o, dict) for m in o.get("marks") or [] if isinstance(m, dict)}
        cams = [{k: c[k] for k in ("id", "name", "from", "view", "stand") if c.get(k)} for c in self.setup["cameras"] if c.get("spot") and c["id"] in used]
        return {".spots.json": json.dumps({"at": self.setup["at"], "cameras": cams}, indent=1, ensure_ascii=False)} if cams else {}

    def bring(self, events):
        for e in events:
            doc = SHELF.doc(self.item["id"], e)
            if doc:
                self.say_to_page({"is": "open", "doc": dict(doc, reviewer=e["who"], round=self.setup["round"]), "name": e["who"]})

    def team_look(self):
        """Did somebody answer, or hand over another round, while this is open?"""
        self.results_look()
        while studio.said:
            self.tell(studio.said.pop(0), 12000)
        if self.asked and self.asked.done:
            asked, self.asked = self.asked, None
            self.say_to_page({"is": "sent", "told": list(dict.fromkeys(x for i in asked.items for x in proof.told(i, asked.known)))[:12] if asked.known is not None else ["%s could not be asked who submitted it. It needs the %s command on this computer, signed in." % (asked.name, "git" if asked.name.startswith("Git") else "p4")]})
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
            if answers and self.take_spots():  # they noted from places of their own: the page needs those cameras first
                self.know()
                LIVE.changed(self)
                self.save()
                self.reload = True
            else:
                self.bring(answers)
            for e in answers:
                self.tell("%s %s%s" % (e["who"], VERDICTS.get(e["verdict"], "sent notes"), (", with %d note%s" % (e["notes"], "" if e["notes"] == 1 else "s") + (", %d of them High" % e["high"] if e["high"] else "")) if e["notes"] and e["verdict"] else ""), 15000)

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
        checks = self.and_results(quiet(self.checks))
        warn = []
        if dirty:
            warn.append("%s %s changes that nobody saved. Send pictures along, or save first." % (and_(dirty[:4]), "has" if len(dirty) == 1 else "have") if self.can_picture() else "Save %s first: the others get what is saved." % and_(dirty[:4]))
        rule, goes = studio.of(about_what(self.setup), "approval"), self.can_carry(dirty, mine)
        if goes:
            rest = self.beyond(mine)
            if rest:
                warn.append("It uses %s, which you changed too. The others see it with the one from the project." % and_(rest[:4] + (["%d more" % (len(rest) - 4)] if len(rest) > 4 else [])))
        elif mine and rule == "must" and not self.can_picture():
            warn.append("%s can't be submitted before it is approved, so shelve it for them." % and_(mine[:4]))
        elif mine:
            warn.append("%s %s checked out or changed, and not submitted to %s. %s" % (and_(mine[:4] + (["%d more" % (len(mine) - 4)] if len(mine) > 4 else [])), "is" if len(mine) == 1 else "are", quiet(E.control).name, "Without pictures the others see the version from before." if self.can_picture() else "Submit %s too, or the others see the version from before." % ("it" if len(mine) == 1 else "them")))
        high = quiet(high_open, item, m.get("doc")) if item else []
        if high:
            warn.append("A note marked High has no answer from you yet. %s" % high[0] if len(high) == 1 else "%d notes marked High have no answer from you yet." % len(high))
        self.say_to_page({"is": "hand", "me": LIVE.me(), "names": [n for n in SHELF.people() if not same(n, LIVE.me())][:12], "to": line_of_steps(item["steps"] if item else in_steps(studio.reviewers(about_what(self.setup)))), "task": item["handed"]["task"] if item else "", "tracker": bool(settings().get("tracker")), "chat": bool(studio.hook()), "checks": checks, "round": self.next_round(item), "control": provider(),
                          "shared": bool(settings().get("team")), "submit": submits(), "warn": warn, "stop": bool(dirty) and not self.can_picture(), "dirty": bool(dirty), "carry": goes, "along": bool(dirty or mine) and not (goes and goes["on"] and not self.beyond(mine)), "pictures": len(self.jobs_for([{}])) if self.can_picture() and not self.flat else 1 if self.can_picture() else 0, "kept": len(looks(self.setup)) if self.can_picture() else 0, "state": item["words"] if item else "Nothing in this folder is submitted without an approval." if rule == "must" else "", "open": bool(item) and item["state"] != "closed"})
        if not self.tells:  # while they write, source control says what was before: whoever gets it sees at once what is different
            quiet(self.on_facts, {})

    def can_carry(self, dirty, mine):
        """{ n, size, on } when the asset itself can go along: the others can't have it yet, and what it is on the disk is what is on screen."""
        return quiet(carry.about, shown(self.setup), self.setup["source"]) if not dirty and (mine or not quiet(E.control)) else None

    def beyond(self, mine):
        """What isn't submitted of all that it uses, but for itself."""
        own = {a.split(".")[0].rsplit("/", 1)[-1] for a in shown(self.setup)}
        return [n for n in mine if n not in own]

    def can_picture(self):
        """Whether pictures can go with it, so that the others see it without having it."""
        return self.setup["source"] not in ("page", "text", "game", "data") and not self.setup.get("sheet")

    def next_round(self, item):
        return self.setup["round"] if not item else item["round"] + 1 if item["answers"] else item["round"]

    def on_handed(self, m):
        name = LIVE.called(m.get("name"))
        steps = in_steps(str(m.get("to") or ""), name)
        to = [n for step in steps for n in step]
        if not to:
            raise S.Problem("Write the name of someone else who should look at it.")
        dirty, _ = not_there_yet(self.setup)
        along = [v for v in m.get("along") or [] if isinstance(v, dict) and v.get("id") and v["id"] not in {x["id"] for x in looks(self.setup)}][:6]
        if along and self.can_picture():  # the pictures first, and then the same again with them
            self.on_keep(m)
            return self.keep_looks(along, "Round %d" % self.next_round(self.item), m.get("sounds") or {}, SENT_SIZE, lambda new: self.on_handed(dict(m, along=[], pictured=True)), self.next_round(self.item))
        if dirty and not m.get("pictured"):
            raise S.Problem("Save %s first: the others get what is saved." % and_(dirty[:4]))
        item, s = self.item, self.setup
        round_, doc = self.next_round(item), m.get("doc") if isinstance(m.get("doc"), dict) else None
        id_ = item["id"] if item else "%s-%s-%s" % (S.slug(s["review"], 32), time.strftime("%Y%m%d"), secrets.token_hex(3))
        if s["source"] not in ("page", "text"):
            s["round"] = round_
        given_asset = getattr(self, "short", about_what(s))
        given, task = self.to_give(), studio.task(m.get("task"))
        if str(m.get("task") or "").strip() and not task:
            raise S.Problem("Write the task as its key, like ABC-123, or paste its address.")
        files = {".setup.json": json.dumps(given.pop("setup"), indent=1, ensure_ascii=False)}
        files.update(given)
        carried = {}
        if m.get("carry") and not dirty:
            more, carried = carry.pack(shown(s), s["source"], os.path.join(place(), id_) if item else None)
            files.update(more)
        stage = self.stage if self.in_level and not s.get("compare") else None
        now = quiet(since.facts, s, stage, None if self.absent else quiet(self.costs))
        if now:
            files[".facts.json"] = json.dumps(now, ensure_ascii=False, separators=(",", ":"))
        if doc:
            files[".feedback.json"] = json.dumps(dict(doc, reviewer=name), indent=1, ensure_ascii=False)
        words = "%sReview: %s, round %d, for %s" % (task + " " if task else "", s["name"], round_, and_(steps[0]))
        paths = SHELF.add(id_, "handed", name, files, to=to, round=round_, note=str(m.get("note") or "").strip()[:2000], name=s["name"], source=s["source"], asset=given_asset, level=E.level()["asset"] if self.in_level else "", mark=quiet(mark_of, s), seen=quiet(files_of, s) or {}, carried=carried, task=task, checks=quiet(self.checks), pictures=bool(m.get("pictured")), **dict({"batch": self.batch} if self.batch else {}, **({"steps": steps} if len(steps) > 1 else {})))
        if not self.batch:  # with others the whole of it goes out at once, when the last one is written
            remember_submit(m.get("submit"))
            told = deliver(paths, words, bool(m.get("submit")))
            studio.notify("%s would like %s to review %s%s%s" % (name, and_(steps[0]), s["name"], ", round %d" % round_ if round_ > 1 else "", " (%s)" % task if task else ""))
            happened("handed", [id_], name)
        item = SHELF.items[id_]
        s.update(team=id_, extra=extra(item, name, True))
        self.seen = item["last"]
        self.on_keep(m)
        if self.batch:
            self.save()
            self.gave = paths
            return
        self.again()
        self.reload = True
        self.note = "Handed over to %s%s. %s" % (and_(steps[0]), ", then %s" % and_(to[len(steps[0]):]) if len(steps) > 1 else "", told)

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
        return dict(out, **(quiet(self.give_graphs) or {}), **(quiet(self.give_layout) or {}))

    def on_closed(self, m):
        item = self.item
        if not item:
            return
        paths = SHELF.add(item["id"], "closed", LIVE.me(), round=item["round"])
        told = deliver(paths, "Review closed: %s" % item["name"], submits())
        happened("closed", [item["id"]], LIVE.me())
        self.seen = self.item["last"]
        self.say_to_page(self.team_words())
        self.tell("Closed. %s" % told, 9000)

    # ---------- somebody who has only the web page ----------
    def came(self):
        """[(path, feedback)] of files that people without the engine sent back for this review: from where a browser or a mail puts
        them, and from the project's ReviewKit folder. The newest first."""
        import glob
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
        happened("answered", [item["id"]], who, verdict)
        self.seen = self.item["last"]
        self.say_to_page(self.team_words())
        self.tell("%s is in the review now. %s" % (who, deliver(paths, "Review of %s: feedback from %s" % (item["name"], who), submits())), 9000)

    # ---------- the reviewer ----------
    def with_pictures(self, doc):
        """Each note brings the picture it was made on. The author can have changed the asset since, and an effect throws its
        sparks somewhere else on every computer."""
        if not self.setup.get("cameras"):
            return doc
        fps, left, options = float(self.setup["fps"] or 60), MOST_SEEN, {}
        cams = [c["id"] for c in S.cameras_on(self.setup)]
        for id_, o in (doc.get("options") or {}).items():
            if not isinstance(o, dict) or not isinstance(o.get("marks"), list):
                options[id_] = o
                continue
            marks = []
            for m in o["marks"]:
                file = left and isinstance(m, dict) and self.seen_picture(str(id_), str(m.get("screen") or (cams[0] if len(cams) == 1 else "")), int(S.number(m.get("t")) * fps + 1e-4))
                got = file and quiet(picture, file, "As %s saw it" % doc["reviewer"])
                if got and len(m.get("images") or []) < 4 and not any(x.get("name") == got["name"] for x in m.get("images") or []):
                    m, left = dict(m, images=(m.get("images") or []) + [got]), left - 1
                marks.append(m)
            options[id_] = dict(o, marks=marks)
        return dict(doc, options=options) if options else doc

    def seen_picture(self, version, camera, frame):
        """The file of the picture that a version showed, or None."""
        frame = max(0, min(self.setup["frames"] - 1, frame))
        x = next((x for x in self.setup["shots"] if x["id"] == version), None)
        if x:
            name = x["files"].get("%s-%03d" % (camera, min(frame, x["frames"] - 1)))
            file = name and os.path.join(self.dir, x["id"], name)
        else:
            file = self.saw.get((version, camera, frame)) or self.saw.get((version, camera, 0)) if self.setup["source"] == "screen" else self.saw.get((version, camera, frame))
        return file if file and os.path.exists(file) else None

    def answer(self, doc, all_=False):
        """all_: the same decision, without the notes, for the others of its batch that still wait for this person."""
        item, me = self.item, LIVE.me()
        verdict = doc.get("approval") if doc.get("approval") in VERDICTS else None
        if verdict == "approved" and high_in(doc):
            raise S.Problem("A note of yours is marked High, so it isn't right yet. Lower it, or choose another answer.")
        hold = (self.and_results(None) or {}).get("hold") if verdict == "approved" else ""
        if hold:
            raise S.Problem("%s, and this folder waits for it. Choose another answer." % hold)
        doc = self.with_pictures(dict(doc, reviewer=me))
        paths = SHELF.add(item["id"], "answer", me, dict({".feedback.json": json.dumps(doc, indent=1, ensure_ascii=False)}, **self.my_spots(doc)), round=item["round"], verdict=verdict, notes=notes_in(doc), high=high_in(doc), mark=item["handed"]["mark"] if self.absent or self.carried else quiet(mark_of, self.setup),
                          seen=looked_at(item["handed"], self.absent or self.carried))
        turn = [i for i in self.mates() if i["id"] != item["id"] and todo(i, me)]
        others = turn if all_ and verdict else []
        for i in others:
            paths += SHELF.add(i["id"], "answer", me, {".feedback.json": json.dumps({"review": i["name"], "reviewer": me, "round": i["round"], "approval": verdict, "options": {}}, indent=1, ensure_ascii=False)}, round=i["round"], verdict=verdict, notes=0, mark=i["handed"]["mark"], seen=i["handed"]["seen"])
        now = self.item
        after = " It is %s's turn now." % and_(now["waits"]) if now["state"] == "waiting" and now["step"] > item["step"] else ""
        what = item["name"] if not others else "%s and %d more of %s" % (item["name"], len(others), item["batch"]["name"])
        told = deliver(paths, "Review of %s: %s" % (what, (verdict or "notes").replace("-", " ")), submits())
        studio.notify("%s %s: %s%s%s" % (me, VERDICTS.get(verdict, "sent notes on it"), what, " (%s)" % item["handed"]["task"] if item["handed"]["task"] else "", "." + after if after else ""))
        happened("answered", [item["id"]] + [i["id"] for i in others], me, verdict)
        self.seen = self.item["last"]
        self.say_to_page(self.team_words())
        self.tell("%s to %s. %s" % ({"approved": "Approved, and sent", "approved-with-changes": "Approved with changes, and sent", "changes-required": "Sent your changes"}.get(verdict, "Sent your notes"), item["from"], told), 12000)


def picture(file, name):
    """A picture as a note carries it."""
    file = file if file.endswith(".jpg") else E.smaller(file, keep=True)
    with open(file, "rb") as f:
        raw = f.read()
    size = waves.picture_size(raw)
    if not size or len(raw) > MOST_SEEN_SIZE:
        return None
    kind = "image/jpeg" if file.endswith(".jpg") else "image/png"
    return {"name": name, "type": kind, "width": size[0], "height": size[1], "data": "data:%s;base64,%s" % (kind, base64.b64encode(raw).decode("ascii"))}


def happened(event, ids, who, verdict=None):
    """Tells the studio's tracker, if it wants to know: names, states and the task. Nothing of the notes, like the line to the chat."""
    out = []
    for i in (SHELF.items[x] for x in ids if x in SHELF.items):
        task = i["handed"]["task"]
        of_task = {o["state"] for o in SHELF.items.values() if task and same(o["handed"]["task"], task) and o["state"] != "closed"} or {i["state"]}
        # a task is approved once all that was handed over for it is
        out.append({"event": event, "task": task, "task_state": next(s for s in ("changes", "notes", "waiting", "approved", "closed") if s in of_task), "review": i["id"], "state": i["state"], "name": i["name"],
                    "asset": i["handed"]["asset"], "kind": i["source"], "round": i["round"], "who": who, "answer": verdict or ("notes" if event == "answered" else ""), "from": i["from"], "waits_for": waits_for(i), "together": i["batch"]["name"] if i["batch"] else ""})
    studio.events(out)


def submits():
    """Whether new files are submitted at once. The person says so when they hand over the first one, and it stays."""
    return (read_json(LIVE.file()) or {}).get("submit") is not False


def remember_submit(on):
    write(LIVE.file(), json.dumps(dict(read_json(LIVE.file()) or {}, submit=bool(on))))


def rows(me):
    """The reviews for the first page: your turn first, then the newest."""
    out = []
    for i in SHELF.items.values():
        old = i["state"] == "approved" and SHELF.old.get(i["id"], (0, False))[1]
        out.append({"id": i["id"], "name": i["name"], "source": i["source"], "from": i["from"], "to": i["to"], "mine": same(i["from"], me), "words": "Changed since it was approved" if old else i["words"], "state": "changes" if old else i["state"], "open": i["state"] not in ("approved", "closed") or old,
                    "round": i["round"], "signed": signed(i), "todo": todo(i, me), "note": i["handed"]["note"] if i["state"] == "waiting" else "", "task": i["handed"]["task"], "batch": i["batch"], "high": sum(e["high"] for e in i["answers"].values()), "bad": len((i["handed"]["checks"] or {}).get("bad") or []), "since": when(i["since"]).strftime("%Y-%m-%dT%H:%M:%SZ")})
    return sorted(sorted(out, key=lambda r: r["since"], reverse=True), key=lambda r: not r["todo"])[:500]


LISTS = ("Review_waits_for_you", "Review_in_review", "Review_changes_asked", "Review_approved")
_listed = [None, None]  # when the shelf was read for them, and what they were


def lists(me):
    """{ one of LISTS: its assets }: where each asset stands, for the engine's own asset browser. The newest review of an asset counts."""
    out, seen = {name: [] for name in LISTS}, set()
    for i in sorted(SHELF.items.values(), key=lambda i: i["last"], reverse=True):
        asset, old = i["handed"]["asset"], i["state"] == "approved" and SHELF.old.get(i["id"], (0, False))[1]
        if not asset or asset in seen:
            continue
        seen.add(asset)
        if i["state"] == "closed" or old and not same(i["from"], me):
            continue
        out[LISTS[0] if todo(i, me) else LISTS[2] if i["state"] == "changes" or old else LISTS[3] if i["state"] == "approved" else LISTS[1]].append(asset)
    return {name: sorted(assets) for name, assets in out.items()}


def keep_lists():
    """Tells the engine, where something is new. Nothing of it reaches anybody else."""
    at = (SHELF.ended, sum(SHELF.touched.values()), LIVE.me())
    if _listed[0] == at or SHELF.ended < 0 or studio.off("lists"):
        return
    _listed[0], now = at, lists(LIVE.me())
    if now != _listed[1]:
        _listed[1] = now
        quiet(E.keep_lists, now)


def save_overview(known=None):
    """One page about all of them, for people without the engine. Where source control can tell who submitted the answers, it is
    asked first: this returns the question that is out then, and wants to be called again with what came of it."""
    from . import overview
    if known is None:
        SHELF.all()
        said = sorted((i for i in SHELF.items.values() if i["answers"]), key=lambda i: i["last"], reverse=True)[:MOST_ASKED]
        if said and control():
            return Asked(said, control())
    out = free_name(os.path.join(results_folder(), "reviews.html"))
    write(out, overview.page(list(SHELF.items.values()), settings().get("tracker") or "", old=[id_ for id_, x in SHELF.old.items() if x[1]], known=known or None))
    E.show(file_url(out))
