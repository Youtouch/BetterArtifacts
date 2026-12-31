# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""For whoever changes how pictures are taken: how far apart pictures of one moment and of others are in a real Unreal, how long they
take, and small ones of our own test scene as text (lines that start with PIC), since nothing else leaves the machine."""
import base64
import os
import time
import zlib

import unreal

from review_kit_core import pictures, setup as S
from review_window import editor as E
from review_window.stage import Stage

SMALL = (640, 360)  # as the contract asks for them


def look(bench, folder, say, only):
    lib = unreal.SystemLibrary
    world = E.any_world()
    t = lambda: lib.get_game_time_in_seconds(world)
    level = E.subsystem("LevelEditorSubsystem")
    say("viewports: %s, active %s, time %.3f" % (E.quiet(level.get_viewport_config_keys), E.quiet(level.get_active_viewport_config_key), t()))
    for _ in range(20):
        yield
    say("20 turns later, time %.3f" % t())
    count = [0]

    def shot(stage, camera, frame, values, note, wait=3, show=False):
        stage.go(frame, values, None if stage.setup["source"] != "screen" else {"animation": "", "behind": "dark"}, None)
        for _ in range(wait):
            yield
        count[0] += 1
        file = os.path.join(folder, "look-%d.png" % count[0])
        began = time.monotonic()
        stage.picture(camera, file, SMALL)
        while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0) and time.monotonic() - began < 90:
            yield
        if not os.path.exists(file):
            say("  %s: no picture" % note)
            return None
        with open(file, "rb") as f:
            raw = f.read()
        say("  %s: %.1f s, %08x, brightness %.2f, %d bytes, time %.3f" % (note, time.monotonic() - began, zlib.crc32(raw), pictures.brightness(raw) or -1, len(raw), t()))
        if show and stage.setup["source"] != "animation":  # that one shows a character of Epic's
            say("PIC %s %s" % (note.replace(" ", "-"), base64.b64encode(raw).decode()))
        return raw

    if "contract" in only:
        return (yield from some(bench, folder, say, only))
    if "dice" in only:
        return (yield from dice(bench, folder, say, shot))
    if "earlier" in only:
        return (yield from earlier(bench, folder, say))
    if "game" in only:
        yield from fired(bench, say)
    for source in only:
        if source == "game":
            continue
        x = bench.samples.get(source)
        if not x:
            say("%s: no sample" % source)
            continue
        s = S.new_setup(source, x["asset"], "look")
        s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        try:
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            found = [S.clean_value(v) for v in stage.values(None, folder)]
            s["values"] = found
            cams = stage.cameras() or [{"id": "view", "name": "View", "from": "the person", "on": True, "view": E.viewport_view()}]
            s["cameras"] = cams
            stage.know(s)
            today, cam = {v["name"]: v["value"] for v in found}, [c["id"] for c in cams if c["on"]][0]
            stage.look(cam)  # as somebody who looks through a camera, and lets it go again
            stage.look(None)
            say("%s: %d frames, at %s, cameras %s" % (source, s["frames"], s["at"], [(c["id"], c.get("view")) for c in cams[:2]]))
            if source == "screen":
                p = stage.source.panel
                for k in ("tick_when_offscreen", "manually_redraw", "draw_size", "space", "visible", "redraw_time"):
                    say("  %s %s" % (k, E.quiet(p.get_editor_property, k)))
                say("  target %s, widget %s, enabled %s, visible %s" % (E.quiet(p.get_render_target), E.quiet(p.get_user_widget_object), E.quiet(p.is_component_tick_enabled), E.quiet(p.is_visible)))
            a = yield from shot(stage, cam, 6, today, source + " first", show=True)
            if source == "screen":
                p = stage.source.panel
                t_ = E.quiet(p.get_render_target)
                say("  target after %s" % t_)
                for how in (lambda: unreal.ImageWriteBlueprintLibrary.export_to_disk(t_, os.path.join(folder, "a.png"), unreal.ImageWriteOptions(format=unreal.DesiredImageFormat.PNG, overwrite_file=True, async_=False)),
                            lambda: unreal.RenderingLibrary.export_render_target(world, t_, folder, "b.png"),
                            lambda: [t_.get_editor_property(x) for x in ("size_x", "size_y", "render_target_format")]):
                    try:
                        say("  export: %s; %s" % (how(), {x: os.path.getsize(os.path.join(folder, x)) for x in ("a.png", "b.png") if os.path.exists(os.path.join(folder, x))}))
                    except Exception as error:
                        say("  export: %s" % str(error)[:200])
                p.set_editor_property("manually_redraw", False)
                for _ in range(30):
                    yield
                say("  target when it draws by itself %s" % E.quiet(p.get_render_target))
                c = yield from shot(stage, cam, 6, today, source + " by itself", show=True)
                continue
            b = yield from shot(stage, cam, 6, today, source + " again")
            E.quiet(unreal.AutomationLibrary.finish_loading_before_screenshot)
            c = yield from shot(stage, cam, 6, today, source + " after loading", show=True)
            d = yield from shot(stage, cam, 6, today, source + " after loading again")
            e = yield from shot(stage, cam, 6, today, source + " after 20 turns", 20)
            f = yield from shot(stage, cam, 0, today, source + " frame 0", show=True)
            g = yield from shot(stage, cam, 6, today, source + " back at 6")
            h = yield from shot(stage, cam, min(30, s["frames"] - 1), today, source + " frame 30", show=True)
            apart = lambda x, y: "%.3f/%.3f" % pictures.apart(x, y) if x and y else "-"
            say("%s: first-again %s, again-loaded %s, loaded twice %s, 20 turns %s, 6-0 %s, back %s, 6-30 %s" % (source, apart(a, b), apart(b, c), apart(c, d), apart(d, e), apart(e, f), apart(e, g), apart(g, h)))
            if source == "animation":
                part = stage.source.actors[0].skeletal_mesh_component
                for n in (0, 6, 30):
                    stage.go(n, today, None, None)
                    for _ in range(3):
                        yield
                    say("  frame %d: position %s, hand %s" % (n, E.quiet(part.get_position), E.quiet(part.get_socket_location, "hand_r")))
        except Exception as error:
            say("%s: %s: %s" % (source, type(error).__name__, str(error)[:300]))
        finally:
            E.quiet(stage.close)


def some(bench, folder, say, only):
    """The test of the contract with these kinds of review alone, and what its pictures show."""
    from review_kit_core import conform
    from review_kit_core.engine import ENGINE
    conform.PATIENCE = 120
    bench.samples = {k: v for k, v in bench.samples.items() if k in only}
    bench.plays = "game" in only
    yield from conform.steps(ENGINE.it, bench, lambda ok, what, more="": say("  " + conform.line(ok, what, str(more).replace("\n", " ")[:300])))
    for source in only:
        n, seen = 1, set()
        while source != "animation" and os.path.exists(os.path.join(folder, "%s-%d.png" % (source, n))):
            with open(os.path.join(folder, "%s-%d.png" % (source, n)), "rb") as f:
                raw = f.read()
            wide, high, *colors = pictures.pixels(raw)
            say("  %s-%d: %08x, %s" % (source, n, zlib.crc32(raw), ["%.1f" % (sum(c) / float(len(c))) for c in colors]))
            if raw not in seen and len(seen) < 4:
                seen.add(raw)
                say("PIC %s-%d %s" % (source, n, base64.b64encode(raw).decode()))
            n += 1


def dice(bench, folder, say, shot):
    """Whether an effect with chance in it is the same again when somebody goes back to a frame."""
    path = bench.samples["effect"]["asset"]
    lib = getattr(unreal, "NiagaraSimCacheFunctionLibrary", None)
    say("its cache: %s, %s" % (lib and [x for x in dir(lib) if "cache" in x], [x for x in dir(unreal.NiagaraComponent) if "cache" in x or "seed" in x]))
    say("how to fill it: %s" % str(getattr(lib, "capture_niagara_sim_cache_immediate", None).__doc__)[:900] if lib else "")
    p = E.quiet(unreal.NiagaraSimCacheCreateParameters)
    say("what goes in: %s" % str(p)[:900])
    say("modes: %s" % [x for x in dir(getattr(unreal, "NiagaraSimCacheAttributeCaptureMode", object)) if x.isupper()])
    from review_window.editor import Effect
    today, ages = Effect.recall, unreal.NiagaraAgeUpdateMode
    say("ages: %s; of a component: %s; of a cache: %s" % ([x for x in dir(ages) if x.isupper()], [x for x in dir(unreal.NiagaraComponent) if "age" in x and "mage" not in x], [x for x in dir(unreal.NiagaraSimCache) if x.startswith(("get", "is", "read"))]))

    def by_age(reset):
        def recall(self, frame, fps):
            self.place(frame, fps)
            for c, cache in zip(self.parts, self.past[frame]):
                c.set_visibility(bool(cache))
                if cache:
                    c.set_age_update_mode(ages.DESIRED_AGE)
                    c.set_desired_age(max(0.0, (frame - 0.25) / fps))
                    c.set_sim_cache(cache, reset)
                    c.set_paused(False)
            self.frame, self.recalled = frame, True
        return recall

    def anew(self, frame, fps):
        self.place(frame, fps)
        for c, cache in zip(self.parts, self.past[frame]):
            c.set_visibility(bool(cache))
            if cache:
                c.set_paused(False)
                c.set_sim_cache(cache, True)
                c.advance_simulation(1, 0.00001)
                c.set_paused(True)
        self.frame, self.recalled = frame, True

    on = Effect.go_on

    def go_on(self, fps):
        on(self, fps)
        for c in self.parts:
            c.set_age_update_mode(ages.TICK_DELTA_TIME)
            c.set_paused(True)
    for how, recall in (("by its age", by_age(False)), ("by its age, started anew", by_age(True)), ("started anew", anew)):
        Effect.recall, Effect.go_on = recall, go_on if recall is not anew else on
        s = S.new_setup("effect", path, "dice")
        s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        stage.open()
        s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
        s["cameras"] = stage.cameras()
        stage.know(s)
        got = {}
        for n, frame in enumerate((20, 30, 20, 40, 5, 20, 40, 41)):
            raw = yield from shot(stage, "side", frame, {}, "%s %d, %d" % (how, n, frame), show=n in (0, 2, 1, 3, 6, 7))
            c = stage.source.parts[0]
            say("  %s, frame %d: active %s, by cache %s, %s" % (how, frame, E.quiet(c.is_active), bool(E.quiet(c.get_sim_cache)), "first" if frame not in got else "%.2f/%.2f from the first" % pictures.apart(got[frame], raw)))
            got.setdefault(frame, raw)
        stage.close()
    Effect.recall, Effect.go_on = today, on


def earlier(bench, folder, say):
    """Whether a file of an asset as it was before opens beside the asset of today, from the project's Saved folder."""
    import shutil
    full = unreal.Paths.convert_relative_path_to_full
    saved, content = str(full(unreal.Paths.project_saved_dir())), str(full(unreal.Paths.project_content_dir()))
    for source, x in bench.samples.items():
        path = x["asset"]
        if source == "level" or not path.startswith("/Game/"):
            continue
        name = path.rsplit("/", 1)[-1]
        os.makedirs(os.path.join(saved, "ReviewKit/earlier/r1"), exist_ok=True)
        shutil.copy(os.path.join(content, path[len("/Game/"):] + ".uasset"), os.path.join(saved, "ReviewKit/earlier/r1", name + ".uasset"))
        there = "/Temp/ReviewKit/earlier/r1/" + name
        ways = {"load_asset": lambda: unreal.load_asset(there), "with its name": lambda: unreal.load_asset(there + "." + name), "load_object": lambda: unreal.load_object(None, there + "." + name),
                "load_package": lambda: unreal.load_package(there), "ours": lambda: E.load(there)}
        got = {}
        for k, f in ways.items():
            try:
                got[k] = f()
            except Exception as error:
                got[k] = "%s: %s" % (type(error).__name__, str(error)[:90])
        say("%s: %s" % (source, {k: v if isinstance(v, str) else v and "%s %s" % (type(v).__name__, v.get_path_name()) for k, v in got.items()}))
        now = E.load(path)
        say("  another one than today's: %s; exists: %s; not saved: %s" % (E.load(there) != now, E.quiet(E.exists, there), E.quiet(E.uses, there)))
        try:
            s = S.new_setup(source, there, "earlier")
            s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
            stage = Stage(s)
            stage.open()
            for _ in range(3):
                yield
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            say("  its values: %s" % [(v["name"], v["value"]) for v in stage.values(None, folder)][:4])
            stage.close()
        except Exception as error:
            say("  a review of it: %s: %s" % (type(error).__name__, str(error)[:300]))
        yield


