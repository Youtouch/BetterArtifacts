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

    for source in only:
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
