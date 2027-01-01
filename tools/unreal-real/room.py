# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A closed room with a light of its own, for even light in any level: what the sun outside does to it, and how bright a gray ball is on both sides."""
import base64
import os
import time

import unreal

from review_kit_core import pictures
from review_window import editor as E

AT = (0.0, 0.0, -100000.0)


def put(what, at, size=None, turn=(0.0, 0.0, 0.0)):
    a = E.put_in_level(what, [m + d for m, d in zip(AT, at)], list(turn))
    if size:
        a.set_actor_scale3d(unreal.Vector(*size))
    return a


def steps(bench, folder, say):
    cube, ball = E.load("/Engine/BasicShapes/Cube"), E.load("/Engine/BasicShapes/Sphere")
    gray = E.load("/Engine/BasicShapes/BasicShapeMaterial")
    say("  its colors: %s" % [str(n) for n in unreal.MaterialEditingLibrary.get_vector_parameter_names(gray)])
    world, mine, n = E.any_world(), [], [0]

    def paint(actor, v):
        dyn = unreal.MaterialLibrary.create_dynamic_material_instance(world, gray)
        dyn.set_vector_parameter_value("Color", unreal.LinearColor(v, v, v, 1))
        for c in actor.get_components_by_class(unreal.StaticMeshComponent):
            c.set_material(0, dyn)
        return actor
    for axis in range(3):
        for side in (-1, 1):
            mine.append(paint(put(cube, [side * 800.0 if i == axis else 0.0 for i in range(3)], [0.5 if i == axis else 16.5 for i in range(3)]), 0.05))
    mine.append(paint(put(ball, (0, 0, 0), (1, 1, 1)), 0.18))
    eye = E.Eye("Review room")
    actor = eye.at({"at": [AT[0] - 260.0, AT[1], AT[2]], "turn": [0.0, 0.0, 0.0], "fov": 50.0})
    lens = actor.camera_component
    look = lens.get_editor_property("post_process_settings")
    say("  an eye has: %s" % [x for x in dir(look) if x.startswith(("auto_exposure", "bloom_int", "vignette", "lumen", "dynamic_global", "reflection", "ambient"))][:60])
    fixed = {"auto_exposure_method": unreal.AutoExposureMethod.AEM_MANUAL, "auto_exposure_apply_physical_camera_exposure": False, "auto_exposure_bias": 0.0, "bloom_intensity": 0.0, "vignette_intensity": 0.0, "ambient_occlusion_intensity": 0.0}
    for k, v in fixed.items():
        E.quiet(look.set_editor_property, "override_" + k, True)
        say("    %s %s" % (k, "set" if E.quiet(lambda: look.set_editor_property(k, v) or True) else "REFUSED"))
    lens.set_editor_property("post_process_settings", look)

    def shot(note, show=False):
        for _ in range(6):
            yield
        n[0] += 1
        file = os.path.join(folder, "room-%d.png" % n[0])
        task, began = unreal.AutomationLibrary.take_high_res_screenshot(320, 180, file, actor, force_game_view=True), time.monotonic()
        while not (task.is_task_done() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
            yield
        with open(file, "rb") as f:
            raw = f.read()
        w, h, *rgb = pictures.pixels(raw)
        each = len(rgb[1]) // h or 1
        spot = lambda x, y: [round(sum(c[int(h * y) * each + int(each * x) + d] for d in range(-2, 3)) / 5.0) for c in rgb[:3]] if each else None
        say("  %s: %.1f; %dx%d of %d; the ball's left %s, middle %s, right %s, top %s; the wall %s" % (note, pictures.brightness(raw), w, h, len(rgb[1]), spot(.43, .5), spot(.5, .5), spot(.57, .5), spot(.5, .38), spot(.1, .1)))
        if show:
            say("PIC %s %s" % (note.replace(" ", "-"), base64.b64encode(raw).decode()))
    lights = []
    try:
        yield from shot("no light of its own")

        def light(kind, at, power, shadow):
            a = put(kind, at, None, (unreal.MathLibrary.find_look_at_rotation(unreal.Vector(*at), unreal.Vector(0, 0, 0)).pitch, unreal.MathLibrary.find_look_at_rotation(unreal.Vector(*at), unreal.Vector(0, 0, 0)).yaw, 0.0))
            c = a.get_component_by_class(unreal.LightComponent)
            for k, v in {"mobility": unreal.ComponentMobility.MOVABLE, "intensity_units": unreal.LightUnits.UNITLESS, "intensity": power, "attenuation_radius": 3000.0, "cast_shadows": shadow, "indirect_lighting_intensity": 0.0,
                         "use_inverse_squared_falloff": False, "light_falloff_exponent": 0.001, "outer_cone_angle": 60.0, "inner_cone_angle": 50.0}.items():
                if not E.quiet(lambda: c.set_editor_property(k, v) or True):
                    say("    a %s has no %s" % (kind.__name__, k))
            lights.append((a, c))
            return c
        key = light(unreal.SpotLight, (-400.0, -500.0, 500.0), 3.14, True)
        yield from shot("one light", True)
        fill = [light(unreal.SpotLight, at, 0.3, False) for at in ((-600.0, 500.0, 0.0), (600.0, 300.0, 200.0), (-600.0, -300.0, -300.0))]
        for name, k, f in (("hard", 3.0, 0.2), ("middle", 2.4, 0.9), ("soft", 1.8, 1.4)):
            E.quiet(key.set_intensity, k)
            for c in fill:
                E.quiet(c.set_intensity, f)
            yield from shot(name, True)
        E.quiet(key.set_intensity, 3.0)
        suns = [a for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if isinstance(a, (unreal.DirectionalLight, unreal.SkyLight))]
        say("  the level has %s" % [a.get_class().get_name() for a in suns])
        for a in suns:
            E.quiet(a.set_is_temporarily_hidden_in_editor, True)
        yield from shot("the same with the level's own lights out")
        for a in suns:
            E.quiet(a.set_is_temporarily_hidden_in_editor, False)
        for c in [key] + fill:
            c.set_intensity(0.0)
        yield from shot("all of its lights out, with the level's on")
        say("  the level is unsaved: %s" % [str(x) for x in E.unsaved()])
    finally:
        for a in mine + [a for a, _ in lights]:
            E.quiet(E.destroy, a)
        eye.remove()
