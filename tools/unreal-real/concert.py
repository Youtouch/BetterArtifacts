# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Two real editors in one level, by Unreal's own Multi-User Editing. Ada reviews an effect and a material there; Kim has no review open.
What may reach Kim: what Ada applies. What may not: the review's own actors and cameras, and values that are only tried."""
import sys
import time

import unreal

from pair import got, put
from person import Person


def library():
    for name in ("MultiUserClientStatics", "MultiUserClientLibrary", "MultiUserClientSyncDatabaseStatics"):
        it = getattr(unreal, name, None)
        if it and hasattr(it, "get_multi_user_connection_status"):
            return it
    return next((getattr(unreal, n) for n in dir(unreal) if hasattr(getattr(unreal, n), "get_multi_user_connection_status")), None)


def actors():
    return {str(a.get_actor_label()): a for a in unreal.get_editor_subsystem(unreal.EditorActorSubsystem).get_all_level_actors()}


def joined(say, p):
    lib = library()
    if not lib:
        return p.told(False, "Multi-User Editing is on")
    there = lambda: bool(lib.get_multi_user_connection_status())
    yield from p.wait("in the session", there, 180)
    say("    with %s" % [str(c.get_editor_property("display_name")) for c in lib.get_remote_multi_user_client_infos()])
    return there()


def ada(bench, say, engine):
    from review_window import editor as E
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    if not (yield from joined(say, p)):
        put("ready", "")
        return
    effect, paint = bench.samples["effect"]["asset"], bench.samples["material"]["asset"]
    level = bench.samples["level"]["asset"]
    unreal.EditorAssetLibrary.save_directory("/Game/Check", False, True)
    for _ in range(60):
        yield
    put("ready", {"level": level, "paint": paint, "rifle": bench.samples["data"]["asset"]})
    if not (yield from p.wait("Kim is in the same level", lambda: got("there"), 240)):
        return
    cube = bench.mover()
    with unreal.ScopedEditorTransaction("Mine"):
        cube.modify()
        cube.set_actor_location(unreal.Vector(200, 300, 50), False, True)
    yield from p.wait("Kim sees what Ada moves", lambda: got("moved"), 60)
    before = sorted(actors())
    put("before")
    yield from p.wait("Kim counted", lambda: got("counted"), 60)

    unreal.EditorAssetLibrary.sync_browser_to_objects([effect])
    p.review.open_window()
    yield from p.until("the effect is on the first page", "rkt.t('#sel-name')", lambda x: effect.rsplit("/", 1)[-1] in str(x), 90)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("its review is open", "rkt.t('.ue-status')", lambda x: "Live in the viewport" in str(x), 180)
    yield from p.ask("ReviewKit.playing()&&rkt.press('[data-act=\"play\"]')")
    for _ in range(6):
        yield from p.ask("rkt.press('[data-act=\"step+\"]')")
        for _ in range(5):
            yield
    say("    in Ada's level: %s more" % [n for n in sorted(actors()) if n not in before])
    put("effect")
    yield from p.wait("Kim looked", lambda: got("saw-effect"), 60)
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)
    unreal.EditorAssetLibrary.sync_browser_to_objects([paint])
    yield from p.until("the material is selected", "rkt.t('#sel-name')", lambda x: paint.rsplit("/", 1)[-1] in str(x), 30)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("its review is open", "rkt.t('.ue-status')", lambda x: "Live in the viewport" in str(x), 120)
    yield from p.ask("rkt.press('[data-panel=\"tweak\"]')")
    yield from p.ask("rkt.type(rkt.q('.rk-range[data-k=\"glow\"]'),0.9)")
    s = p.window.session
    yield from p.wait("the material in Ada's viewport has the new value", lambda: any(abs(c.get_scalar_parameter_value("Glow") - 0.9) < 0.01 for c in s.stage.source.copies))
    for _ in range(40):
        yield
    put("tried")
    yield from p.wait("Kim looked", lambda: got("saw-tried"), 60)
    yield from p.ask("rkt.press('[data-ue=\"apply\"]')")
    yield from p.wait("Apply puts it into the project", lambda: paint in E.unsaved() or None)
    put("applied")
    yield from p.wait("Kim looked", lambda: got("saw-applied"), 90)
    # the same change without us, as somebody makes it in Unreal's own editor of the material
    it = unreal.EditorAssetLibrary.load_asset(paint)
    with unreal.ScopedEditorTransaction("Mine"):
        it.modify()
        unreal.MaterialEditingLibrary.set_material_instance_scalar_parameter_value(it, "Glow", 0.5)
        unreal.MaterialEditingLibrary.update_material_instance(it)
    put("by-hand")
    yield from p.wait("Kim looked", lambda: got("saw-by-hand"), 90)
    unreal.EditorAssetLibrary.save_asset(paint, False)
    put("saved")
    yield from p.wait("Kim looked", lambda: got("saw-saved"), 90)
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)
    rifle = bench.samples["data"]["asset"]
    unreal.EditorAssetLibrary.sync_browser_to_objects([rifle])
    yield from p.until("the rifle is selected", "rkt.t('#sel-name')", lambda x: rifle.rsplit("/", 1)[-1] in str(x), 30)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("its review is open", "rkt.t('.ue-status')", lambda x: "project has changed" in str(x), 120)
    yield from p.ask("rkt.press('[data-panel=\"tweak\"]')")
    say("    its values: %s" % (yield from p.ask("[...document.querySelectorAll('.rk-range[data-k]')].map(r=>[r.dataset.k,r.min,r.max,r.value])")))
    yield from p.ask("(()=>{const r=rkt.q('.rk-range[data-k]');rkt.type(r,+r.max)})()")
    damage = lambda: unreal.get_default_object(unreal.EditorAssetLibrary.load_blueprint_class(rifle)).get_editor_property("Damage")
    yield from p.wait("the rifle in Ada's editor has the new value", lambda: abs(damage() - 24.0) > 0.01 and damage(), 30)
    for _ in range(40):
        yield
    put("data")
    yield from p.wait("Kim looked", lambda: got("saw-data"), 90)
    p.review.close_review()
    for _ in range(20):
        yield
    p.told(sorted(actors()) == before, "the level is as before", str([n for n in sorted(actors()) if n not in before]))
    put("closed")
    yield from p.wait("Kim looked at the end", lambda: got("saw-closed"), 60)
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("in one level, Ada's side: %d ok, %d wrong" % (p.good, p.bad))


