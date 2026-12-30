# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Catching a shot from the running game: alone, or with a server and several clients.

Someone plays and fires. The moment the effect appears in any player's game, every game (server and clients) is held between
two frames, and then moved on together, one frame of exactly 1/60 of a second at a time, while each player's view is
photographed. Then the game goes on. Nothing is asked of the game's code: this uses the clock settings each world has.

The delay between server and clients runs on the real clock, which goes on while the pictures are taken. So what a client
sees late in a real match can show earlier in a caught shot. The page says so where there is more than one player.
Written from Epic's Python API reference (5.8) and tested against a stand-in for the unreal module, not inside Unreal.
"""
import os

import unreal

from .editor import actor_view, effect_value, forward, quiet, rotator, set_effect_value, usual_cameras, vector
from .setup import Problem, effect_name, slug

HELD = 0.0001  # the slowest Unreal lets a world run: an hour of holding moves it a third of a second
MOST_PLAYERS = 4


def worlds():
    """[{ world, name, server, screen }] for every game that runs now. A server without a screen has screen False."""
    lib, system = unreal.EditorLevelLibrary, unreal.SystemLibrary
    out, clients = [], 0
    for w in lib.get_pie_worlds(True) or []:
        if system.is_dedicated_server(w):
            out.append({"world": w, "name": "Server", "server": True, "screen": False})
        elif system.is_standalone(w):
            out.append({"world": w, "name": "Player", "server": False, "screen": True})
        elif system.is_server(w):
            out.append({"world": w, "name": "Host", "server": True, "screen": True})
        else:
            clients += 1
            out.append({"world": w, "name": "Client %d" % clients, "server": False, "screen": True})
    return out


def describe(list_):
    """What runs, in words for the window."""
    if not list_:
        return ""
    if len(list_) == 1 and not list_[0]["server"]:
        return "The game is running"
    clients = sum(1 for w in list_ if w["screen"])
    return "The game is running: %d player%s and a server" % (clients, "" if clients == 1 else "s")


def path_of(asset):
    return asset.get_path_name().split(".")[0]


class Clock:
    """Holds every running game between two frames, and moves them on together."""

    def __init__(self, list_, fps):
        self.list, self.fps, self.kept = list_, fps, []

    def hold(self):
        if self.kept:
            return
        for w in self.list:
            settings = w["world"].get_world_settings()
            keep = {k: settings.get_editor_property(k) for k in ("min_undilated_frame_time", "max_undilated_frame_time")}
            self.kept.append((w["world"], settings, keep, unreal.GameplayStatics.get_global_time_dilation(w["world"])))
            for k in keep:
                settings.set_editor_property(k, 1.0 / self.fps)
        self.rate(HELD)

    def rate(self, by):
        for world, _, _, was in self.kept:
            unreal.GameplayStatics.set_global_time_dilation(world, was if by == 1 else by)

    def release(self):
        for world, settings, keep, was in self.kept:
            quiet(unreal.GameplayStatics.set_global_time_dilation, world, was)
            for k, v in keep.items():
                quiet(settings.set_editor_property, k, v)
        self.kept = []


class Watch:
    """Which effects start in the running games. new() gives the ones that started since the last time it was asked."""

    def __init__(self, list_):
        self.worlds = {w["world"].get_path_name(): w for w in list_ if w["screen"]}
        self.on = None

    def new(self):
        now, out = {}, []
        for c in unreal.ObjectIterator(unreal.NiagaraComponent):
            asset = quiet(c.get_asset) if quiet(c.is_active) else None
            world = asset and quiet(c.get_world)
            where = world and self.worlds.get(world.get_path_name())
            if not where:
                continue
            key = c.get_path_name()
            now[key] = True
            if self.on is not None and key not in self.on:  # also an effect taken from a pool again: it was off before
                out.append((where, c, asset))
        self.on = now
        return out


class Lens:
    """A camera in one running game that belongs to no level: pictures of it change nothing in the game."""

    def __init__(self, world, size):
        self.world = world
        lib = unreal.RenderingLibrary
        self.target = lib.create_render_target2d(world, size[0], size[1], unreal.TextureRenderTargetFormat.RTF_RGBA8)
        self.camera = unreal.new_object(unreal.SceneCaptureComponent2D, world.get_world_settings())
        for k, v in {"capture_every_frame": False, "capture_on_movement": False, "always_persist_rendering_state": True,
                     "capture_source": unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR, "texture_target": self.target}.items():
            quiet(self.camera.set_editor_property, k, v)

    def picture(self, view, file, eyes=None):
        """eyes: the player whose view it is, if it is one."""
        try:
            if eyes:
                eyes.on(self.camera)
            self.take(view, file)
        finally:
            if eyes:
                eyes.off(self.camera)

    def take(self, view, file):
        self.camera.set_world_location_and_rotation(vector(view["at"]), rotator(*view["turn"]), False, True)
        self.camera.set_editor_property("fov_angle", float(view["fov"]))
        self.camera.capture_scene()
        options = unreal.ImageWriteOptions(format=unreal.DesiredImageFormat.JPG, compression_quality=88, overwrite_file=True, async_=False)
        unreal.ImageWriteBlueprintLibrary.export_to_disk(self.target, file, options)
        if not os.path.exists(file):
            raise Problem("Unreal could not write a picture to %s" % os.path.dirname(file))

    def remove(self):
        quiet(unreal.RenderingLibrary.release_render_target2d, self.target)
        self.camera = self.target = None


def player_view(world):
    m = unreal.GameplayStatics.get_player_camera_manager(world, 0)
    if not m:
        return None
    p, r = m.get_camera_location(), m.get_camera_rotation()
    return {"at": [p.x, p.y, p.z], "turn": [r.pitch, r.yaw, r.roll], "fov": float(m.get_fov_angle())}


class OwnEyes:
    """What only the player sees, like the arms and the gun, and what only the others see, like the player's own body.

    Unreal decides both by who is looking, and a Lens is nobody. So for a picture through a player's eyes the arms and the
    gun are shown to everyone and the body is hidden from the lens; right after the picture all is as it was.
    """

    def __init__(self, world):
        self.shown, self.hidden, self.camera = [], [], None
        player = quiet(unreal.GameplayStatics.get_player_controller, world, 0)
        body = player and quiet(player.get_view_target)
        if not body:
            return
        for actor in [body] + list(quiet(body.get_attached_actors, True, True) or []):
            for c in quiet(actor.get_components_by_class, unreal.PrimitiveComponent) or []:
                if quiet(c.get_editor_property, "only_owner_see"):
                    self.shown.append(c)
                elif quiet(c.get_editor_property, "owner_no_see") or self.for_others(c):
                    self.hidden.append(c)
        cameras = quiet(body.get_components_by_class, unreal.CameraComponent) or []
        self.camera = next((c for c in cameras if quiet(c.is_active)), None)

    @staticmethod
    def for_others(c):
        kinds = getattr(unreal, "FirstPersonPrimitiveType", None)  # since 5.6
        return bool(kinds) and quiet(c.get_editor_property, "first_person_primitive_type") == kinds.WORLD_SPACE_REPRESENTATION

    def on(self, lens):
        for c in self.shown:
            quiet(c.set_only_owner_see, False)
        for c in self.hidden:
            quiet(lens.hide_component, c)
        if self.camera:  # the look of the player's own camera, and its angle for the arms and the gun
            for k in ("post_process_settings", "post_process_blend_weight", "enable_first_person_field_of_view", "first_person_field_of_view", "enable_first_person_scale", "first_person_scale"):
                value = quiet(self.camera.get_editor_property, k)
                if value is not None:
                    quiet(lens.set_editor_property, k, value)

    def off(self, lens):
        for c in self.shown:
            quiet(c.set_only_owner_see, True)
        quiet(lens.clear_hidden_components)
        if self.camera:
            for k in ("enable_first_person_field_of_view", "enable_first_person_scale"):
                quiet(lens.set_editor_property, k, False)
            quiet(lens.set_editor_property, "post_process_blend_weight", 0.0)


class Catch:
    """One shot, from waiting for it to its last picture. tick() until done; stop() at any time puts the games back."""

    def __init__(self, list_, asset, folder, frames, fps, size, values=None, kinds=None):
        """asset: which effect to wait for (its path), or None for the first one that starts. values: to put in it as it starts."""
        self.list, self.asset, self.folder, self.frames, self.fps, self.size = list_, asset, folder, frames, fps, size
        self.values, self.kinds = values or {}, kinds or {}
        self.watch, self.clock = Watch(list_), Clock(list_, fps)
        self.views, self.files, self.frame, self.state, self.lenses, self.quiet_for = [], {}, 0, "waiting", {}, 0
        self.effect = self.where = self.found = None

    @property
    def done(self):
        return self.state == "done"

    def tick(self):
        if self.state == "waiting":
            for where, component, asset in self.watch.new():
                if self.asset is None or path_of(asset) == self.asset:
                    self.clock.hold()
                    self.caught(where, component, asset)
                    return
        elif self.state == "picture":  # the worlds stand still: everything drawn now is one and the same moment
            self.pictures()
            self.frame += 1
            if self.frame >= self.frames or self.quiet_for > 6:
                self.finish()
            else:
                self.state = "step"
                self.clock.rate(1)
        elif self.state == "step":  # one frame has gone by since the last tick
            self.clock.rate(HELD)
            self.state = "picture"

    def caught(self, where, component, asset):
        self.effect, self.where, self.found = component, where, path_of(asset)
        if self.values:
            for name, value in self.values.items():
                if effect_name(name):
                    set_effect_value(component, name, self.kinds[name], value)
            component.reinitialize_system()
        others = [w for w in self.list if w["screen"] and w is not where]
        for w in ([where] + others)[:MOST_PLAYERS]:
            shooter = len(self.list) > 1 and w is where
            self.views.append({"id": slug(w["name"]), "name": w["name"] + (" (fires)" if shooter else ""), "world": w["world"], "player": True, "from": "what this player sees"})
        p, r = component.get_world_location(), component.get_world_rotation()
        for c in usual_cameras([p.x, p.y, p.z], [r.pitch, r.yaw, r.roll], 20.0):
            if c["id"] != "shooter":
                self.views.append(dict(c, world=where["world"]))
        for a in list(unreal.GameplayStatics.get_all_actors_of_class(where["world"], unreal.CameraActor))[:3]:
            self.views.append({"id": "camera-%d" % (len(self.views) + 1), "name": str(a.get_actor_label())[:24], "world": where["world"], "view": actor_view(a), "from": "camera in the level"})
        os.makedirs(self.folder, exist_ok=True)
        self.state = "picture"

    def pictures(self):
        for v in self.views:
            view = player_view(v["world"]) if v.get("player") else v["view"]
            if not view:
                continue
            key = v["world"].get_path_name()
            if key not in self.lenses:
                self.lenses[key] = Lens(v["world"], self.size)
            name = "%s-%03d.jpg" % (v["id"], self.frame)
            self.lenses[key].picture(view, os.path.join(self.folder, name), OwnEyes(v["world"]) if v.get("player") else None)
            self.files["%s-%03d" % (v["id"], self.frame)] = name
        alive = quiet(self.effect.is_active)
        self.quiet_for = 0 if alive else self.quiet_for + 1  # a few frames more after it has gone, to see it end

    def read(self, name):
        return effect_value(self.effect, name) if effect_name(name) else None

    def finish(self):
        self.stop()
        self.state = "done"

    def stop(self):
        self.clock.release()
        for lens in self.lenses.values():
            lens.remove()
        self.lenses = {}
        self.state = "stopped"


__all__ = ["Catch", "Watch", "describe", "worlds", "forward"]
