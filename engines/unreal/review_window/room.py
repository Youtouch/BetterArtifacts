# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Even light: a closed room of the review's own, far below the level, where a model or a material is lit the same on every computer.

The level's sun and sky don't reach it. One lamp is the sun in there, and the sky is added by the camera (an ambient cubemap, as Unreal's
own asset viewer has), so it doesn't depend on how the project lights its levels. The exposure is fixed. The three skies differ only in
how dark the shadow side is: about 16, 2.6 and 1.8 times darker than the lit one, with the lit one always as bright. Measured in 5.8.4 on a
gray ball: 1.0 of the sky lights the side to the lamp like 1.42 of the lamp does, and the other side like 0.8.
"""
import math

import unreal

from .editor import destroy, load, own_light, put_in_level, quiet, vector

DEEP, APART = -200000.0, 100000.0  # cm
SKY = "/Engine/EditorMaterials/AssetViewer/EpicQuadPanorama_CC+EV1"
LIGHTS = (("clear", "Clear sky", 3.0, 0.27), ("cloudy", "Cloudy", 1.1, 1.6), ("overcast", "Overcast", 0.0, 2.4))  # the lamp, the sky
LAMP = {"intensity_units": unreal.LightUnits.UNITLESS, "indirect_lighting_intensity": 0.0, "use_inverse_squared_falloff": False,
        "light_falloff_exponent": 0.001, "outer_cone_angle": 80.0, "inner_cone_angle": 79.0, "cast_shadows": True, "use_temperature": False}
EVEN = {"auto_exposure_method": unreal.AutoExposureMethod.AEM_MANUAL, "auto_exposure_apply_physical_camera_exposure": False, "auto_exposure_bias": 0.0,
        "bloom_intensity": 0.0, "vignette_intensity": 0.0, "ambient_occlusion_intensity": 0.0}


def places(view, was):
    """[{ id, name, view, stand }]: one for each sky, seen as `view` sees what stands at `was`, and turned so that this camera looks north: its
    lamp and its sky are on the same side then for everything that anybody looks at."""
    far = max(100.0, sum((a - b) ** 2 for a, b in zip(view["at"], was["at"])) ** 0.5)
    out, north = [], float(view["turn"][1])
    c, s = math.cos(math.radians(-north)), math.sin(math.radians(-north))
    d = [a - b for a, b in zip(view["at"], was["at"])]
    d = [c * d[0] - s * d[1], s * d[0] + c * d[1], d[2]]
    turned = lambda turn: [turn[0], (turn[1] - north + 180.0) % 360.0 - 180.0, turn[2]]
    for n, (id_, name, _, _) in enumerate(LIGHTS):
        at = [0.0, n * APART, DEEP]
        out.append({"id": name.lower().replace(" ", "-"), "name": name, "view": dict(view, at=[a + b for a, b in zip(at, d)], turn=turned(view["turn"])),
                    "stand": {"at": at, "turn": turned(was["turn"]), "light": {"id": id_, "far": far}}})
    return out


class Room:
    def __init__(self, at, light):
        self.at, self.actors = at, []
        self.light = next((x for x in LIGHTS if x[0] == light["id"]), LIGHTS[0])
        half = 4.0 * min(20000.0, max(100.0, float(light["far"])))
        cube, paint = load("/Engine/BasicShapes/Cube"), load("/Engine/BasicShapes/BasicShapeMaterial")
        try:
            for axis in range(3):
                for side in (-1, 1):
                    wall = self.put(cube, [side * half if i == axis else 0.0 for i in range(3)], [0.0, 0.0, 0.0])
                    wall.set_actor_scale3d(vector([half / 1000.0 if i == axis else half / 49.0 for i in range(3)]))
                    self.gray(wall, paint)
            pitch, yaw = -40.0, 50.0  # where it shines to: it hangs behind the camera, to its left and above
            flat = math.cos(math.radians(pitch))
            to = [flat * math.cos(math.radians(yaw)), flat * math.sin(math.radians(yaw)), math.sin(math.radians(pitch))]
            lamp = self.put(unreal.SpotLight, [-x * half * 0.6 for x in to], [pitch, yaw, 0.0]).get_component_by_class(unreal.SpotLightComponent)
            for k, v in dict(LAMP, intensity=self.light[2], attenuation_radius=half * 4.0).items():
                quiet(lamp.set_editor_property, k, v)
        except Exception:
            self.remove()
            raise

    def put(self, what, at, turn):
        actor = own_light(put_in_level(what, [a + b for a, b in zip(self.at, at)], turn))
        self.actors.append(actor)
        quiet(actor.set_actor_label, "Review: even light", False)
        for c in actor.get_components_by_class(unreal.SceneComponent):
            quiet(c.set_mobility, unreal.ComponentMobility.MOVABLE)  # or Unreal writes "Preview" into shadows that nobody has built
        return actor

    @staticmethod
    def gray(actor, paint):
        """Dark enough that the walls hardly light it."""
        for c in actor.get_components_by_class(unreal.StaticMeshComponent):
            mine = quiet(c.create_dynamic_material_instance, 0, paint)
            if mine:
                mine.set_vector_parameter_value("Color", unreal.LinearColor(0.05, 0.05, 0.05, 1.0))

    def seen(self, look):
        """look: how a camera shows what it sees (PostProcessSettings). In here each does it alike."""
        for k, v in dict(EVEN, ambient_cubemap=quiet(load, SKY), ambient_cubemap_intensity=self.light[3], ambient_cubemap_tint=unreal.LinearColor(1.0, 1.0, 1.0, 1.0)).items():
            if v is not None:
                quiet(look.set_editor_property, "override_" + k, True)
                quiet(look.set_editor_property, k, v)
        return look

    def remove(self):
        for actor in self.actors:
            quiet(destroy, actor)
        self.actors = []