def fired(bench, say):
    """What becomes of an effect that is fired in the running game, for each game with a screen, from its first second on."""
    from review_window import game
    level, asset = E.subsystem("LevelEditorSubsystem"), E.load(bench.samples["effect"]["asset"])
    level.editor_request_begin_play()
    began, seen, shots = time.monotonic(), {}, []
    while time.monotonic() - began < 100:
        yield
        for w in game.worlds():
            key, at = w["world"].get_path_name(), game.seconds(w["world"])
            if key not in seen:
                seen[key] = 0
                say("%s is there after %.1f s: screen %s, %.2f s into it" % (w["name"], time.monotonic() - began, w["screen"], at))
            if not w["screen"] or at < [0.0, 1.0, 5.0, 10.0, 1e9][seen[key]]:
                continue
            seen[key] += 1
            spawn = unreal.NiagaraFunctionLibrary.spawn_system_at_location
            for how, one in (("as games do", E.quiet(spawn, w["world"], asset, unreal.Vector(0, 0, 120))), ("not destroyed by itself", E.quiet(spawn, w["world"], asset, unreal.Vector(0, 0, 120), unreal.Rotator(), unreal.Vector(1, 1, 1), False))):
                state = lambda c=one: "none" if not c else "on %s, asset %s, valid %s" % (E.quiet(c.is_active), bool(E.quiet(c.get_asset)), E.quiet(unreal.SystemLibrary.is_valid, c))
                say("  %s, %.2f s in, %s: %s" % (w["name"], at, how, state()))
                if one and how != "as games do":
                    E.quiet(one.activate, True)
                    say("    after activate(): %s" % state())
                shots.append([time.monotonic(), "%s, %.2f s in, %s" % (w["name"], at, how), state, 0])
        for x in shots:
            if x[3] < 2 and time.monotonic() - x[0] > (0.3, 3.0)[x[3]]:
                x[3] += 1
                say("    %s, %.1f s later: %s" % (x[1], time.monotonic() - x[0], x[2]()))
    level.editor_request_end_play()
    for _ in range(30):
        yield
