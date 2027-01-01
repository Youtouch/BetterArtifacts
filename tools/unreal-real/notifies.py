"""What a script gets to know about what an animation sets off on its way: effects, sounds, hit windows, footsteps."""
import os
import time

import unreal

from review_window import editor as E
from review_window.stage import Stage
from review_kit_core import setup as S


def notifies(bench, folder, say, small):
    """An animation with a fire on the hand that lasts, a burst where the hand was, a sound and a footstep: made here, and reviewed."""
    from review_window import fired
    lib, effect = unreal.AnimationLibrary, unreal.load_asset(bench.samples["effect"]["asset"])
    asset = unreal.EditorAssetLibrary.duplicate_asset(bench.samples["animation"]["asset"], "/Game/Notifies/A_Walk")
    lib.add_animation_notify_track(asset, "Review", unreal.LinearColor(1, 0, 0, 1))
    burst = lib.add_animation_notify_event(asset, "Review", 0.3, unreal.AnimNotify_PlayNiagaraEffect)
    for k, v in (("template", effect), ("socket_name", "hand_r"), ("attached", False), ("location_offset", unreal.Vector(0, 0, 10))):
        burst.set_editor_property(k, v)
    lasts = lib.add_animation_notify_state_event(asset, "Review", 0.2, 0.4, unreal.AnimNotifyState_TimedNiagaraEffect)
    for k, v in (("template", effect), ("socket_name", "foot_lSocket")):
        lasts.set_editor_property(k, v)
    lib.add_animation_notify_event(asset, "1", 0.5, unreal.AnimNotify_PlaySound).set_editor_property("sound", unreal.load_asset("/Engine/EditorSounds/Notifications/CompileSuccess"))
    unreal.EditorAssetLibrary.save_loaded_asset(asset, False)
    yield

    def seen(what):
        if not E.quiet(unreal.SystemLibrary.is_valid, asset):
            return say("  %s: the animation is gone" % what)
        does = lambda e: e.get_editor_property("notify") or e.get_editor_property("notify_state_class")
        say("  %s: %s" % (what, [(track, str(does(e).get_notify_name()), round(lib.get_anim_notify_event_trigger_time(e), 3), round(lib.get_anim_notify_event_duration(e), 3), does(e).get_name(), str(does(e).get_outer().get_name()), [str(e.get_editor_property(k)) for k in fired.SAME])
                                 for track in map(str, lib.get_animation_notify_track_names(asset)) for e in lib.get_animation_notify_events_for_track(asset, track)]))
    seen("as it was made")

    def stands(stage, f):
        for x in stage.source.effects:
            at = x.actor.get_actor_transform() if x.actor and E.quiet(unreal.SystemLibrary.is_valid, x.actor) else None
            bone = stage.source.body.get_socket_location(x.event.socket).to_tuple()
            say("    frame %d, %s from frame %d: %s, bone %s, seen %s, particles %s, asleep %s" % (f, x.event.name, x.first, [round(n, 1) for n in at.translation.to_tuple()] if at else None, [round(n, 1) for n in bone], x.actor and not x.actor.is_temporarily_hidden_in_editor(), x.counted.get(str(max(0, f - x.first))), bool(x.asleep)))

    for path in ("/Game/Notifies/A_Walk", "/Game/Notifies/AM_Walk"):
        if path.endswith("AM_Walk"):
            factory = unreal.AnimMontageFactory()
            factory.set_editor_property("source_animation", asset)
            montage = unreal.AssetToolsHelpers.get_asset_tools().create_asset("AM_Walk", "/Game/Notifies", unreal.AnimMontage, factory)
            say("  a montage of it: %s, in it %s" % (montage, [(str(x[0].get_name()),) + tuple(round(n, 3) for n in x[1:]) for x in fired.parts_of(montage)]))
        s = S.new_setup("animation", path, "walk")
        s.update(at=[0.0, 0.0, 0.0], turn=[0.0, 30.0, 0.0])
        stage = Stage(s)
        try:
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            say("  %s: %s; %s, %s frames at %s" % (path, s.get("about"), s.get("moments"), s["frames"], s["fps"]))
            stage.know(s)
            s["cameras"] = stage.cameras()
            say("  its values: %s" % stage.values(None, folder))
            stage.know(s)
            cam = [c["id"] for c in s["cameras"] if c["on"]][0]
            stage.look(cam)
            began = time.monotonic()
            for f in (3, 10, 16, 25, 12, 40):
                stage.go(f, {}, None, None)
                while stage.again() and time.monotonic() - began < 60:
                    for _ in range(20):
                        yield
                    stage.go(f, {}, None, None)
                for _ in range(6):
                    yield
                stands(stage, f)
                file = os.path.join(folder, "notifies-%s-%d.png" % (path[-4:], f))
                stage.picture(cam, file, small)
                t = time.monotonic()
                while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - t < 30:
                    yield
            say("  counted: %s" % {k: v for k, v in (stage.counts() or {}).items() if int(k) % 8 == 0})
            name = next((x.name for x in stage.source.events if x.whole and x.effect and not x.long), None)
            if name:
                stage.know(dict(s, values=[{"name": name, "kind": "int", "value": 9}]))
                stage.go(30, {name: 20}, None, None)
                yield
                stands(stage, 30)
                say("  into the project: %s" % stage.write(None, {name: 20}, "Apply review: walk"))
                seen("  later now")
                say("    unsaved: %s" % sorted(E.unsaved()))
                undo = lambda what: unreal.SystemLibrary.execute_console_command(E.subsystem("UnrealEditorSubsystem").get_editor_world(), "TRANSACTION " + what)
                undo("UNDO")
                yield
                seen("  after an undo")
                undo("REDO")
                yield
                seen("  and redone")
                # the same with one that came from the disk, as a studio's own do
                unreal.EditorAssetLibrary.save_loaded_asset(asset, False)
                E.quiet(stage.close)
                for _ in range(5):
                    yield
                say("  from the disk again: %s" % (unreal.EditorLoadingAndSavingUtils.reload_packages([asset.get_outermost()]),))
                asset = unreal.load_asset("/Game/Notifies/A_Walk")
                seen("  as it is there")
                x = next(x for x in fired.events_of(asset) if x.effect and not x.long)
                with E.step("Review: a try"):
                    say("    told that it changes: %s" % asset.modify())
                    say("    left: %s" % fired.move(asset, {x: 1.0}))
                seen("  later")
                undo("UNDO")
                yield
                seen("  after an undo")
                say("    by time it knows: %s" % [(x.label, round(x.at, 3)) for x in fired.events_of(asset)])
                x = next(x for x in fired.events_of(asset) if x.effect and not x.long)
                with E.step("Review: once more"):
                    say("    left: %s" % fired.move(asset, {x: 1.1}))
                seen("  moved after the undo")
                undo("UNDO")
                yield
                with E.step("Review: only told"):
                    asset.modify()
                    lib.add_animation_notify_event(asset, "Review", 1.2, unreal.AnimNotify_PlaySound)
                seen("  one more")
                undo("UNDO")
                yield
                seen("  after an undo")
        finally:
            E.quiet(stage.close)
        for _ in range(5):
            yield
    left = [a.get_actor_label() for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if "Review" in a.get_actor_label()]
    say("  left in the level: %s" % left)


def collections(bench, folder, say, small):
    """Unreal's own collections, which the Content Browser shows and filters by: whether a script can keep one, and what it changes on disk."""
    for name in [n for n in dir(unreal) if "Collection" in n and ("Script" in n or "Share" in n or "Container" in n)]:
        it = getattr(unreal, name)
        say("  %s: %s" % (name, " ".join(n for n in dir(it) if not n.startswith("_") and n not in dir(unreal.Object))[:900]))
    cls = getattr(unreal, "CollectionManagerScriptingSubsystem", None)
    lib = E.quiet(unreal.get_editor_subsystem, cls) or E.quiet(unreal.get_engine_subsystem, cls) if cls else None
    say("  it: %s" % lib)
    for f in [n for n in dir(lib) if "collection" in n.lower() and not n.startswith("_")][:40] if lib else []:
        say("    %s" % " ".join((getattr(lib, f).__doc__ or "").split())[:330])
    yield
