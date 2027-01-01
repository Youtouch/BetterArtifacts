# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Check this Unreal: does everything the review window counts on work in this editor? About a minute, then a short report.

The report (ReviewKit/unreal-check.txt in the project) names no asset, level or folder, so it can be sent as it is. Every
line is one thing the window needs: "ok", "NO" with why, or "skipped". The project is as it was afterwards.
"""
import os
import re
import shutil
import threading
import time
import zlib

import unreal

import review_kit_bridge as rk

from review_kit_core import conform, engine, pages, pictures, proof, setup as S, studio, team, waves

from . import editor as E
from . import data, flats, names, things, toolset
from .game import Beside, Clock, Lens, OwnEyes, apart, player_view, same, seconds, worlds
from .stage import Stage
from review_kit_core.live import Guest, Host, write_code

WALK = "/Engine/Tutorial/SubEditors/TutorialAssets/Character/Tutorial_Walk_Fwd"
STOCK = ("/Niagara/DefaultAssets/Templates/Systems/SimpleExplosion", "/Niagara/DefaultAssets/Templates/Systems/FountainLightweight", "/Niagara/DefaultAssets/DefaultSystem")
FILES = (("picture", "a texture written out as a picture", "/Engine/EngineResources/DefaultTexture"), ("sound", "a sound wave written out", "/Engine/EditorSounds/Notifications/CompileSuccess"),
         ("sound", "a Sound Cue or MetaSound, played once and recorded", "/Engine/EditorSounds/Notifications/CompileSuccess_Cue"))
SKY = "/Engine/EngineSky/BP_Sky_Sphere"
SIZE = (640, 360)


PARTS = {"names": "the names", "handing": "handing over", "asking": "source control", "effect": "an effect", "colors": "the colors", "others": "an animation, a model and a material", "files": "sounds and textures",
         "screen": "an interface screen", "values": "gameplay values", "text": "a text", "together": "reviewing together", "contract": "the contract", "game": "the running game"}


HIDDEN = {"_ObjectBase": "Object"}  # stands in Unreal's listing of its Python, but not in the module


def hidden(text):
    """An error without the names in it."""
    text = re.sub(r"(/[\w.\-:]+){2,}", "(a path)", str(text))
    return re.sub(r"[A-Za-z]:[\\/][^\s'\"]+", "(a path)", text).replace("\n", " ")[:200]


def brightness(path):
    """How bright a picture is on average, 0 to 255: enough to tell a dark copy from a true one."""
    with open(path, "rb") as f:
        return pictures.brightness(f.read())


class Check:
    """steps() is a generator: each yield is one turn of the editor. tick() until done."""

    def __init__(self, folder, out, agent, say):
        self.folder, self.out, self.agent, self.say = folder, out, agent, say
        self.lines, self.done, self.stage, self.clock, self.played = [], False, None, None, False
        self.ending, self.of = False, None  # of: the effect it was tried on
        self.run = self.steps()

    def add(self, ok, what, more=""):
        self.lines.append("%-8s%s%s" % ("ok" if ok else "skipped" if ok is None else "NO", what, ": %s" % more if more != "" else ""))
        self.say(what)

    @property
    def bad(self):
        return sum(1 for x in self.lines if x.startswith("NO"))

    def tick(self):
        try:
            next(self.run)
        except StopIteration:
            self.finish()
        except Exception as error:
            unreal.log_error(f"Review: check: {error}")
            self.add(False, "the check stopped", hidden(error))
            self.finish()

    def finish(self):
        self.ending = True
        self.close()
        text = "Review window check\n%s\n%s\n" % (time.strftime("%Y-%m-%d %H:%M"), "\n".join(self.lines))
        os.makedirs(os.path.dirname(self.out), exist_ok=True)
        with open(self.out, "w", encoding="utf-8") as f:
            f.write(text)
        unreal.log("Review: %s" % text)
        shutil.rmtree(self.folder, ignore_errors=True)
        self.done = True

    def close(self):
        if self.clock:
            self.clock.release()
        if self.stage:
            E.quiet(self.stage.close)
        if self.played:
            E.quiet(E.subsystem("LevelEditorSubsystem").editor_request_end_play)
        self.clock = self.stage = None
        self.played = False

    def game_over(self):
        """The game ends while the check looks at it: nothing here may hold on to it."""
        if not self.done and not self.ending:
            self.run.close()
            self.add(False, "the running game", "it was stopped during the check")
            self.finish()

    def waits(self, until, seconds):
        end = time.monotonic() + seconds
        while not until() and time.monotonic() < end:
            yield
        return bool(until())

    def steps(self):
        os.makedirs(self.folder, exist_ok=True)
        lib = unreal.SystemLibrary
        self.add(True, "Unreal", str(E.quiet(lib.get_engine_version) or "?").split("-")[0])
        chrome = re.search(r"Chrome/(\d+)", self.agent or "")
        self.add(True, "the page talks to Unreal, in Chromium", chrome.group(1) if chrome else "version unknown")
        from review_kit_core import extend
        extend.load()
        if extend.there():
            self.add(not extend.wrong(), "the studio's own extensions", "%d files, %d additions" % (len(extend.there()), sum(n for _, n, _ in extend.there())) + (", and the window's first page says what is wrong" if extend.wrong() else ""))
        for part in (self.names, self.handing, self.asking, self.effect, self.others, self.files, self.screen, self.values, self.text, self.together, self.contract, self.game):
            if not (yield from self.guard(part)):
                self.close()
            yield

    def guard(self, part):
        """One part that fails doesn't keep the rest from being looked at."""
        try:
            yield from part() or ()
            return True
        except Exception as error:
            unreal.log_error(f"Review: check: {error}")
            self.add(False, "the check of %s stopped" % PARTS[part.__name__], hidden(error))

    def names(self):
        """Every name of Unreal's Python that the window uses. They are Epic's names, so the ones that are missing can stand in the report."""
        def has(path):
            what = unreal
            for n in path.split("."):
                what = getattr(what, HIDDEN.get(n, n), None)
            return what is not None
        missing = [n for n in names.TOP + names.EXACT if not has(n)]
        missing += [n for n, kinds in names.ANY.items() if not any(has("%s.%s" % (k, n)) for k in kinds.split())]
        count = len(names.TOP) + len(names.EXACT) + len(names.ANY)
        self.add(not missing, "the names it uses of Unreal's Python", ", ".join(missing[:40]) if missing else "all %d" % count)

    def handing(self):
        """Where reviews for others go. Nothing is written there, and source control is only asked whether it is on."""
        at = team.place()
        while not os.path.isdir(at) and os.path.dirname(at) != at:
            at = os.path.dirname(at)
        how = team.provider() or ("a shared folder" if team.settings().get("team") else "the project's files, no source control is on here")
        self.add(os.access(at, os.W_OK), "reviews can be handed over", "with %s" % how)
        there = os.path.exists(studio.path())
        self.add(not studio.wrong() if there else None, "the studio's settings file", "it has a mistake, the window's first page says where" if studio.wrong() else "" if there else "there is none, and none is needed")
        valid = E.quiet(lambda: unreal.get_editor_subsystem(unreal.EditorValidatorSubsystem).is_object_valid(E.load(FILES[0][2]), unreal.DataValidationUsecase.MANUAL))
        self.add(bool(valid) and len(valid) == 3, "Unreal's Data Validation answers", "" if valid else "is the Data Validation plugin on?")

    def asking(self):
        """Whether source control says who submitted a file, which is what proves an approval. It is asked about the project's own file."""
        it, words, known = team.control(), "source control says who submitted a file", []
        if not it:
            return
        project = str(unreal.Paths.convert_relative_path_to_full(unreal.Paths.get_project_file_path()))
        options = E.quiet(it.reach) or []
        threading.Thread(target=lambda: known.append(proof.look([project], os.path.dirname(project), it.name, options)), daemon=True).start()
        yield from self.waits(lambda: known, 30)
        self.add(True if known and known[0] is not None else None, words, "" if known and known[0] is not None else "the %s command isn't on this computer or not signed in. It is only needed to prove an approval" % ("git" if it.name.startswith("Git") else "p4"))

    def effect(self):
        path, own = None, True
        try:
            source, path, _, at, turn, _ = E._selection()
            if source != "effect":
                path = None
        except S.Problem:
            pass
        if not path:
            own = False
            path = next((p for p in STOCK if E.exists(p)), None)
            view = E.quiet(E.viewport_view) or {"at": [0.0, 0.0, 200.0]}
            at, turn = [view["at"][0] + 300.0, view["at"][1], view["at"][2]], [0.0, 0.0, 0.0]
        if not path:
            return self.add(None, "an effect by itself", "select a Niagara system and check again")
        self.of = {"asset": path, "at": at}
        s = S.new_setup("effect", path, "check")
        s.update(at=at, turn=turn, cameras=E.usual_cameras(at, turn, 6.0))
        plugin = E.quiet(toolset.variables, path)
        self.add(None if plugin is None else True, "Niagara Toolsets, to write an effect's own values", "not on, and optional" if plugin is None else "%d values" % len(plugin))
        names = S.names_in_text(E.quiet(E.effect_text, path, self.folder) or "")
        self.add(bool(names) or (None if not own else False), "names of the effect's values", len(names))
        self.stage = Stage(s)
        self.stage.open()
        read = [n for n in names if self.stage.read(n)]
        if names:
            self.add(len(read) > 0, "values read", "%d of %d" % (len(read), len(names)))
        self.add(True, "the effect stands in the level", "yours" if own else "one of Unreal's own")
        yield
        prints, took = [], []
        for frame in (6, 7, 6):  # there, one on, and back: the first and the last must be the same
            self.stage.go(frame, {}, None)
            for _ in range(3):
                yield
            file = os.path.join(self.folder, "frame-%d.png" % len(prints))
            began = time.monotonic()
            self.stage.picture("side", file, SIZE)
            there = yield from self.waits(lambda: self.stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0, 20)
            took.append(time.monotonic() - began)
            if not there:
                self.add(False, "a picture through a camera", "none in 20 seconds")
                break
            with open(file, "rb") as f:
                prints.append(zlib.crc32(f.read()))
        if len(prints) == 3:
            self.add(True, "a picture through a camera", "%.1f seconds each" % (sum(took) / 3))
            counted = self.stage.counts() or {}
            self.add(True if counted else None, "its particles, counted on each frame", "%d at most, in %s" % (max(sum(x.values()) for x in counted.values()), ", ".join(sorted({n for x in counted.values() for n in x}))[:120]) if counted else "none of its frames is remembered")
            self.add(prints[0] != prints[1], "one frame on looks different")
            self.add(True if prints[0] == prints[2] else None, "the same frame looks the same twice", "" if prints[0] == prints[2] else "not to the last pixel, which can be Unreal smoothing over time")
        yield from self.guard(self.colors)
        self.stage.look("side")
        yield
        self.add(bool(E.quiet(E.subsystem("LevelEditorSubsystem").get_pilot_level_actor)), "the viewport looks through a camera")
        self.stage.close()
        self.stage = None
        yield

    def contract(self):
        """All that the review process asks of an engine (docs/ENGINE-CONTRACT.md), of the effect from before."""
        if not self.of:
            return
        bench = conform.Bench()
        bench.folder, bench.samples, bench.writes, bench.plays = os.path.join(self.folder, "contract"), {"effect": self.of}, False, False
        yield from conform.steps(engine.ENGINE.it, bench, lambda ok, what, more="": self.add(ok, "contract, " + what, hidden(more)))

    def shot(self, camera, name):
        """The number of a picture through one of the review's cameras, or None."""
        file = os.path.join(self.folder, name)
        self.stage.picture(camera, file, SIZE)
        there = yield from self.waits(lambda: self.stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0, 20)
        if not there:
            return None
        with open(file, "rb") as f:
            return zlib.crc32(f.read())

    def put_up(self, source, path, view):
        s = S.new_setup(source, path, "check")
        s.update(at=[0.0, 0.0, 0.0], turn=[0.0, view["turn"][1] + 180, 0.0])
        self.stage = Stage(s)
        self.stage.open()
        thing = self.stage.source
        s["at"] = thing.stand_before(view)
        s["frames"], s["fps"] = thing.length()
        s.update(thing.about()[1], cameras=thing.cameras())
        return thing

    def others(self):
        """An animation, a model and a material. What is selected is used where it is one of those, or else Unreal's own."""
        view = E.quiet(E.viewport_view) or {"at": [0.0, 0.0, 200.0], "turn": [0.0, 0.0, 0.0]}
        try:
            picked = E._selection()[:2]
        except S.Problem:
            picked = (None, None)
        exists = E.exists
        for source, words, stock, check in (("animation", "an animation frame by frame", (WALK,), self.animation), ("model", "a model", ("/Engine/BasicShapes/Cube",), self.model),
                                            ("material", "a material", ("/Engine/BasicShapes/BasicShapeMaterial",), self.material)):
            path = picked[1] if picked[0] == source else next((p for p in stock if exists(p)), None)
            if not path:
                self.add(None, words, "select one and check again")
                continue
            try:
                thing = self.put_up(source, path, view)
                yield
                yield from check(thing)
            except Exception as error:
                self.add(False, words, hidden(error))
            if self.stage:
                self.stage.close()
                self.stage = None
            yield

    def files(self):
        """What the page shows by itself: a texture, a sound, and a sound that has to be played to be heard."""
        try:
            picked = E._selection()[:2]
        except S.Problem:
            picked = (None, None)
        for source, words, stock in FILES:
            path, recorder = stock, None
            if picked[0] == source and (source == "picture" or things.KINDS["sound"].needs_playing(picked[1]) == ("played" in words)):
                path = picked[1]
            if not E.exists(path):
                self.add(None, words, "select one and check again")
                continue
            try:
                thing = things.KINDS[source](path, [0, 0, 0], [0, 0, 0], {})
                thing.spawn()
                raw = thing.media(os.path.join(self.folder, "file" + thing.ending))
                if raw is None:
                    recorder = flats.Recorder(thing, {}, {}, self.folder, 6)
                    while not recorder.done:
                        yield
                        recorder.tick()
                    raw = recorder.raw
                self.add(True, words, "%d by %d" % waves.picture_size(raw) if source == "picture" else waves.words_of(raw))
            except Exception as error:
                self.add(False, words, hidden(error).replace(path.rsplit("/", 1)[-1], "it"))
            yield

    def values(self):
        """Gameplay values: of the data that is selected, or of the sky that comes with Unreal, which is a Blueprint with numbers of its own."""
        words = "gameplay values, found and tried without a change in the project"
        path = next(iter(E.quiet(E.data_selected) or []), SKY)
        try:
            found = [v for v in data.Data(path, {}).found(self.folder) if v["kind"] == "float"]
            if not found:
                return self.add(None if path == SKY else False, words, "no number was found" + (". Select a data asset, a data table or a Blueprint and check again" if path == SKY else ""))
            name, was, dirty = found[0]["name"], found[0]["value"], E.unsaved()
            now = lambda: (E.property_value(name) or (0, None))[1]
            old = E.set_quietly(name, was + 1, True)
            tried = now()
            E.set_quietly(name, old, True)
            self.add(tried is not None and abs(tried - was - 1) < 1e-3 and abs(now() - was) < 1e-3, words, "%d numbers" % len(found))
            self.add(E.unsaved() == dirty, "nothing counts as changed after that")
        except Exception as error:
            self.add(False, words, hidden(error).replace(path, "it"))
        words = "a point of a curve moved"
        try:
            curve = unreal.RuntimeFloatCurve()
            curve.import_text("(EditorCurveData=(Keys=((InterpMode=RCIM_Linear,Time=0.000000,Value=1.000000),(InterpMode=RCIM_Linear,Time=10.000000,Value=0.250000))))")
            rk.set_point(curve, 1, 0.5)
            self.add([(p["Time"], p["Value"]) for p in rk.curve_points(curve)[1]] == [(0.0, 1.0), (10.0, 0.5)], words)
        except Exception as error:
            self.add(False, words, hidden(error))
        words = "the components that a Blueprint added"
        try:
            sky = E.load(SKY)
            parts = rk.added_parts(sky) if sky else {}
            self.add(bool(parts) if sky else None, words, "%d found, %d of their values" % (len(parts), sum(len(data.of_part(p, n)) for n, p in parts.items())))
        except Exception as error:
            self.add(False, words, hidden(error))

    def text(self):
        """A text that is read for a review, and written back with an edit in it."""
        words, path = "a text read, and written back letter for letter", os.path.join(self.folder, "text.md")
        try:
            with open(path, "wb") as f:
                f.write("\ufeff# One\r\n\r\nTwo \u00e9\r\n".encode("utf-8"))
            body, ends, marked = pages.text_of(path)
            pages.write_text(path, body.replace("Two", "Three"), ends, marked)
            with open(path, "rb") as f:
                self.add(f.read().decode("utf-8") == "\ufeff# One\r\n\r\nThree \u00e9\r\n", words)
        except Exception as error:
            self.add(False, words, hidden(error))

    def screen(self):
        """An interface screen: the one that is selected, or a small one made in the editor's own scratch folder."""
        words, path, own = "an interface screen drawn", None, False
        try:
            source, path = E._selection()[:2]
            own = source == "screen"
        except S.Problem:
            pass
        try:
            if not own:
                tools, asset = unreal.AssetToolsHelpers.get_asset_tools(), None
                for place in ("/Temp/ReviewKit", "/Game/ReviewKit"):
                    path = place + "/BetterArtifactsScreen"
                    asset = E.quiet(unreal.find_asset, path) or E.quiet(tools.create_asset, "BetterArtifactsScreen", place, unreal.WidgetBlueprint, unreal.WidgetBlueprintFactory())
                    if asset:
                        break
                if not asset:
                    return self.add(None, words, "select a Widget Blueprint and check again")
                if not E.quiet(unreal.EditorUtilityLibrary.find_source_widget_by_name, asset, "Box"):
                    unreal.EditorUtilityLibrary.add_source_widget(asset, unreal.Image, "Box", "None")
                    unreal.BlueprintEditorLibrary.compile_blueprint(asset)
            s = S.new_setup("screen", path, "check")
            s.update(at=[0, 0, 0], turn=[0, 0, 0], cameras=[{"id": "one", "name": "One", "on": True, "screen": [640, 360]}])
            self.stage = Stage(s)
            self.stage.open()
            thing = self.stage.source
            yield
            yield from self.drawn(thing, words, own)
        except Exception as error:
            self.add(False, words, hidden(error))
        if self.stage:
            self.stage.close()
            self.stage = None
        yield

    def drawn(self, thing, words, own):
        lights, prints = [], []
        for behind, color in (("dark", "#808080"), ("light", "#ffffff")):
            self.stage.kinds = {"Screen.Box.Color": "color"}
            self.stage.go(0, {} if own else {"Screen.Box.Color": color}, {"behind": behind})
            prints.append((yield from self.shot("one", "screen-%s.png" % behind)))
            lights.append(E.quiet(brightness, os.path.join(self.folder, "screen-%s.png" % behind)) if prints[-1] else None)
        self.add(None not in prints, words, "%d parts" % len(thing.children()) if None not in prints else "nothing in 20 seconds")
        if None in prints:
            return
        self.add(prints[0] != prints[1], "and a value changes it")
        if not own and None not in lights:
            self.add(abs(lights[0] - 128) < 12, "its colors are true", "a middle gray of 128 came out as %d" % lights[0])
        moves = [(n, a) for n, a in thing.animations().items() if thing.seconds(a) > 0.05]
        if not moves:
            return self.add(None, "a screen's animation steps to a frame", "select a screen that has one and check again")
        prints = []
        for part in (0.0, 0.5, 0.0):
            self.stage.go(int(thing.seconds(moves[0][1]) * 60 * part), {}, {"animation": moves[0][0]})
            prints.append((yield from self.shot("one", "screen-at-%d.png" % len(prints))))
        self.add(prints[0] != prints[1], "a screen's animation steps to a frame", "%d animations" % len(moves))
        self.add(True if prints[0] == prints[2] else None, "and back to the same picture")

    def animation(self, thing):
        body = thing.body
        bones = [E.quiet(body.get_bone_name, i) for i in range(0, min(60, E.quiet(body.get_num_bones) or 0), 3)]

        def pose():
            spots = [E.quiet(body.get_socket_location, b) for b in bones if b]
            return [round(x, 2) for p in spots if p for x in (p.x, p.y, p.z)]
        frames, _ = thing.length()
        seen = []
        for frame in (0, frames // 3, 0):
            self.stage.go(frame, {}, None)
            for _ in range(4):
                yield
            seen.append(pose())
        self.add(True, "an animation stands in the level", "%d frames" % frames)
        if not seen[0]:
            return self.add(None, "an animation steps to a frame", "no bones to look at")
        self.add(seen[0] != seen[1], "an animation steps to a frame")
        self.add(max(abs(a - b) for a, b in zip(seen[0], seen[2])) < 0.05, "and back to the same pose")

    def model(self, thing):
        prints = []
        for frame in (0, 5):
            self.stage.go(frame, {}, None)
            for _ in range(3):
                yield
            prints.append((yield from self.shot("front", "model-%d.png" % frame)))
        thing.show(False)  # how one of several takes the place of another
        for _ in range(3):
            yield
        gone = yield from self.shot("front", "model-gone.png")
        thing.show(True)
        dark = None not in prints + [gone] and prints[0] == prints[1] == gone
        self.add(None if dark else None not in prints and prints[0] != prints[1], "a model turns", "it can't be seen here: open a level with light in it" if dark else thing.about()[0])
        self.add(None if dark else gone is not None and gone != prints[1], "and can be out of sight")

    def material(self, thing):
        names = [n for n in thing.names(self.folder) if thing.read(n)]
        self.add(True if names else None, "a material's values read", len(names))
        colors = [n for n in names if thing.read(n)[0] == "color"]
        if not colors:
            return
        self.stage.kinds = {colors[0]: "color"}
        prints = []
        for color in ("#ff0000", "#0000ff"):
            self.stage.go(0, {colors[0]: color}, None)
            for _ in range(3):
                yield
            prints.append((yield from self.shot("ball", "material-%d.png" % len(prints))))
        self.add(True if None not in prints and prints[0] != prints[1] else None, "a material's value changes the picture", "" if prints[0] != prints[1] else "not this one, which can be how the material is made")

    def together(self):
        """Two ends of a live review, both on this computer: no other one is asked, and none is let in."""
        host = guest = None
        try:
            host = Host("Check", reach="127.0.0.1")
            guest = Guest("Guest", write_code(["127.0.0.1"], host.port, host.key, host.seal))
            came = []
            met = yield from self.waits(lambda: came.extend(host.poll()) or came.extend(guest.poll()) or len(came) >= 2, 5)
            self.add(met, "two editors can connect", "over %s, tried on this computer only" % guest.line.sock.version() if met else guest.why or "no answer in 5 seconds")
        except Exception as error:
            self.add(False, "two editors can connect", hidden(error))
        finally:
            for end in (guest, host):
                if end:
                    E.quiet(end.close)

    def colors(self):
        """The game's pictures are drawn another way than the viewport's. They should be as bright."""
        first, second = os.path.join(self.folder, "frame-0.png"), os.path.join(self.folder, "plain.png")
        self.stage.plain_picture("side", second, SIZE)
        yield
        both = [E.quiet(brightness, p) for p in (first, second)]
        if None in both:
            return self.add(None, "both ways of taking a picture are as bright", "could not be read")
        ratio = (both[1] + 1) / (both[0] + 1)
        self.add(0.75 < ratio < 1.33, "both ways of taking a picture are as bright", "%.2f times" % ratio)

    def game(self):
        if apart():
            self.add(None, "every player's screen", "turn on Run Under One Process in the Play settings, or only one can be caught")
        if not worlds():
            self.say("Starting the game for a moment")
            E.subsystem("LevelEditorSubsystem").editor_request_begin_play()
            self.played = yield from self.waits(worlds, 90)
        running = worlds()
        if not running:
            return self.add(False, "the running game", "it did not start in 90 seconds")
        for _ in range(6):  # until every player is in: one that joins a server gets another world for it
            running = worlds()
            for _ in range(30):
                yield
            if same(running, worlds()) and all(player_view(w["world"]) for w in running if w["screen"]):
                break
        self.add(True, "the running game", "%d with a screen, %s" % (sum(1 for w in running if w["screen"]), "and a server" if any(w["server"] for w in running) else "no server"))
        self.clock = Clock(running, 60)
        self.clock.hold()
        yield
        at = lambda: [seconds(w["world"]) for w in running]
        a = at()
        for _ in range(20):
            yield
        b = at()
        self.add(all(y - x < 0.002 for x, y in zip(a, b)), "every game stands still", "moved %.5f s in 20 turns" % max(y - x for x, y in zip(a, b)))
        self.clock.step()
        yield from self.waits(self.clock.landed, 10)
        for _ in range(10):  # nothing may arrive late from the server and move a client on
            yield
        moved = [y - x for x, y in zip(b, at())]
        self.add(all(abs(m - 1 / 60.0) < 0.001 for m in moved), "every game moves on by one frame", ", ".join("%.4f" % m for m in moved) + " s, wanted 0.0167")
        screen = next(w for w in running if w["screen"])
        lens = Lens(screen["world"], SIZE)
        file = os.path.join(self.folder, "game.jpg")
        view = player_view(screen["world"])
        began = time.monotonic()
        try:
            lens.picture(view or {"at": [0, 0, 200], "turn": [0, 0, 0], "fov": 90}, file, OwnEyes(screen["world"]))
            yield
            began = time.monotonic()
            lens.picture(view or {"at": [0, 0, 200], "turn": [0, 0, 0], "fov": 90}, file, OwnEyes(screen["world"]))
            size = os.path.getsize(file)
            self.add(size > 4000, "a picture from a player's screen", "%.1f seconds, %d KB%s" % (time.monotonic() - began, size // 1024, "" if size > 4000 else ", so probably one flat color"))
            os.makedirs(os.path.dirname(self.out), exist_ok=True)
            keep = os.path.join(os.path.dirname(self.out), "unreal-check.jpg")
            shutil.copyfile(file, keep)
            self.lines.append("        (that picture is beside this file as unreal-check.jpg: does it look like the game? It shows your level, so look before you send it)")
            beside = Beside(screen["world"], view or {"at": [0, 0, 200], "turn": [0, 0, 0], "fov": 90})
            self.add(True if beside.body() != beside.spot else None, "a camera that goes along with the player", "" if beside.body() != beside.spot else "no body to go along with, so it stands still")
        except Exception as error:
            self.add(False, "a picture from a player's screen", hidden(error))
        lens.remove()
        self.clock.release()
        self.clock = None
        yield
