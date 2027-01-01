# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Asks an engine everything the review process will ask of it, and says what is missing: the test of the contract.

An add-on hands over its Engine and a Bench: a small project to try it on, and the few things that only a test does, like
pressing undo. Each line is "ok", "NO" with why, or "skipped" for what the engine says it doesn't have. No line names anything
of the project. The project is as it was afterwards.

    lines = conform.run(engine, bench, turn)      turn(): lets the editor run for one frame
    yield from conform.steps(engine, bench, add)  the same inside an editor, one yield a frame
"""
import json
import os
import shutil
import time

from . import setup as S
from . import graphs, layout, pictures, waves
from .kept import EARLIER

KINDS = {"effect": "an effect", "sequence": "a sequence", "animation": "an animation", "model": "a model", "material": "a material", "screen": "an interface screen", "level": "the open level", "sound": "a sound", "picture": "a texture", "data": "gameplay data"}
PATIENCE = 20.0  # seconds for one picture, a recording or a shot
SIZE = (640, 360)


class Bench:
    """What to try the engine on. samples: { source: { asset, own, outside } }: an asset for each kind of review it has, a
    number of its own (User.Width) and the address of a number in another asset that it uses, where there are any."""

    samples = {}
    files = ()           # the files on the disk of some of these samples, as source control would name them
    folder = ""          # for the pictures on the way
    answers = False      # ask() is answered with yes by itself, as nobody sits here
    writes = True        # the project is there to be written into; without it nothing in it is touched
    plays = True         # a game may be started

    def scene(self):
        """The names of all that stands in the open level or scene, to see that a review leaves nothing there."""
        return None

    def undo(self):
        """What Ctrl+Z does. Returns False where there is no way to press it."""
        return False

    def own_step(self):
        """Changes something small, the way a person would, as one step for undo. Returns False where nobody can."""
        return False

    def own_step_there(self):
        """Whether that change is still there."""
        return False

    def fire(self, asset):
        """Starts the effect in the running game. Returns False where there is no game to do it in."""
        return False

    def end_game(self):
        """Stops the running game."""

    def felt(self, address):
        """The value that a running game reads at this address right now. None where nobody can tell."""
        return None


class Missing(Exception):
    pass


def plain(x, at="it"):
    """That JSON can carry it, but for the bytes of a recording. Raises Missing with where it is not."""
    if isinstance(x, (str, int, float, bool, bytes)) or x is None:
        return x
    if isinstance(x, (list, tuple)):
        for i, y in enumerate(x):
            plain(y, "%s[%d]" % (at, i))
        return x
    if isinstance(x, dict):
        for k, y in x.items():
            if not isinstance(k, str):
                raise Missing("%s has a key that is no text" % at)
            plain(y, "%s.%s" % (at, k))
        return x
    raise Missing("%s is a %s, not plain data" % (at, type(x).__name__))


def view_is(v):
    three = lambda x: isinstance(x, (list, tuple)) and len(x) == 3 and all(isinstance(n, (int, float)) for n in x)
    if not isinstance(v, dict) or not three(v.get("at")) or not three(v.get("turn")) or not isinstance(v.get("fov") or v.get("wide"), (int, float)):
        raise Missing("a view is { at: [x, y, z], turn: [a, b, c], fov } or { at, turn, wide }")
    if {"at", "turn"} | {k for k in v if k in ("fov", "wide")} != set(v):
        raise Missing("a view has nothing but at, turn and fov or wide: the rest would not reach a colleague")
    return v


def cameras_are(list_, screen=False):
    ids = [c.get("id") for c in list_]
    if len(set(ids)) != len(ids) or "all" in ids or not all(isinstance(i, str) and i == S.slug(i, 60) or screen for i in ids):
        raise Missing("every camera has an id of its own, in small letters, digits and dashes")
    for c in list_:
        if not c.get("name") or not c.get("from") or not isinstance(c.get("on"), bool):
            raise Missing("a camera says its name, where it is from, and whether it is on")
        if screen:
            if not (isinstance(c.get("screen"), (list, tuple)) and len(c["screen"]) == 2):
                raise Missing("a size of screen is screen: [wide, high]")
        else:
            view_is(c.get("view"))
    return list_


def steps(engine, bench, add):
    """Every part of the contract. add(True, False or None for skipped, what, more)."""
    def one(what, f, more=lambda got: ""):
        try:
            got = f()
        except NotImplementedError:
            add(False, what, "not written yet")
        except S.Problem as p:
            add(False, what, str(p))
        except Missing as m:
            add(False, what, str(m))
        except Exception as error:
            add(False, what, "%s: %s" % (type(error).__name__, error))
        else:
            add(True, what, more(got))
            return got
        return None

    def true(x, why):
        if not x:
            raise Missing(why)
        return x
    shutil.rmtree(bench.folder, ignore_errors=True)
    os.makedirs(bench.folder, exist_ok=True)

    # ---------- the editor ----------
    def project():
        p = plain(engine.project())
        true(isinstance(p.get("name"), str) and os.path.isdir(p.get("folder") or ""), "project() gives name, folder and saved")
        os.makedirs(p["saved"], exist_ok=True)
        return p
    one("the project and where its files go", project)
    one("a line in the log", lambda: engine.log("The review contract is being checked"))
    one("the person's name", lambda: true(isinstance(engine.user(), str), "a text, which may be empty"))
    if bench.answers:
        got = []
        one("a question", lambda: engine.ask("Check", "Is somebody there?", got.append))
        yield from until(lambda: got)
        one("its answer comes once, as yes or no", lambda: true(got in ([True], [False]), "it got %s" % got))
    else:
        add(None, "a question", "nobody is here to answer it")

    # ---------- what there is ----------
    def item(x):
        plain(x)
        true({"source", "asset", "name", "title", "at", "turn", "more"} <= set(x), "source, asset, name, title, at, turn and more")
        true(x["source"] in S.SOURCES, "the source is one of %s" % ", ".join(S.SOURCES))
        return x
    one("what is selected", lambda: item(engine.selected()))
    one("what is selected, looked at closer", lambda: item(engine.chosen()))
    one("several at once, what is selected", lambda: [item(x) for x in engine.things()], lambda got: len(got))
    if bench.files:
        one("several at once, by their files", lambda: true((lambda got: len(got) == len(bench.files) and [item(x) for x in got])(engine.things(list(bench.files))), "one for each of %d files" % len(bench.files)), lambda got: ", ".join(x["name"] for x in got))
    one("the open level", lambda: true(plain(engine.level())["asset"], "asset and name"))
    one("where the person looks from", lambda: view_is(engine.view()))
    one("the cameras of the level", lambda: cameras_are(engine.cameras()), lambda got: len(got))
    first = next((x["asset"] for x in bench.samples.values()), None)
    one("an asset by its address", lambda: item(engine.thing(first)) if engine.thing(first) else None, lambda got: got["source"] if got else "not here")
    one("an asset is there", lambda: true(first and engine.exists(first) is True, "exists() said no"))
    one("one that nobody made is not", lambda: true(engine.exists((first or "/x/y") + "_that_nobody_made") is False, "exists() said yes"))
    one("the program's own check of an asset", lambda: true((lambda v: v is None or {"looked", "bad", "warn"} <= set(v))(plain(engine.validate(first))), "looked, bad and warn"))
    one("what can be counted of an asset", lambda: plain(engine.measured(first)))
    one("the files behind an asset, each with its letters", lambda: true((lambda m: all(isinstance(k, str) and isinstance(v, str) for k, v in m.items()) and (not m or m == engine.marks(first)))(plain(engine.marks(first))), "{ asset: letters }, the same twice"), lambda got: "")
    one("what stands in the level", lambda: true((lambda s: all({"name", "what", "at", "turn", "size"} <= set(x) for x in s.values()) and (not s or s == engine.standing()))(plain(engine.standing())), "name, what, at, turn and size of each, the same twice"))
    for view, x, y, name in (bench.samples.get("level") or {}).get("spots") or []:
        got = one("what a spot of a picture shows, %s" % (name or "nothing"), lambda: (engine.under(view, x, y, SIZE[0] / float(SIZE[1])) or {"name": ""}))
        if got:
            one("and that is right", lambda: true((not name and not got.get("id")) or (got["name"] == name and got["id"] in engine.standing()), "it says %s" % (got["name"] or "nothing")))
        if got and got.get("id"):
            was = engine.view()
            one("the way there, and it is selected", lambda: (engine.go_to(got["id"], view), true(max(abs(a - b) for a, b in zip(engine.view()["at"], view["at"])) < 0.5, "the person stands somewhere else")) and None)
            one("and back", lambda: engine.go_to(None, was))
    control = one("source control", engine.control, lambda got: got.name if got else "none here")
    if control:
        one("what the others don't have yet", lambda: true(isinstance(plain(control.not_submitted([first])), (list, tuple)), "a list of names"))

    # ---------- each kind of review ----------
    for source in S.SOURCES:
        if source == "game":
            continue
        if source not in engine.sources:
            add(None, "a review of %s" % KINDS[source], "this engine has none")
            continue
        if source not in bench.samples:
            add(None, "a review of %s" % KINDS[source], "nothing to try it on")
            continue
        yield from review(engine, bench, source, bench.samples[source], one, add, true)
    if bench.plays:
        yield from game(engine, bench, one, add, true)


def until(f):
    began = time.monotonic()
    while not f() and time.monotonic() - began < PATIENCE:
        yield
    return f()


def review(engine, bench, source, x, one, add, true):
    """One review from opening it to leaving no trace, with a pick written and taken back."""
    says, asset, own, outside = (lambda what: "%s: %s" % (source, what)), x["asset"], x.get("own"), x.get("outside")
    left = lambda: json.dumps([engine.mark(asset) if source != "level" else None, sorted(engine.not_saved(asset)), engine.cameras() if source not in S.FLAT + ("screen",) else None, engine.level(), bench.scene()], sort_keys=True)
    stepped = bench.writes and bench.own_step() is not False
    if source == "level":  # it uses too much to tell whether two are the same, so nobody asks
        before = left()
    else:
        before = one(says("its letters, the same twice"), lambda: true((lambda a, b: a and a == b)(engine.mark(asset), engine.mark(asset)), "mark() has to be the same for the same files, and there for a saved one") and left())
    s = S.new_setup(source, asset, "check")
    s.update(at=x.get("at") or [0.0, 0.0, 0.0], turn=[0.0, 0.0, 0.0])
    if source not in S.FLAT:
        view = engine.view()
        s["at"] = x.get("at") or list(view["at"])
    stage = one(says("opens"), lambda: opened(engine, s))
    if not stage:
        bench.undo() if stepped else None
        return
    try:
        s.update({k: v for k, v in (one(says("what there is to know about it"), lambda: plain(stage.settle(True))) or {}).items() if k != "compare"})
        stage.know(s)
        if source == "model" and engine.layout(asset, bench.folder):
            def laid():
                got = engine.layout(asset, bench.folder)
                true(all(p["name"] and len(p["corners"]) % 3 == 0 and p["corners"] and max(p["corners"]) < min(len(p["points"]), len(p["places"])) for p in got), "a part without a name, or a corner without a point or a place")
                return ", ".join("%s: %d triangles, %s px/cm" % (p["name"], len(p["corners"]) // 3, (layout.density_of(p["points"], p["corners"], p["places"], p["texture"]) or ["no"])[0]) for p in got[:4])
            one(says("how it lies in its texture"), laid, str)
        if engine.tells:
            def told():
                got = graphs.listed(engine.facts(asset, bench.folder))
                true(json.dumps(got) == json.dumps(graphs.listed(engine.facts(asset, bench.folder))), "asked twice, it is not the same")
                return "%d values" % sum(len(n["in"]) for g in got for n in g["nodes"])
            one(says("all that is set in it"), told, str)
        if source == "data":
            yield from data(engine, stage, bench, s, outside, one, add, says, true)
        elif source in S.FLAT:
            yield from flat(stage, bench, source, one, says, true)
        else:
            yield from moving(stage, bench, source, s, own, outside, one, add, says, true, view)
    finally:
        one(says("closes"), stage.close)
    if before:
        one(says("leaves nothing behind"), lambda: true(left() == before, "the asset, the level or what is not saved is another one than before"))
    if source in EARLIER:
        beside(engine, bench, s, asset, one, says, true)
    if stepped:
        bench.undo()
        yield
        one(says("undo still takes back what the person did before it"), lambda: true(not bench.own_step_there(), "it took back a step of the review's own"))
    if (own or outside) and bench.writes:
        yield from written(engine, bench, s, own, outside, one, add, says, true)


def beside(engine, bench, s, asset, one, says, true):
    """A file of it as it was before, opened beside today's. Here it is a copy of today's."""
    file = engine.file_of(asset)
    there = file and os.path.exists(file) and engine.earlier(asset, "check")
    if not there:
        return
    today = engine.mark(asset)
    os.makedirs(os.path.dirname(there[0]), exist_ok=True)
    shutil.copyfile(file, there[0])
    stage = one(says("an earlier file of it opens"), lambda: opened(engine, dict(s, asset=there[1])))
    if stage:
        plainly = lambda found: {v["name"]: S.shown(S.clean_value(plain(v))["value"]) for v in found if S.effect_name(v["name"])}
        own = plainly(s["values"])
        try:
            one(says("with values of its own"), lambda: true((lambda got: all(got.get(n) == v for n, v in own.items()))(plainly(stage.values(None, bench.folder))), "they are not the ones in the file"))
        finally:
            one(says("the earlier one closes"), stage.close)
    one(says("and today's is as it was"), lambda: true(engine.mark(asset) == today and not engine.not_saved(asset), "opening the earlier one changed it"))


def opened(engine, s):
    stage = engine.stage(s)
    stage.open()
    return stage


def moving(stage, bench, source, s, own, outside, one, add, says, true, view):
    found = one(says("its values, found without typing"), lambda: [S.clean_value(plain(v)) for v in stage.values(None, bench.folder)], len) or []
    if own:
        one(says("the one to try is among them"), lambda: true(own in [v["name"] for v in found], "values() has no %s" % S.short(own)))
    if outside:
        got = one(says("a value in another asset"), lambda: true(plain(stage.read(outside)), "read() gave none"))
        if got:
            found = found + [S.clean_value(dict({"name": outside, "kind": got[0], "value": got[1]}, **({"options": got[2]} if len(got) > 2 else {})))]
    s["values"] = found
    cams = one(says("cameras to start with"), lambda: true(cameras_are(stage.cameras() or [{"id": "view", "name": "View", "from": "the person", "on": True, "view": view}], source == "screen"), "none"), len)
    if not cams:
        return
    s["cameras"] = cams
    stage.know(s)
    looks, n = [c["id"] for c in cams if c["on"]][:2] or [cams[0]["id"]], [0]

    def shot(camera, frame, values):
        stage.go(frame, values, None if source != "screen" else {"animation": (s.get("animations") or [""])[0], "behind": "dark"}, None)
        began, tried = time.monotonic(), time.monotonic()
        while stage.again() and time.monotonic() - began < PATIENCE:
            yield
            if time.monotonic() - tried > 1.0:
                tried = time.monotonic()
                stage.go(frame, values, None, None)
        for _ in range(3):
            yield
        n[0] += 1
        file = os.path.join(bench.folder, "%s-%d.png" % (source, n[0]))
        stage.picture(camera, file, SIZE)
        there = yield from until(lambda: stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0)
        if not there:
            raise Missing("no picture in %d seconds" % PATIENCE)
        with open(file, "rb") as f:
            raw = f.read()
        if not waves.picture_size(raw):
            raise Missing("the picture is no .png")
        return raw

    noise = [2.0]  # what an engine that smooths over time leaves between two pictures of one moment

    def pair(what, a, b, same, why):
        for turn in range(3):  # a driver without a graphics card loses a color now and then. What the engine gets wrong is wrong each time
            try:
                x = yield from shot(*a)
                y = yield from shot(*b)
            except (Missing, S.Problem) as m:
                return add(False, says(what), str(m))
            except Exception as error:
                return add(False, says(what), "%s: %s" % (type(error).__name__, error))
            far = (min if same else max)(pictures.apart(x, y))
            most = max(0.35, min(1.9, 2 * far)) if noise[0] == 2.0 else noise[0]  # the first two are of one moment: they say how far that is
            good = far <= most if same else far > most
            if good and (far < 0.9 or not same) or turn == 2:
                break
        noise[0] = most
        if not good and pictures.black(x) and pictures.black(y):  # drawing in software loses colors now and then, and here all of them
            return add(None, says(what), "both pictures are black, so nothing can be told")
        if not good and not same and source == "material" and far < 0.9 and b[1] != a[1]:
            return add(None, says(what), "a ball with an even paint looks the same from every side")
        add(good, says(what), ", ".join((["to %.2f of 255" % far] if same and far else []) + (["on try %d" % (turn + 1)] if turn else [])) if good else "%s, %.2f of 255 apart" % (why, far))
    today = {v["name"]: v["value"] for v in found}
    late = min(30, (s["frames"] - 1) * 2 // 3)  # far enough for something slow to have moved
    one(says("the person's own view through a camera, and back"), lambda: (stage.look(looks[0]), stage.look(None)))
    if source != "screen":
        one(says("where a camera is"), lambda: view_is(stage.view_of(looks[0])))
    yield from pair("the same moment twice is the same picture", (looks[0], late, today), (looks[0], late, today), True, "two pictures of one moment differ")
    if late:
        yield from pair("another frame is another picture", (looks[0], late, today), (looks[0], 0, today), False, "nothing moved")
        before, far = [], (255.0, 255.0)
        for _ in range(2):  # taken before it goes on: an engine that stays at the later frame would give that one twice
            before.append((yield from quietly(shot(looks[0], late, today))))
        for turn in range(3):  # as above: what an engine gets wrong is wrong each time
            yield from quietly(shot(looks[0], min(late + 3, s["frames"] - 1), today))
            again = yield from quietly(shot(looks[0], late, today))
            far = min([far] + [pictures.apart(x, again) for x in before if x and again], key=min)
            if min(far) <= noise[0]:
                break
        good = min(far) <= noise[0]
        add(good, says("back to a frame from a later one"), ("on try %d" % (turn + 1) if turn else "") if good else "it is not the same picture as before, %.2f of 255 apart in its colors and %.2f in its shapes" % far)
    if source in stage.STANDS:  # in another place, and back
        view, was = stage.view_of(looks[0]) or cams[0]["view"], {"at": s["at"], "turn": s["turn"]}
        lit = one(says("places with even light"), lambda: true([c for c in plain(stage.even(view, was)) if c["id"] and c["name"] and view_is(c["view"]) and c["stand"]["light"]["id"]], "none"), len) or [] if stage.even else []
        s["cameras"] = cams + [dict(c, on=True, **{"from": "even light"}) for c in lit]
        stage.know(s)

        def there_and_back(camera, place):
            one(says("it goes to another place"), lambda: stage.stand(place))
            got = yield from quietly(shot(camera, late, today))
            one(says("and back to its own"), lambda: stage.stand(None))
            return got
        for c in lit[:1] + lit[-1:] if len(lit) > 1 else lit:
            seen = yield from there_and_back(c["id"], c["stand"])
            add(bool(seen) and not pictures.black(seen), says("a picture there: %s" % c["name"]), "" if seen and not pictures.black(seen) else "it is black" if seen else "none came")
        yield from pair("and in its own place the picture from before", (looks[0], late, today), (looks[0], late, today), True, "it is another one")
    def counted():
        got = plain(stage.counts())
        true(got is None or isinstance(got, dict) and all(f.isdigit() and isinstance(x, dict) and all(isinstance(c, int) and c >= 0 for c in x.values()) for f, x in got.items()), "counts() gives { frame: { a part of it: how many } }, or None")
        return max(sum(x.values()) for x in got.values()) if got else "it isn't told here"
    one(says("what its moments cost"), counted, str)
    if len(looks) > 1:
        yield from pair("another camera is another picture", (looks[0], late, today), (looks[1], late, today), False, "both see the same")
    for name, what in ((own, "one of its own values"), (outside, "a value in another asset")):
        v = next((v for v in found if v["name"] == name), None)
        if not v:
            continue
        other = dict(today, **{name: v["max"] if v["max"] != v["value"] else v["min"]})
        yield from pair("%s changes the picture" % what, (looks[0], late, today), (looks[0], late, other), False, "the picture is the same")
        if name == outside:
            one(says("the project's own value is still known"), lambda: true(abs(float(stage.now(outside, -1)) - float(v["value"])) < 1e-3, "now() gave the one being tried"))
        yield from pair("and back is the picture from before", (looks[0], late, today), (looks[0], late, today), True, "it is another one")


def data(engine, stage, bench, s, address, one, add, says, true):
    """Values that no picture has to show: the running game has them."""
    found = one(says("its values, found without typing"), lambda: true([S.clean_value(plain(v)) for v in stage.values(None, bench.folder)], "none"), len) or []
    v = next((v for v in found if v["name"] == address), None)
    one(says("each by its full address"), lambda: true(not [v for v in found if S.effect_name(v["name"])] and v, "values() has no %s" % S.short(address)))
    if not v:
        return
    try:
        logic = engine.graphs(s["asset"], bench.folder)
    except Exception as error:
        logic = add(False, says("its graphs of nodes"), "%s: %s" % (type(error).__name__, error))
    if logic:
        def whole():
            clean = graphs.clean(plain(logic))
            true(all(g["nodes"] for g in clean) and [len(g["links"]) for g in clean] == [len(g["links"]) for g in logic], "a graph without a node, or a link to a node that isn't there")
            pins = {(n["id"], p["id"]) for g in clean for n in g["nodes"] for side in ("in", "out") for p in n.get(side) or []}
            true(all((a, p) in pins and (b, q) in pins for g in clean for a, p, b, q in g["links"]), "a link to a pin that isn't there")
            true(not graphs.differs(graphs.compare(clean, graphs.clean(plain(engine.graphs(s["asset"], bench.folder))))), "asked twice, they are not the same")
            return "%d, with %d nodes" % (len(clean), sum(len(g["nodes"]) for g in clean))
        one(says("its graphs of nodes"), whole, str)
    s["values"], s["cameras"] = found, one(says("something to look at while it changes"), lambda: true(cameras_are(stage.cameras()), "no camera")) or []
    stage.know(s)
    other = v["max"] if v["max"] != v["value"] else v["min"]
    one(says("other values, tried"), lambda: stage.go(0, dict({x["name"]: x["value"] for x in found}, **{address: other}), None, None))
    yield
    one(says("the project's own value is still known"), lambda: true(abs(float(stage.now(address, -1)) - float(v["value"])) < 1e-3, "now() gave the one being tried"))
    one(says("why a game would have to wait for them"), lambda: true(isinstance(stage.waits(), str), "a text, which may be empty"))
    if bench.felt(address) is None:
        add(None, says("a running game has it"), "nobody here can tell")
    else:
        one(says("a running game has it"), lambda: true(abs(float(bench.felt(address)) - float(other)) < 1e-3 or stage.waits(), "it has another one, and waits() says nothing"))
    stage.restore()
    yield
    one(says("and the project's own afterwards"), lambda: true(abs(float((stage.read(address) or (0, float("nan")))[1]) - float(v["value"])) < 1e-3, "read() gave another one"))


def quietly(steps_):
    try:
        return (yield from steps_)
    except Exception:
        return None


def flat(stage, bench, source, one, says, true):
    pieces = one(says("what it is made of"), lambda: true([p for p in plain(stage.pieces()) if {"id", "asset", "label"} <= set(p)], "id, asset and label of each"), len) or []
    for p in pieces[:2]:
        got = one(says("the recording" if source == "sound" else "the picture"), lambda: plain(stage.media(p["id"], os.path.join(bench.folder, p["id"]))) or {})
        if source == "sound" and got == {}:
            r = one(says("played once to record it"), lambda: stage.record(p["id"], {}, bench.folder, 3.0))
            if r:
                began = time.monotonic()
                try:
                    while not r.done and time.monotonic() - began < PATIENCE:
                        r.tick()
                        yield
                    got = {"raw": r.raw, "ending": ".wav"}
                finally:
                    if not r.done:
                        r.stop()
        if got:
            one(says("in a form the page can show"), lambda: true(waves.wave_info(got["raw"] or b"") if source == "sound" else waves.picture_size(got["raw"] or b""), "a .wav, or a .png or .jpg"))


def written(engine, bench, s, own, outside, one, add, says, true):
    """The pick goes into the project as one step, and one undo takes it back."""
    names = [n for n in (own, outside) if n]
    stage = one(says("opens again to write"), lambda: opened(engine, s))
    if not stage:
        return
    try:
        read = lambda: {n: float((stage.read(n) or (0, float("nan")))[1]) for n in names}
        was = one(says("the values as the project has them"), read)
        new = {n: was[n] + 1 for n in names} if was else {}
        got = one(says("writes the pick"), lambda: true((lambda r: r if {"left", "where", "how"} <= set(plain(r)) else None)(stage.write(None, new, "Check the contract")), "left, where and how")) if was else None
        for _ in range(3):
            yield
        if got:
            stage.close()
            stage.open()
            put = [n for n in names if n not in got["left"]]
            now = read()
            one(says("what it wrote is there, and it says what is not"), lambda: true(all(abs(now[n] - new[n]) < 1e-3 for n in put) and all(abs(now[n] - was[n]) < 1e-3 for n in got["left"]), "left and the project say two things"), lambda _: "%d of %d" % (len(put), len(names)))
            if put:
                one(says("it is not saved behind the person's back"), lambda: true(all(engine.not_saved(s["asset"] if S.effect_name(n) else S.file_of(n)) for n in put), "not_saved() is empty after a write"))
                if bench.undo() is False:
                    stage.write(None, was, "Check the contract")
                    add(None, says("one undo takes it back"), "nobody is here to press it")
                else:
                    yield
                    stage.close()
                    stage.open()
                    one(says("one undo takes it back"), lambda: true(all(abs(v - was[n]) < 1e-3 for n, v in read().items()), "the values are not as before"))
    finally:
        one(says("closes after writing"), stage.close)


def game(engine, bench, one, add, true):
    now = one("whether a game runs", lambda: true((lambda g: g if {"running", "words", "warn"} <= set(plain(g)) else None)(engine.game()), "running, words and warn"))
    x = bench.samples.get("effect")
    if not now or "game" not in engine.sources or not x:
        return add(None, "a shot from the running game", "this engine has none" if "game" not in engine.sources else "no effect to wait for")
    if not now["running"]:
        one("starts the game", engine.start_game)
        yield from until(lambda: engine.game()["running"])
    watch = one("listens for effects", engine.watch)
    if not watch:
        return
    watch.new()
    folder = os.path.join(bench.folder, "shot")
    catch = one("waits for a shot", lambda: engine.catch(x["asset"], folder, 6, 60, SIZE))
    for _ in range(3):
        if catch:
            catch.tick()
        yield
    if bench.fire(x["asset"]) is False:
        if catch:
            catch.forget()
        return add(None, "a shot from the running game", "nobody is here to fire it")
    heard, last = [], [time.monotonic()]

    def turn():
        heard.extend(watch.new())
        catch.tick()
        if (not heard or not catch.views) and time.monotonic() - last[0] > max(3.0, PATIENCE / 12):
            last[0] = time.monotonic()  # again, as anybody would: players may still have been joining
            bench.fire(x["asset"])
        return catch.done and heard  # it may look for new ones less often than it takes pictures
    try:
        yield from until(turn)
        one("hears an effect that starts", lambda: true([h for h in plain(heard) if h["asset"] == x["asset"] and h["name"]], "asset and name of it"))
        one("the shot is caught", lambda: true(catch.done and catch.found == x["asset"], "it stands at %s" % catch.state))
        one("from every player and a few more places", lambda: true(catch.views and all({"id", "name", "from"} <= set(v) for v in catch.views), "views has id, name and from"), lambda _: len(catch.views))
        one("each of its frames from each view", lambda: true(catch.files and all(os.path.exists(os.path.join(catch.folder, f)) for f in catch.files.values()) and all("%s-%03d" % (v["id"], f) in catch.files for v in catch.views for f in range(catch.frame)), "a picture is missing"), lambda _: len(catch.files))
        one("the values it was fired with", lambda: [S.clean_value(plain(v)) for v in catch.values()], len)
    finally:
        one("lets go of the game", catch.forget)
    # any moment, with no effect to wait for
    level = engine.level()["asset"]
    moment = one("catches the game from this very moment", lambda: engine.catch(level, os.path.join(bench.folder, "moment"), 4, 60, SIZE, None, None, True))
    if moment:
        try:
            yield from until(lambda: moment.tick() or moment.done)
            one("four frames of it, from every player", lambda: true(moment.done and moment.found == level and moment.frame == 4 and all(os.path.exists(os.path.join(moment.folder, f)) for f in moment.files.values()) and any(v.get("player") or "sees" in v["from"] for v in moment.views), "it stands at %s, frame %s, of %s" % (moment.state, moment.frame, moment.found)), lambda _: len(moment.files))
        finally:
            one("and lets go again", moment.forget)
    bench.end_game()
    yield


def run(engine, bench, turn=lambda: time.sleep(0.001)):
    """All of it, at once. Returns the lines."""
    return list(each(engine, bench, turn))


def each(engine, bench, turn):
    """One line after the other, as they come."""
    lines = []
    for _ in steps(engine, bench, lambda ok, what, more="": lines.append(line(ok, what, more))):
        yield from lines
        lines.clear()
        turn()
    yield from lines


def line(ok, what, more=""):
    return "%-8s%s%s" % ("ok" if ok else "skipped" if ok is None else "NO", what, ": %s" % more if more not in ("", None) else "")
