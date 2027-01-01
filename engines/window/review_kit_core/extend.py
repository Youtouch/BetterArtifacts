# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What a studio adds to the review window from its own project, without a change in this folder. In words: docs/UNREAL-EXTEND.md.

An extension is a .py file of the project, in a folder that the engine names (in Unreal Content/Python/review_extensions, of the project or of
any plugin). An update of the window doesn't touch it. It says what it adds:

    from review_kit_core import extend

    @extend.asset("Weapon", classes=["WeaponDefinition"])       what to show for a kind of asset, and which values of it can be tried
    @extend.values("Balance", folder="/Game/Weapons")           values that aren't a property of an asset
    @extend.check("Tracer budget", folder="/Game/FX")           what has to be right before somebody approves it
    @extend.reviewers(folder="/Game/Weapons")                   who is asked
    @extend.approval("Weapons need a tech pass", folder=…)      what is still missing before it may be submitted
    @extend.on("handed", "answered", "closed")                  what else has to happen

A mistake in one never stops the window: it is written to the engine's log with its place, said on the first page, and after the third time
that extension is left out until its file changes. Only plain data comes back from it, and it is looked at before it is used.
"""
import glob
import importlib.util
import os
import re
import sys
import time
import traceback

from . import setup as S
from .engine import ENGINE as E
from .files import hash_of, quiet

API = 1            # goes up when something here is taken away or means something else, and never for an addition
FOLDER = "review_extensions"
STRIKES = 3
SLOW = 2.0         # seconds that one call may take before it is said
LOOK_EVERY = 3.0   # seconds between looks at whether a file changed
PLACE = "/ReviewExtension/"  # what the address of a value from here starts with: no asset has it
Problem = S.Problem  # raise it with a sentence for the person
EVENTS = ("handed", "answered", "closed")

_all = []      # what was added, in order
_files = {}    # file -> (its time and size, what is wrong with it)
_now = [None, 0.0, False]  # the file that is being loaded, when the files were looked at, whether they were ever


class Item:
    """One thing that an extension added."""

    def __init__(self, what, title, do, **how):
        self.what, self.title, self.do, self.how = what, str(title), do, how
        self.file, self.strikes, self.wrong = _now[0] or "", 0, ""
        self.id = S.slug(self.title, 40)

    def about(self, asset):
        """Whether it is for this asset: in its folder, or for all of them."""
        folder = self.how.get("folder")
        return not folder or any(str(asset).startswith(f.rstrip("/") + "/") for f in ([folder] if isinstance(folder, str) else folder))

    @property
    def off(self):
        return self.strikes >= STRIKES


class Failed(S.Problem):
    """What a person reads when an extension has a mistake."""


class Warn(str):
    """What a check says that stops nobody."""


def warn(text):
    return Warn(text)


def bad(text):
    return str(text)


# ---------- what an extension file calls ----------

def _add(what, title, **how):
    def take(do):
        _all.append(Item(what, title or getattr(do, "__name__", what).replace("_", " "), do() if isinstance(do, type) else do, **how))
        return do
    return take


def _need(title):
    if not isinstance(title, str) or not title.strip():
        raise TypeError("start with a name in quotes, like @extend.check(\"Tracer budget\")")
    return title.strip()[:60]


def asset(title, classes=(), folder=None, match=None):
    """A kind of asset. Over a function(asset) that says what to show: { "show": the address of an asset that can be reviewed, or leave it
    out to show this one; "values": [addresses of values that are always there to try]; "group": [assets whose values belong to it];
    "question": what the reviewer is asked; "about": a line on it }. Or over a class with build(asset, at, turn) and step(actors, frame,
    seconds, values), for something that nothing else can show. classes: names of its class or of one that it comes from. match(asset): a last word, and
    the first one asked where several fit."""
    if not classes and not folder and not match:
        raise TypeError("say which assets it is for: classes=[…], folder=\"/Game/…\" or match=a function")
    return _add("asset", _need(title), classes=[classes] if isinstance(classes, str) else list(classes), folder=folder, match=match)


def values(title, folder=None):
    """Values that aren't a property of an asset. Over a class with find(asset): [Value, …], put(asset, name, value) to try one in memory, and
    write(asset, { name: value }) for the project."""
    return _add("values", _need(title), folder=folder)


def check(title, folder=None):
    """Over a function(asset) that gives [what is wrong], or yields it. warn("…") for what stops nobody."""
    return _add("check", _need(title), folder=folder)


def reviewers(folder=None, title="Reviewers"):
    """Over a function(asset) that gives the names, in the form of the setting: ["Kim", "> Sam"]. None: what the settings say."""
    return _add("reviewers", _need(title), folder=folder)


def approval(title, folder=None):
    """Over a function(asset, review) that says what an approved review still lacks, or None. review: { id, state, from, to, round, task, answers:
    [{ who, verdict, at }] }. It is asked in the folders that have "approval" in the settings, also on a build machine, where the engine isn't there:
    keep it in a file that doesn't import it."""
    return _add("approval", _need(title), folder=folder)


