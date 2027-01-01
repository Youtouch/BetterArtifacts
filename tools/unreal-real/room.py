# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The review's room with even light: how bright a gray ball is in there on both sides, for the numbers in review_window/room.py, and a model in each sky."""
import base64
import os
import time

import unreal

from review_kit_core import pictures, setup as S
from review_window import editor as E, room as R
from review_window.stage import Stage

def first(bench, folder, say):
    """Why the contract has a black picture under the overcast sky: what it does before, one thing after the other."""
    n = [0]
    for how in ("plain", "large", "late", "own", "look", "between", "all", "turned", "view"):
        s = S.new_setup("model", bench.samples["model"]["asset"], "first")
        s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
        if how == "turned":
            s.update(at=[300.0, 0.0, 100.0], turn=[0.0, 30.0, 0.0])
        if how == "view":  # the contract puts it where the person stands
            s.update(at=list(E.viewport_view()["at"]))
        stage = Stage(s)

        def shot(c, frame, size):
            stage.go(frame, {}, None, None)
            for _ in range(3):
                yield
            n[0] += 1
            file, began = os.path.join(folder, "first-%d.png" % n[0]), time.monotonic()
            stage.picture(c["id"], file, size)
            while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
                yield
            with open(file, "rb") as f:
                rgb = pictures.pixels(f.read())[2:]
            return [round(sum(x) / float(len(x)), 1) for x in rgb]
        try:
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            s["cameras"] = stage.cameras()
            stage.know(s)
            eye, every = s["cameras"][0], how in ("all", "turned", "view")
            if how == "look" or every:
                stage.look(eye["id"])
                stage.look(None)
            size, frame = (640, 360) if how == "large" or every else (320, 180), 30 if how == "late" or every else 0
            if how == "own" or every:
                for f in (frame, frame, 0, frame + 3, frame):
                    yield from shot(eye, f, size)
            lit = [dict(c, on=True, **{"from": "even light"}) for c in stage.even(stage.view_of(eye["id"]), {"at": s["at"], "turn": s["turn"]})]
            s["cameras"] += lit
            stage.know(s)
            for c in (lit[0], lit[2]):
                stage.stand(c["stand"])
                got = []
                for _ in range(2):
                    got.append((yield from shot(c, frame, size)))
                look = stage.lens.actor.camera_component.get_editor_property("post_process_settings")
                say("  %s, %s: %s; the camera at %s, the model at %s, its sky %s %s" % (how, c["name"], got, stage.lens.put, [x.get_actor_location().to_tuple() for x in [getattr(stage.source, "actor", None)] if x], look.ambient_cubemap and look.ambient_cubemap.get_name(), look.ambient_cubemap_intensity))
                stage.stand(None)
                if how == "between" or every:
                    yield from shot(eye, frame, size)
        finally:
            E.quiet(stage.close)


def steps(bench, folder, say):
    world, n = E.any_world(), [0]
    say("  the sky: %s" % E.quiet(E.load, R.SKY))
    view, was = {"at": [-260.0, 0.0, 0.0], "turn": [0.0, 0.0, 0.0], "fov": 50.0}, {"at": [0.0, 0.0, 0.0], "turn": [0.0, 0.0, 0.0]}
    places, eye = R.places(view, was), E.Eye("Review: eye")
    at = places[0]["stand"]["at"]
    room, ball = R.Room(at, places[0]["stand"]["light"]), E.own_light(E.put_in_level(E.load("/Engine/BasicShapes/Sphere"), at, [0.0, 0.0, 0.0]))

    def shot(note, actor, size=(320, 180), show=False):
        for _ in range(6):
            yield
        n[0] += 1
        file = os.path.join(folder, "room-%d.png" % n[0])
        task, began = unreal.AutomationLibrary.take_high_res_screenshot(size[0], size[1], file, actor, force_game_view=True), time.monotonic()
        while not (task.is_task_done() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
            yield
        with open(file, "rb") as f:
            raw = f.read()
        w, h, *rgb = pictures.pixels(raw)
        each = len(rgb[1]) // h or 1
        spot = lambda x, y: [round(sum(c[int(h * y) * each + int(each * x) + d] for d in range(-2, 3)) / 5.0) for c in rgb[:3]]
        say("  %s: %.1f; the lit side %s, the middle %s, the shadow side %s %s; the wall %s" % (note, pictures.brightness(raw), spot(.44, .4), spot(.5, .5), spot(.56, .6), spot(.57, .66), spot(.1, .1)))
        if show:
            say("PIC %s %s" % (note.replace(" ", "-"), base64.b64encode(raw).decode()))
    try:
        for c in ball.get_components_by_class(unreal.StaticMeshComponent):
            c.create_dynamic_material_instance(0, E.load("/Engine/BasicShapes/BasicShapeMaterial")).set_vector_parameter_value("Color", unreal.LinearColor(0.18, 0.18, 0.18, 1.0))
        lamp = room.actors[-1].get_component_by_class(unreal.SpotLightComponent)
        for key, sky in [(k, 0.0) for k in (1.0, 2.0, 3.0, 4.0, 6.0)] + [(0.0, k) for k in (0.05, 0.1, 0.25, 0.5, 1.0, 2.0)] + [x[2:] for x in R.LIGHTS]:
            lamp.set_intensity(key)
            room.light, eye.room, eye.has = ("", "", key, sky), room, eye
            yield from shot("lamp %s, sky %s" % (key, sky), eye.at(dict(view, at=[a + b for a, b in zip(at, view["at"])])))
    finally:
        E.destroy(ball)
        room.remove()
        eye.remove()
    for kind in ("model", "material"):  # through the window's own stage, by the viewport and by a camera of its own
        s = S.new_setup(kind, bench.samples[kind]["asset"], "room")
        s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        try:
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            s["cameras"] = stage.cameras()
            first = s["cameras"][0]
            s["cameras"] += [dict(c, on=True, **{"from": "even light"}) for c in stage.even(first["view"], {"at": s["at"], "turn": s["turn"]})]
            stage.know(s)
            for c in [first] + s["cameras"][-3:] + [first]:
                stage.stand(c.get("stand"))
                stage.go(0, {}, None, None)
                stage.look(c["id"])
                for who in ("picture", "plain_picture"):
                    for _ in range(8):
                        yield
                    n[0] += 1
                    file, began = os.path.join(folder, "room-%d.png" % n[0]), time.monotonic()
                    getattr(stage, who)(c["id"], file, (320, 180))
                    while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
                        yield
                    with open(file, "rb") as f:
                        raw = f.read()
                    say("  a %s, %s, %s: brightness %.1f, %.1f s" % (kind, c["name"], who, pictures.brightness(raw), time.monotonic() - began))
                    if who == "picture":
                        say("PIC %s-%s %s" % (kind, c["id"], base64.b64encode(raw).decode()))
        finally:
            E.quiet(stage.close)
        say("  left: %s; unsaved: %s" % ([a.get_actor_label() for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if "Review" in str(a.get_actor_label())], [str(x) for x in E.unsaved()]))
