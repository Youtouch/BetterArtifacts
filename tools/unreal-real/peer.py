# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What peers do in the window besides handing over, pressed in the real page: catch a shot from the running game, pass it on as one file, keep
a look and compare it with what was changed since, note from where you stand, and run the checks."""
import os
import time

import unreal

from person import Person


def steps(bench, say, engine):
    from review_kit_core.files import results_folder
    from review_window import editor as E, game
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    asset = bench.samples["effect"]["asset"]
    bar = "rkt.t('.ue-status')"
    has = lambda *w: lambda got: isinstance(got, str) and any(x in got for x in w)
    ok = lambda got: got == "ok"
    pages = lambda: {f for f in (os.listdir(results_folder()) if os.path.isdir(results_folder()) else ()) if f.endswith(".html")}
    versions = "(window.ReviewKit&&ReviewKit.versions?ReviewKit.versions().map(v=>v.label||v.name||v.id):[])"
    told = lambda: "document.body.textContent.replace(/\\s+/g,' ').slice(0,400)"

    # a shot from the game
    p.review.open_window()
    yield from p.until("the first page", "!!rkt.q('#catch')", lambda x: x is True, 90)
    yield from p.ask("rkt.press('#catch')")
    yield from p.wait("it starts the game: a server and two players", lambda: sum(w["screen"] for w in game.worlds()) == 2 and len(game.worlds()) == 3, 120)
    end, fired, next_ = time.monotonic() + 240, 0, 0.0
    while time.monotonic() < end:
        catcher = getattr(p.window.session, "catcher", None)
        if catcher and getattr(catcher, "state", "") == "waiting" and time.monotonic() > next_:
            bench.fire(asset)
            fired, next_ = fired + 1, time.monotonic() + 4
        got = yield from p.ask(bar, 5)
        if "Shots from the game" in str(got):
            break
    p.told("Shots from the game" in str(got), "the shot is a review", "fired %d times; %s" % (fired, str(got)[:200]))
    say("    its cameras: %s" % (yield from p.ask("[...document.querySelectorAll('[data-screenpick]')].map(b=>b.dataset.screenpick)")))
    before = pages()
    yield from p.ask("rkt.press('[data-ue=\"share\"]')")
    yield from p.wait("one file with all of it, to pass on", lambda: sorted(pages() - before) and "%s, %d KB" % (sorted(pages() - before), os.path.getsize(os.path.join(results_folder(), sorted(pages() - before)[0])) // 1024), 240)
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)
    E.subsystem("LevelEditorSubsystem").editor_request_end_play()
    yield from p.wait("the game ends", lambda: not game.worlds(), 60)
    for _ in range(60):
        yield

    # a look that is kept, and what it became
    paint = bench.samples["material"]["asset"]
    unreal.EditorAssetLibrary.sync_browser_to_objects([paint])
    yield from p.until("the material is selected", "rkt.t('#sel-name')", has(paint.rsplit("/", 1)[-1]), 30)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("it is live", bar, has("Live in the viewport"), 120)
    s = p.window.session
    s.on_setup({"frames": 2, "fps": 60, "path": None, "cameras": [dict(c, on=i < 1) for i, c in enumerate(s.setup["cameras"])], "values": s.setup["values"]})
    yield from p.until("with one camera and two frames", bar, has("Live in the viewport"), 60)
    yield from p.ask("rkt.press('[data-ue=\"menu\"]')")
    yield from p.until("Keep this look", "rkt.press('[data-ue=\"look\"]')", ok)
    yield from p.until("there are two to compare", versions, lambda v: isinstance(v, list) and len(v) == 2, 240)
    kept = [(f, os.path.getsize(os.path.join(d, f)) // 1024) for d, _, files in os.walk(s.dir) for f in files if "kept-" in d and f.endswith((".png", ".jpg"))]
    p.told(kept and all(f.endswith(".jpg") for f, _ in kept), "its pictures are small", "%d of them, KB each: %s" % (len(kept), kept[:3]))
    glow = unreal.MaterialEditingLibrary.get_material_instance_scalar_parameter_value(E.load(paint), "Glow")
    unreal.MaterialEditingLibrary.set_material_instance_scalar_parameter_value(E.load(paint), "Glow", glow + 0.5)
    unreal.EditorAssetLibrary.save_asset(paint, False)
    yield from p.until("the page sees what was changed outside", "JSON.stringify(ReviewKit.versions().map(v=>v.tokens))", lambda t: isinstance(t, str) and t.count("%g" % round(glow + 0.5, 3)) >= 1, 90)
    say("    the two: %s" % (yield from p.ask("JSON.stringify(ReviewKit.versions().map(v=>[v.label,v.tokens]))")))

    # the level, and a note from where the person stands
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)
    E.quiet(unreal.EditorUtilityLibrary.sync_browser_to_folders, ["/Game/Check"])
    yield from p.until("with no asset selected it offers the level", "rkt.t('#sel-name')", lambda x: isinstance(x, str) and x and paint.rsplit("/", 1)[-1] not in x, 30)
    say("    the first page offers: %s" % (yield from p.ask("[...document.querySelectorAll('button')].filter(b=>b.offsetParent).map(b=>(b.id||'')+': '+b.textContent.trim().slice(0,40))")))
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("the level is a review", bar, has("viewport"), 90)
    stood = engine.view()  # the review's first camera is where the person stood then, so they walk on a little
    there = [stood["at"][0] - 150, stood["at"][1] + 90, stood["at"][2] + 40]
    eye = p.window.session.stage.eye.actor if p.window.session.stage.looking else None
    if eye:  # the viewport looks through a camera of the review's own, and who flies takes that along
        eye.set_actor_location(unreal.Vector(*there), False, True)
    else:
        engine.go_to(None, dict(stood, at=there))
    where = lambda a: [round(getattr(a.get_actor_location(), k)) for k in "xyz"] if a else None
    stage = p.window.session.stage
    for n in range(10):
        if n in (0, 1, 2, 9):
            say("    %d: looks through %r, its camera is at %s, the viewport at %s, held: %s" % (n, stage.looking, where(stage.eye.actor), engine.view()["at"], where(E.quiet(E.subsystem("LevelEditorSubsystem").get_pilot_level_actor))))
        yield
    if engine.view()["at"] == stood["at"]:  # as with the mouse: the viewport itself, and then what it holds
        E.subsystem("UnrealEditorSubsystem").set_level_viewport_camera_info(unreal.Vector(*there), unreal.Rotator(0, -10, 30))
        for n in range(4):
            say("    moved itself, %d: its camera is at %s, the viewport at %s" % (n, where(stage.eye.actor), engine.view()["at"]))
            yield
    say("    from %s to %s" % (stood["at"], engine.view()["at"]))
    yield from p.ask("rkt.press('[data-ue=\"menu\"]')")
    yield from p.until("Note from here", "rkt.press('[data-ue=\"spot\"]')", ok)
    yield from p.until("a picture of where the person stands", "[...document.querySelectorAll('[data-screenpick]')].map(b=>b.dataset.screenpick+' '+b.textContent.trim()).join()", lambda x: str(x).count(",") >= 1, 60)
    say("    the page: %s" % (yield from p.ask(told())))
    p.review.close_review()
    yield
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    left = [str(a.get_actor_label()) for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if str(a.get_actor_label()).startswith("Review")]
    p.told(not left, "nothing of ours is left in the level", str(left) if left else "")
    say("what peers do: %d ok, %d wrong" % (p.good, p.bad))