def on(*events, **how):
    """Over a function(event), which gets what the setting "events" sends."""
    if not events or any(e not in EVENTS for e in events):
        raise TypeError("on() takes %s" % ", ".join('"%s"' % e for e in EVENTS))
    return _add("on", how.get("title") or "", events=events, folder=how.get("folder"))


class Value:
    """One value of an extension: Value("Damage at 50 m", 12.0, lo=0, hi=60, help="…"). options: all that a text can be."""

    def __init__(self, name, value, lo=None, hi=None, help="", options=None):
        self.name, self.value, self.lo, self.hi, self.help, self.options = str(name), value, lo, hi, str(help), options


# ---------- the files ----------

def places():
    """The folders that are looked in: of the project, and of every plugin that the engine's Python knows."""
    try:
        root = E.project()["folder"]
    except Exception:
        root = ""
    out = [os.path.join(p, FOLDER) for p in list(sys.path) if p]
    for pattern in E.extensions if root else ():
        out += sorted(glob.glob(os.path.join(glob.escape(root), *pattern.split("/")), recursive=True))
    seen, there = set(), []
    for p in out:
        real = os.path.normcase(os.path.realpath(p))
        if real not in seen and os.path.isdir(p):
            seen.add(real)
            there.append(p)
    return there


def _marks():
    from . import studio
    out = {}
    if quiet(studio.off, "extensions"):
        return out
    for place in places():
        for name in sorted(os.listdir(place)):
            if name.endswith(".py") and not name.startswith("_"):
                about = quiet(os.stat, os.path.join(place, name))
                if about:
                    out[os.path.join(place, name)] = (about.st_mtime_ns, about.st_size)
    return out


def short(file):
    return "%s/%s" % (FOLDER, os.path.basename(file))


def _where(error, file):
    """What went wrong and in which line of the extension."""
    if isinstance(error, SyntaxError) and error.filename == file:
        return "line %s: %s" % (error.lineno, error.msg)
    lines = [f.lineno for f in traceback.extract_tb(error.__traceback__) if f.filename == file]
    return "%s%s: %s" % ("line %d: " % lines[-1] if lines else "", type(error).__name__, " ".join(str(error).split())[:160])


def load(again=False):
    """Loads the files that are new or were changed. All of them anew then, so that what one took back is gone. True when it did."""
    now = time.monotonic()
    if not again and _now[2] and now - _now[1] < LOOK_EVERY:
        return False
    marks, first = _marks(), not _now[2]
    _now[1:] = [time.monotonic(), True]
    if not again and marks == {f: x[0] for f, x in _files.items()}:
        return False
    del _all[:]
    _files.clear()
    for file, mark in marks.items():
        name = "%s_%08x" % (os.path.basename(file)[:-3], hash_of(file))
        beside = os.path.dirname(os.path.dirname(file))
        if beside not in sys.path:  # so that "from review_extensions import _tables" works on a build machine too
            sys.path.append(beside)
        _now[0], had, wrong = file, len(_all), ""
        try:
            spec = importlib.util.spec_from_file_location("review_extension_" + name, file)
            module = sys.modules[spec.name] = importlib.util.module_from_spec(spec)
            with open(file, "rb") as f:  # not from a .pyc: two saves in one second would look the same
                exec(compile(f.read(), file, "exec"), module.__dict__)
            if getattr(module, "NEEDS", API) > API:
                raise RuntimeError("it is for a later version of the review window (NEEDS = %s, this one has %d)" % (module.NEEDS, API))
        except (Exception, SystemExit) as error:
            del _all[had:]
            wrong = _where(error, file)
            if not (isinstance(error, ImportError) and _alone()):
                _log("%s was left out: %s\n%s" % (short(file), wrong, "".join(traceback.format_exception(type(error), error, error.__traceback__))))
            else:
                wrong = "needs the engine"
        finally:
            _now[0] = None
        _files[file] = (mark, wrong)
    return not first or bool(marks)


