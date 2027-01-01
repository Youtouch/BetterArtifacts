# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A small project of our own to try the whole contract on, in the real editor: one asset for each kind of review, made here by Unreal's Python.

What can't be made is left out and said. The project is thrown away with the machine.
"""
import os

import unreal

from review_kit_core import conform
from review_window import editor as E
from review_window.game import worlds

AT = "/Game/Check"


def tools():
    return unreal.AssetToolsHelpers.get_asset_tools()


def new(name, kind, factory, **more):
    for k, v in more.items():
        factory.set_editor_property(k, v)
    asset = tools().create_asset(name, AT, kind, factory)
    if not asset:
        raise RuntimeError("Unreal made no %s" % name)
    return asset


def save(asset):
    if not unreal.EditorAssetLibrary.save_loaded_asset(asset):
        raise RuntimeError("it could not be saved")
    return str(asset.get_path_name()).split(".")[0]


def variable(blueprint, name, value, kinds):
    """A number of its own in a Blueprint, that a designer may change."""
    lib = unreal.BlueprintEditorLibrary
    for kind in kinds:
        if E.quiet(lib.add_member_variable, blueprint, name, lib.get_basic_type_by_name(kind)):
            break
    else:
        raise RuntimeError("no variable of a kind in %s" % (kinds,))
    lib.set_blueprint_variable_instance_editable(blueprint, name, True)
    lib.compile_blueprint(blueprint)
    unreal.get_default_object(lib.generated_class(blueprint)).set_editor_property(name, value)


NUMBER = ("real", "float", "double")


def level():
    """A floor, a light and a cube, so that there is something to see."""
    unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).new_level(AT + "/L_Check")
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    put = lambda what, at, turn=(0, 0): (actors.spawn_actor_from_class if isinstance(what, type) else actors.spawn_actor_from_object)(what, E.vector(at), E.rotator(turn[0], turn[1]))
    floor = put(E.load("/Engine/BasicShapes/Plane"), (0, 0, 0))
    floor.set_actor_scale3d(unreal.Vector(40, 40, 1))
    put(E.load("/Engine/BasicShapes/Cube"), (200, 0, 50)).set_actor_label("Mover")
    for kind, turn in ((unreal.DirectionalLight, (-45, 30)), (unreal.SkyLight, (0, 0)), (unreal.PlayerStart, (0, 180))):
        put(kind, (-200, 0, 150), turn).set_actor_label(kind.__name__)
    unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).save_current_level()
    front, aside = {"at": [-400, 0, 50], "turn": [0, 0, 0], "fov": 90.0}, {"at": [-400, 0, 50], "turn": [0, -20, 0], "fov": 90.0}
    return {"asset": E.open_level()[0], "spots": [(front, 0.5, 0.5, "Mover"), (aside, 0.68, 0.5, "Mover"), (front, 0.05, 0.05, "")]}


def data():
    b = new("BP_Rifle", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.Actor)
    variable(b, "Damage", 24.0, NUMBER)
    at = save(b)
    return {"asset": at, "outside": at + ".Damage"}


def material():
    lib, m = unreal.MaterialEditingLibrary, new("M_Master", unreal.Material, unreal.MaterialFactoryNew())
    for name, kind, value, to in (("Roughness", unreal.MaterialExpressionScalarParameter, 0.4, unreal.MaterialProperty.MP_ROUGHNESS), ("Glow", unreal.MaterialExpressionScalarParameter, 0.0, unreal.MaterialProperty.MP_EMISSIVE_COLOR),
                                  ("Paint", unreal.MaterialExpressionVectorParameter, unreal.LinearColor(0.6, 0.1, 0.05, 1), unreal.MaterialProperty.MP_BASE_COLOR)):
        x = lib.create_material_expression(m, kind, -400, 0)
        x.set_editor_property("parameter_name", name)
        x.set_editor_property("default_value", value)
        lib.connect_material_property(x, "", to)
    lib.recompile_material(m)
    save(m)
    i = new("MI_Paint", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
    lib.set_material_instance_parent(i, m)
    lib.set_material_instance_scalar_parameter_value(i, "Glow", 0.1)
    return {"asset": save(i), "own": "Material.Glow"}


def model():
    return {"asset": save(tools().duplicate_asset("SM_Crate", AT, E.load("/Engine/BasicShapes/Cube")))}


def screen():
    w = new("WBP_HUD", unreal.WidgetBlueprint, unreal.WidgetBlueprintFactory())
    unreal.EditorUtilityLibrary.add_source_widget(w, unreal.ProgressBar, "Health", "None")
    variable(w, "Ammo", 24.0, NUMBER)
    return {"asset": save(w), "own": "Screen.Health.Percent"}


def sequence():
    s = new("LS_Move", unreal.LevelSequence, unreal.LevelSequenceFactoryNew())
    cube = Bench.mover()
    s.set_playback_start(0)
    s.set_playback_end(60)
    part = s.add_possessable(cube).add_track(unreal.MovieScene3DTransformTrack).add_section()
    part.set_range(0, 60)
    rise = part.get_all_channels()[2]
    for at, value in ((0, 50.0), (60, 300.0)):
        rise.add_key(unreal.FrameNumber(at), value)
    return {"asset": save(s)}


def effect():
    """One of Unreal's own, with a number of its own where there is such a one."""
    all_ = [str(a.package_name) for a in unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_class(unreal.TopLevelAssetPath("/Script/Niagara", "NiagaraSystem"))]
    found = next((p for name in ("Explosion", "Fountain", "DefaultSystem") for p in all_ if name in p), None) or all_[0]  # most of the others draw nothing by themselves, and which one is first differs from run to run
    copy = tools().duplicate_asset("NS_Burst", AT, E.load(found))
    return {"asset": save(copy), "at": [0.0, 0.0, 120.0]}