def kim(say):
    p = Person(say)
    if not (yield from joined(say, p)):
        return
    yield from p.wait("Ada's project is ready", lambda: got("ready"), 300)
    about = got("ready")
    if not about:
        return
    yield from p.wait("her assets are here", lambda: unreal.EditorAssetLibrary.does_asset_exist(about["paint"]) or None, 60)
    unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).load_level(about["level"].split(".")[0])
    for _ in range(60):
        yield
    say("    in Kim's level: %s" % sorted(actors()))
    put("there")
    at = lambda: [round(getattr(actors()["Mover"].get_actor_location(), k)) for k in "xyz"] if "Mover" in actors() else None
    yield from p.wait("the cube that Ada moved", lambda: at() == [200, 300, 50] and at(), 60)
    put("moved")
    glow = lambda: round(unreal.MaterialEditingLibrary.get_material_instance_scalar_parameter_value(unreal.EditorAssetLibrary.load_asset(about["paint"]), "Glow"), 3)
    yield from p.wait("Ada starts", lambda: got("before"), 60)
    before, was = sorted(actors()), glow()
    put("counted")
    for step, words in (("effect", "a review of an effect puts nothing into Kim's level"), ("tried", "a value that Ada tries stays hers")):
        yield from p.wait("Ada: %s" % step, lambda: got(step), 300)
        for _ in range(100):
            yield
        p.told(sorted(actors()) == before and glow() == was, words, "more: %s; less: %s; the value %s, was %s" % ([n for n in sorted(actors()) if n not in before], [n for n in before if n not in actors()], glow(), was))
        put("saw-" + step)
    yield from p.wait("Ada applies", lambda: got("applied"), 120)
    for step, value, seconds in (("applied", 0.9, 15), ("by-hand", 0.5, 15), ("saved", 0.5, 30)):
        yield from p.wait("Ada: %s" % step, lambda: got(step), 120)
        end = time.monotonic() + seconds
        while abs(glow() - value) > 0.01 and time.monotonic() < end:
            yield
        say("    after '%s' Kim has %s, Ada %s" % (step, glow(), value))
        put("saw-" + step)
    p.told(abs(glow() - 0.5) < 0.01, "what Ada saved is Kim's too", str(glow()))
    yield from p.wait("Ada tries the rifle's damage", lambda: got("data"), 120)
    for _ in range(60):
        yield
    damage = lambda: unreal.get_default_object(unreal.EditorAssetLibrary.load_blueprint_class(about["rifle"])).get_editor_property("Damage")
    p.told(abs(damage() - 24.0) < 0.01, "a gameplay value that Ada tries stays hers", str(damage()))
    say("    Kim can still change it: %s" % unreal.EditorAssetLibrary.checkout_asset(about["rifle"]))
    put("saw-data")
    yield from p.wait("Ada closes", lambda: got("closed"), 120)
    for _ in range(60):
        yield
    p.told(sorted(actors()) == before, "Kim's level is as before", str([n for n in sorted(actors()) if n not in before]))
    put("saw-closed")
    say("in one level, Kim's side: %d ok, %d wrong" % (p.good, p.bad))
    for _ in range(300):
        yield