def _alone():
    """Whether this runs without the engine, as on a build machine."""
    return not getattr(E, "sources", None)


def _log(text):
    if _alone():
        sys.stderr.write(text + "\n")
    else:
        E.log(text, True)


def items(what, asset=None):
    """What was added of one kind, for this asset."""
    if not _now[2]:
        load()
    return [i for i in _all if i.what == what and not i.off and (asset is None or i.about(asset))]


def wrong():
    """What to tell the person about the studio's extensions. "" when all is well."""
    said = ["%s was left out, %s" % (short(f), w) for f, (_, w) in _files.items() if w and w != "needs the engine"]
    said += ["%s in %s %s, %s" % (i.title, short(i.file), "was switched off after %d mistakes" % STRIKES if i.off else "had a mistake", i.wrong) for i in _all if i.wrong]
    return "%s%s" % (said[0], ", and %d more" % (len(said) - 1) if len(said) > 1 else "") if said else ""


def there():
    """[(file, how many things it added, what is wrong)] for "Check this Unreal"."""
    return [(short(f), sum(1 for i in _all if i.file == f), w) for f, (_, w) in _files.items()]


def call(item, do, *args):
    """Calls something of an extension. Raises Failed with a sentence for the person when it has a mistake."""
    began = time.monotonic()
    try:
        got = do(*args)
        if hasattr(got, "__next__"):
            got = list(got)
    except S.Problem:
        raise  # what it says to the person on purpose
    except (Exception, SystemExit) as error:
        item.strikes += 1
        item.wrong = _where(error, item.file)
        _log("%s in %s: %s\n%s" % (item.title, short(item.file), item.wrong, "".join(traceback.format_exception(type(error), error, error.__traceback__))))
        raise Failed("Your studio's extension %s has a mistake in %s, %s." % (item.title, short(item.file), item.wrong)) from None
    took = time.monotonic() - began
    if took > SLOW:
        _log("%s in %s took %.1f seconds, and the editor stood still for them." % (item.title, short(item.file), took))
    return got


def tried(item, do, *args):
    """The same, for what can be done without: None when it has a mistake."""
    try:
        return call(item, do, *args)
    except S.Problem:
        return None


# ---------- a kind of asset ----------

def kind_of(got):
    """The studio's own kind of what is selected, or None. got: as the engine's selected() gives it."""
    names = {str(n).lower() for n in got.get("kinds") or ()}
    for i in sorted(items("asset", got["asset"]), key=lambda i: (not i.how["match"], not i.how["classes"])):  # the one that says it most closely
        if i.how["classes"] and not names & {str(c).lower() for c in i.how["classes"]}:
            continue
        if got.get("source") == "level" and not i.how["classes"] and not i.how["match"]:
            continue  # a folder alone means its assets, and not the level that happens to be open
        if not i.how["match"] or tried(i, i.how["match"], got["asset"]):
            return i
    return None


def is_address(x):
    return isinstance(x, str) and bool(re.fullmatch(S.ASSET, x)) and ".." not in x


def dress(got):
    """What a person chose, as the studio wants it shown. Raises Problem."""
    more = got.get("more") or {}
    picked = [x["asset"] for x in more.get("compare") or []] or list(more.get("sheet") or []) or [got["asset"]] + list(more.get("group") or [])
    if len(picked) < 2:
        return dress_one(got)
    alone = [x for x in (E.thing(a) for a in picked[:S.MOST_COMPARED]) if x]
    items_ = [kind_of(x) for x in alone]
    if not any(items_):
        return got
    first, rest = dress_one(alone[0]), []
    if len(set(i.id if i else None for i in items_)) == 1 and not callable(getattr(items_[0].do, "build", None)):
        rest = [dress_one(x) for x in alone[1:]]
    if not rest or any(x["source"] != first["source"] or not (x["more"].get("type")) for x in [first] + rest) or first["source"] not in BESIDE + ("data",):
        return dict(first, alone=len(picked) - 1)  # they can't stand side by side: the first one, and the page says so
    all_, type_ = [first] + rest, first["more"]["type"]
    type_ = dict(type_, values=list(dict.fromkeys(v for x in all_ for v in x["more"]["type"]["values"]))[:60], others=[x["more"]["type"]["asset"] for x in rest], group=list(dict.fromkeys(a for x in all_ for a in x["more"]["type"].get("group") or []))[:20])
    more = {k: v for k, v in first["more"].items() if k not in ("compare", "sheet", "group")}
    if first["source"] == "data":
        more["group"] = list(dict.fromkeys(a for x in all_ for a in [x["asset"]] + list(x["more"].get("group") or []) if a != first["asset"]))[:40]
    else:
        more["compare"] = []
        for n, x in enumerate(all_):
            id_ = S.slug(x["name"], 28)
            more["compare"].append({"id": "%s-%d" % (id_, n + 1) if id_ in [c["id"] for c in more["compare"]] else id_, "label": x["name"][:40], "asset": x["asset"], "about": "", "values": {}})
    return dict(first, title=got["title"], more=dict(more, type=type_))