class Bench(conform.Bench):
    def __init__(self, folder, say):
        self.say = say
        self.folder, self.samples = folder, {}
        for name, make in (("level", level), ("data", data), ("material", material), ("model", model), ("screen", screen), ("sequence", sequence), ("effect", effect),
                           ("animation", lambda: {"asset": "/Engine/Tutorial/SubEditors/TutorialAssets/Character/Tutorial_Walk_Fwd"}), ("sound", lambda: {"asset": "/Engine/EditorSounds/Notifications/CompileSuccess"}),
                           ("picture", lambda: {"asset": "/Engine/EngineResources/DefaultTexture"})):
            try:
                self.samples[name] = make()
                if not E.exists(self.samples[name]["asset"]):
                    raise RuntimeError("it isn't there")
            except Exception as error:
                self.samples.pop(name, None)
                say("nothing to try a review of a %s on: %s: %s" % (name, type(error).__name__, str(error).replace("\n", " ")[:300]))
        E.quiet(unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).save_current_level)
        content = str(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_content_dir()))
        self.files = [os.path.join(content, x["asset"][len("/Game/"):] + ".uasset") for k, x in self.samples.items() if k != "level" and x["asset"].startswith("/Game/")]

    def scene(self):
        return sorted(a.get_actor_label() for a in unreal.get_editor_subsystem(unreal.EditorActorSubsystem).get_all_level_actors())

    def undo(self):
        said = lambda: self.about_screen() if "screen" in self.samples and len(self.samples) < 4 else None
        before = said()
        unreal.SystemLibrary.execute_console_command(None, "TRANSACTION UNDO")
        if before:
            self.say("  undo, the designer's bar and the compiled one: %s, then %s" % (before, said()))
        return True

    def about_screen(self):
        asset = E.load(self.samples["screen"]["asset"])
        made = unreal.new_object(unreal.BlueprintEditorLibrary.generated_class(asset))
        drawn = [o for o in unreal.ObjectIterator(unreal.ProgressBar) if E.quiet(o.get_outer) and E.quiet(o.get_outer().get_outer) == made]
        return E.quiet(unreal.EditorUtilityLibrary.find_source_widget_by_name(asset, "Health").get_editor_property, "percent"), [o.get_editor_property("percent") for o in drawn]

    def own_step(self):
        """A person puts a tag on the cube."""
        actor = self.mover()
        if not actor:
            return False
        with unreal.ScopedEditorTransaction("Mine"):
            actor.modify()
            actor.set_editor_property("tags", ["mine"])

    def own_step_there(self):
        return [str(t) for t in self.mover().get_editor_property("tags")] == ["mine"]

    @staticmethod
    def mover():
        return next((a for a in unreal.get_editor_subsystem(unreal.EditorActorSubsystem).get_all_level_actors() if a.get_actor_label() == "Mover"), None)

    def fire(self, asset):
        w = next((w["world"] for w in worlds() if w["screen"]), None)
        effect = w and E.quiet(unreal.NiagaraFunctionLibrary.spawn_system_at_location, w, E.load(asset), unreal.Vector(0, 0, 120))  # that game may just be going
        self.fired = getattr(self, "fired", 0) + 1
        if self.fired < 9:
            self.say("fired in one of %d games, %.2f s into it: %s" % (len(worlds()), unreal.GameplayStatics.get_time_seconds(w) if w else -1, "it is on" if effect and effect.is_active() else "it isn't on" if effect else "no effect came"))
        if effect and not effect.is_active() and self.fired in (1, 4):
            self.say("  %s" % self.alive(w))
        return bool(effect) or None

    def alive(self, game):
        """Whether effects start: the one that is reviewed, and one that nobody touched, in the level and in a game."""
        out = []
        for name, system in (("ours", E.load(self.samples["effect"]["asset"]) if "effect" in self.samples else None), ("another", next(iter(self.others()), None))):
            for where, world in (("game", game), ("level", E.any_world())):
                c = system and world and E.quiet(unreal.NiagaraFunctionLibrary.spawn_system_at_location, world, system, unreal.Vector(0, 0, 120), unreal.Rotator(), unreal.Vector(1, 1, 1), False)
                if c:
                    out.append("%s in the %s: on %s, its asset %s, waits for a compile %s" % (name, where, E.quiet(c.is_active), bool(E.quiet(c.get_asset)), E.quiet(getattr(system, "has_outstanding_compilation_requests", None)) if hasattr(system, "has_outstanding_compilation_requests") else "?"))
                    E.quiet(c.deactivate)
                elif system and world:
                    out.append("%s in the %s: none came" % (name, where))
        return "; ".join(out)

    @staticmethod
    def others():
        for a in unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_class(unreal.TopLevelAssetPath("/Script/Niagara", "NiagaraSystem")):
            if not str(a.package_name).startswith(AT):
                yield a.get_asset()

    def end_game(self):
        unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).editor_request_end_play()

    def felt(self, address):
        got = E.property_value(address) if worlds() else None
        return got[1] if got else None
