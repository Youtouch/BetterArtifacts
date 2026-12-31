# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Gameplay values that somebody moves while the game runs, with a server and two players: does every one of them have the new value at once,
and the old one again when the review is closed? For what stood in the level from the start, and for what came into the game later."""
import time

import unreal

import bench as B
from review_kit_core import setup as S
from review_window import editor as E, game
from review_window.stage import Stage


def steps(samples, say):
    lib = unreal.BlueprintEditorLibrary
    good = bad = 0

    def told(ok, what, more=""):
        nonlocal good, bad
        good, bad = good + bool(ok), bad + (not ok)
        say("  %s %s%s" % ("ok     " if ok else "NO     ", what, ": %s" % (more,) if more != "" else ""))

    # a turret with a number of its own, one that every player gets from the server, and two of Unreal's own parts
    b = B.new("BP_Turret", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.Actor)
    subs, sub = unreal.get_engine_subsystem(unreal.SubobjectDataSubsystem), unreal.SubobjectDataBlueprintFunctionLibrary
    root = subs.k2_gather_subobject_data_for_blueprint(b)[0]
    for kind in (unreal.PointLightComponent, unreal.RotatingMovementComponent):
        subs.add_new_subobject(unreal.AddNewSubobjectParams(parent_handle=root, new_class=kind, blueprint_context=b))
    B.variable(b, "Damage", 10.0, B.NUMBER)
    unreal.get_default_object(lib.generated_class(b)).set_editor_property("replicates", True)
    lib.compile_blueprint(b)
    turret = B.save(b)
    walker = B.new("BP_Walker", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.Character)
    B.variable(walker, "Health", 100.0, B.NUMBER)
    walker = B.save(walker)
    level = E.subsystem("LevelEditorSubsystem")
    level.load_level(samples["level"]["asset"])
    actors = E.subsystem("EditorActorSubsystem")
    for n, of in enumerate((turret, walker)):
        actors.spawn_actor_from_object(E.load(of), E.vector((300, 300 * n - 150, 120)), E.rotator(0, 0)).set_actor_label("Stands %d" % n)
    level.save_current_level()

    level.editor_request_begin_play()
    began = time.monotonic()
    while time.monotonic() - began < 90 and sum(w["screen"] for w in game.worlds()) < 2:
        yield
    for _ in range(120):
        yield
    say("  the games: %s; the window would say: %s" % ([w["name"] for w in game.worlds()], game.describe(game.worlds())))
    later = {}
    for w in game.worlds():
        if w["server"]:
            made = unreal.GameplayStatics.begin_deferred_actor_spawn_from_class(w["world"], E.load(turret).generated_class(), unreal.Transform(E.vector((300, 500, 120))))
            later = unreal.GameplayStatics.finish_spawning_actor(made, unreal.Transform(E.vector((300, 500, 120))))
    for _ in range(60):
        yield
    say("  one came later: %s" % bool(later))

    def there(of, read):
        out = {}
        for w in game.worlds():
            found = unreal.GameplayStatics.get_all_actors_of_class(w["world"], E.load(of).generated_class())
            out[w["name"]] = [round(float(read(a)), 3) for a in found]
        return out
    light = lambda a: a.get_component_by_class(unreal.PointLightComponent).get_editor_property("intensity")
    walks = lambda a: a.get_component_by_class(unreal.CharacterMovementComponent).get_editor_property("max_walk_speed")
    own = lambda name: lambda a: a.get_editor_property(name)
    for of, tries in ((turret, (("Damage", own("Damage"), 55.0), ("PointLight.Intensity", light, 9000.0))), (walker, (("Health", own("Health"), 40.0), ("CharacterMovement.MaxWalkSpeed", walks, 1200.0)))):
        got = S.new_setup("data", of, of.rsplit("/", 1)[-1])
        got.update(at=[0.0, 0.0, 0.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(got)
        try:
            stage.open()
            got.update(stage.settle(True))
            stage.know(got)
            got["values"] = [S.clean_value(v) for v in stage.values(None, samples["folder"])]
            stage.know(got)
            base = {v["name"]: v["value"] for v in got["values"]}
            kinds = {v["name"]: v["kind"] for v in got["values"]}
            say("  %s has %s" % (got["name"], [n.split("/")[-1] for n in base]))
            for name, read, new in tries:
                whole = next((n for n in base if n.lower() == ("%s.%s" % (of, name)).lower()), None)
                was = there(of, read)
                if not whole:
                    told(False, "%s is found" % name)
                    continue
                stage.go(0, dict(base, **{whole: new}), kinds, None)
                for _ in range(5):
                    yield
                now = there(of, read)
                told(len(now) == 3 and all(v and all(abs(x - new) < 0.01 for x in v) for v in now.values()), "%s is on in every game at once" % name, "%s, then %s" % (was, now))
                stage.go(0, base, kinds, None)
                for _ in range(5):
                    yield
                told(there(of, read) == was, "and back", there(of, read))
            name, read, new = tries[0]
            whole = next(n for n in base if n.lower() == ("%s.%s" % (of, name)).lower())
            stage.go(0, dict(base, **{whole: new}), kinds, None)
            yield
            was = base[whole]
            stage.close()
            for _ in range(5):
                yield
            told(all(all(abs(x - was) < 0.01 for x in v) for v in there(of, read).values()), "%s is what it was after the review is closed" % name, there(of, read))
        except Exception as error:
            told(False, "a review of %s" % got["name"], "%s: %s" % (type(error).__name__, " ".join(str(error).split())[:300]))
            E.quiet(stage.close)
    level.editor_request_end_play()
    for _ in range(60):
        yield
    told(not game.worlds(), "the game ends")
    told(not [p for p in E.unsaved() if "Turret" in p or "Walker" in p], "nothing is left to save", sorted(E.unsaved()))
    say("values in the running game: %d ok, %d wrong" % (good, bad))