BESIDE = ("effect", "animation", "model", "material", "screen") + S.FLAT  # what can stand side by side as versions of one review


def dress_one(got):
    item = kind_of(got)
    if not item:
        return got
    own, type_ = got["asset"], {"name": item.title, "asset": got["asset"]}
    if callable(getattr(item.do, "build", None)):
        source = "animation" if "animation" in E.sources else "effect"  # what has frames
        place = E.thing(own, source) or got
        names = tried(item, item.do.values, own) if hasattr(item.do, "values") else []
        return dict(got, source=source, at=place["at"], turn=place["turn"], more=dict({k: v for k, v in place["more"].items() if k == "new"}, type=dict(type_, own=item.id, values=[v for v in names or [] if isinstance(v, str)][:60])))
    said = call(item, item.do, own)
    if said is None:
        return got
    if not isinstance(said, dict):
        raise Failed("Your studio's extension %s should give { \"show\": …, \"values\": […] }." % item.title)
    show = said.get("show") or own
    if not is_address(show) or not E.exists(show):
        raise Failed("Your studio's extension %s wants to show %s, which isn't there." % (item.title, str(show)[:100]))
    out = (E.thing(show) if show != own else None) or got
    values = [v for v in said.get("values") or [] if isinstance(v, str) and is_address(S.file_of(v))]
    group = [a for a in said.get("group") or [] if is_address(a)]
    text = lambda k, most: {k: " ".join(str(said[k]).split())[:most]} if said.get(k) else {}
    more = dict(out["more"], type=dict(type_, values=values[:60], **text("about", 200)), **text("question", 400))
    if group and out["source"] == "data":
        more["group"] = list(dict.fromkeys(list(more.get("group") or []) + [a for a in group if a != out["asset"]]))[:40]
    elif group:  # it is a model or a sound that is shown, and these are the numbers behind it
        more["type"]["group"] = group[:20]
    return dict(out, title=got["title"], name=got["name"], more=more)


def clean_type(raw):
    """The studio's kind of a review that came from somebody else."""
    if not isinstance(raw, dict) or not is_address(raw.get("asset")):
        return None
    text = lambda v, most: " ".join(str(v or "").split())[:most]
    return dict({"name": text(raw.get("name"), 60), "asset": raw["asset"]}, **({"own": S.slug(str(raw["own"]), 40)} if raw.get("own") else {}), **{k: [a for a in raw[k] if is_address(a)][:20] for k in ("others", "group") if raw.get(k) and isinstance(raw[k], list)})


def builder(setup):
    """(item, what it does) of a review that only an extension can show. None for all others. Raises Problem when it isn't here."""
    type_ = setup.get("type") or {}
    if not type_.get("own"):
        return None
    item = next((i for i in items("asset") if i.id == type_["own"] and callable(getattr(i.do, "build", None))), None)
    if not item:
        raise S.Problem("This needs your studio's extension for %s, which isn't here or has a mistake. Get the project's latest, then open it again." % (type_.get("name") or type_["own"]))
    return item


# ---------- values ----------

def flat(asset):
    return re.sub(r"\W+", "_", asset).strip("_")


class Dressed:
    """A stage with the values that extensions add. Everything else goes through to the engine's own."""

    def __init__(self, stage, assets):
        self.stage, self.assets, self.theirs, self.was, self.on = stage, assets, {}, {}, False

    def __getattr__(self, name):
        return getattr(self.stage, name)

    def find(self):
        """{ address: (item, asset, Value) }, asked once while a review is open and again after a change."""
        if not self.on:
            self.on = True
            for a in self.assets:
                for i in items("values", a):
                    for v in tried(i, i.do.find, a) or []:
                        if isinstance(v, Value):
                            self.theirs["%s%s/%s.%s" % (PLACE, i.id, flat(a), re.sub(r"[^\w\-]+", "_", v.name).strip("_"))] = (i, a, v)
        return self.theirs

    def values(self, version, folder):
        out = list(self.stage.values(version, folder))
        for address, (i, a, v) in self.find().items():
            kind, now, *options = self.kind(v)
            out.append(dict({"name": address, "kind": kind, "value": now, "on": True, "called": v.name[:60]}, **dict({"help": v.help[:300]} if v.help else {}, **({"options": options[0]} if options else {}))))
            if v.lo is not None and v.hi is not None and kind in ("float", "int"):
                out[-1]["range"] = [v.lo, v.hi]
        return out

    @staticmethod
    def kind(v):
        x = v.value
        if v.options:
            return "choice", str(x), [str(o) for o in v.options]
        if isinstance(x, bool):
            return "bool", x
        if isinstance(x, int):
            return "int", x
        if isinstance(x, float):
            return "float", x
        return ("color" if re.fullmatch(r"#[0-9a-fA-F]{6}", str(x)) else "text"), str(x)

    def read(self, name):
        if not name.startswith(PLACE):
            return self.stage.read(name)
        got = self.find().get(name)
        return self.kind(got[2]) if got else None

    def now(self, name, otherwise):
        got = self.read(name) if name.startswith(PLACE) else None
        return got[1] if got else otherwise if name.startswith(PLACE) else self.stage.now(name, otherwise)

    def go(self, frame, values, flight, version=None):
        self.put({n: v for n, v in values.items() if n.startswith(PLACE)})
        self.stage.go(frame, {n: v for n, v in values.items() if not n.startswith(PLACE)}, flight, version)

    def try_values(self, values):
        self.put({n: v for n, v in values.items() if n.startswith(PLACE)})
        return self.stage.try_values({n: v for n, v in values.items() if not n.startswith(PLACE)})

    def put(self, values):
        for name, value in values.items():
            got = self.find().get(name)
            if got and not got[0].off and self.was.get(name, got[2].value) != value:
                item, asset, v = got
                self.was[name] = value
                call(item, item.do.put, asset, v.name, value)

    def restore(self):
        self.stage.restore()
        for name, value in list(self.was.items()):
            item, asset, v = self.theirs[name]
            if value != v.value:
                tried(item, item.do.put, asset, v.name, v.value)
        self.was.clear()

    def close(self):
        try:
            self.restore()
        finally:
            self.stage.close()
            self.theirs, self.on = {}, False

    def write(self, version, values, title):
        mine = {n: v for n, v in values.items() if n.startswith(PLACE)}
        out = self.stage.write(version, {n: v for n, v in values.items() if n not in mine}, title) if len(mine) < len(values) else {"left": [], "where": "", "how": ""}
        groups = {}
        for name, value in mine.items():
            got = self.find().get(name)
            if got:
                groups.setdefault((id(got[0]), got[1]), (got[0], got[1], {}))[2][got[2].name] = (name, value)
            else:
                out["left"].append(name)
        self.restore()
        for item, asset, some in groups.values():
            try:
                call(item, item.do.write, asset, {n: value for n, (_, value) in some.items()})
                for n, (name, value) in some.items():
                    self.theirs[name][2].value = value
            except S.Problem as p:
                out = dict(out, left=out["left"] + [name for name, _ in some.values()], how=out["how"] + " " + str(p))
        return out


def stage(setup):
    """The engine's stage for a review, with what extensions add to it."""
    made = E.stage(setup)
    type_ = setup.get("type") or {}
    assets = list(dict.fromkeys([type_.get("asset") or setup["asset"]] + behind(setup) + list(setup.get("group") or [])))
    theirs = any(v["name"].startswith(PLACE) for v in setup.get("values") or [])  # also where the extension is missing: the engine knows none of these addresses
    return Dressed(made, assets) if theirs or any(items("values", a) for a in assets) else made


def away(setup, stage):
    """What to say of values that an extension added and that nobody can try here. None when all are there."""
    gone = [v.get("called") or v["name"].rsplit(".", 1)[-1] for v in setup.get("values") or [] if v["name"].startswith(PLACE) and not stage.read(v["name"])]
    if not gone:
        return None
    some = "%s can't be tried here." % gone[0] if len(gone) == 1 else "%s and %d more can't be tried here." % (gone[0], len(gone) - 1)
    return some + " That needs your studio's extension, which isn't here or has a mistake. Get the project's latest, then open it again."


def behind(setup):
    """The other assets that the studio's kind brought along: the rest of what was picked with it, and those whose values belong to it."""
    type_ = setup.get("type") or {}
    return list(type_.get("others") or []) + list(type_.get("group") or [])


def values_in(assets, folder):
    """All values of some assets, as a review of gameplay data finds them. The first ones are there at once, the others wait under Set up."""
    s = dict(S.new_setup("data", assets[0], "values"), group=assets[1:], at=[0.0, 0.0, 0.0], turn=[0.0, 0.0, 0.0])
    aside = E.stage(s)
    aside.open()
    try:
        return [S.clean_value(v) for v in aside.values(None, folder)]
    finally:
        aside.close()


def more_values(setup, read, have, folder=None):
    """The values that the studio's kind names: single ones by their address, and all of some assets."""
    out, group = [], (setup.get("type") or {}).get("group")
    for name in (setup.get("type") or {}).get("values") or []:
        got = read(name) if name not in have else None
        if got:
            out.append(S.clean_value(dict({"name": name, "kind": got[0], "value": got[1], "on": True}, **({"options": got[2]} if len(got) > 2 else {}))))
    known = set(have) | {v["name"] for v in out}
    return out + [v for v in (values_in(group, folder) if group and folder and "data" in E.sources else []) if v["name"] not in known]


# ---------- checks, reviewers, approvals, events ----------

def look_over(assets):
    """{ bad, warn, count } of the studio's own checks. One that has a mistake is said as a warning: nobody may take it for passed."""
    out = {"bad": [], "warn": [], "count": 0}
    for a in assets:
        for i in items("check", a):
            out["count"] += 1
            name = a.rsplit("/", 1)[-1]
            try:
                got = call(i, i.do, a)
            except S.Problem as p:
                out["warn"].append(str(p))
                continue
            for x in ([got] if isinstance(got, str) else got if isinstance(got, (list, tuple)) else [])[:20]:
                if str(x).strip():
                    out["warn" if isinstance(x, Warn) else "bad"].append("%s: %s" % (name, " ".join(str(x).split())[:300]))
    return out


def asked(asset, usual):
    """Who is asked for this asset: what an extension says, or else the settings."""
    for i in items("reviewers", asset):
        got = tried(i, i.do, asset)
        if isinstance(got, (list, tuple)) and any(str(x).strip() for x in got):
            return [str(x).strip()[:80] for x in got if str(x).strip()][:20]
    return usual


def lacks(asset, item):
    """What an approved review still lacks, by the studio's own rules: [text]. A rule with a mistake is not a rule that says yes."""
    out, handed = [], item["handed"]
    review = {"id": item["id"], "state": item["state"], "from": item["from"], "to": list(item["to"]), "round": item["round"], "task": handed["task"],
              "answers": [{"who": w, "verdict": e["verdict"], "at": e["at"]} for w, e in item["answers"].items()]}
    for i in [x for x in _rules() if x.about(asset)]:
        try:
            got = call(i, i.do, asset, review)
        except S.Problem as p:
            got = str(p).rstrip(".")
        out += [" ".join(str(x).split())[:200] for x in ([got] if isinstance(got, str) else got or []) if str(x).strip()]
    return out


def _rules():
    if not _now[2]:
        load()
    return [i for i in _all if i.what == "approval"]  # never switched off


def unread_rules():
    """The files with a rule for approvals that could not be loaded here: ["review_extensions/a.py: why"]."""
    out = []
    for file, (_, w) in _files.items():
        if w:
            text = quiet(lambda: open(file, encoding="utf-8", errors="replace").read()) or ""
            if re.search(r"^\s*@\w*\.?approval\(", text, re.M):
                out.append("%s has a rule for approvals and can't be read: %s" % (short(file), "it needs the engine, so keep the rule in a file of its own" if w == "needs the engine" else w))
    return out


def happened(event):
    for i in items("on", event.get("asset")):
        if event.get("event") in i.how["events"]:
            tried(i, i.do, dict(event))
