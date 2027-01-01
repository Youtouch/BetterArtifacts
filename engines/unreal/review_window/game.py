# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Catching a shot from the running game: alone, or with a server and several clients.

Someone plays and fires. The moment the effect appears in any player's game, every game (server and clients) is held between
two frames, and then moved on together, one frame of exactly 1/60 of a second at a time, while each player's view is
photographed. Then the game goes on. Nothing is asked of the game's code: this uses the clock settings each world has.

The delay between server and clients runs on the real clock, which goes on while the pictures are taken. So what a client
sees late in a real match can show earlier in a caught shot. The page says so where there is more than one player.
Written from Epic's Python API reference (5.8) and tested against a stand-in for the unreal module, and
in Unreal 5.8.4 without a graphics card.
"""
import math
import os
import time

import unreal

from .editor import actor_view, effect_names, effect_value, forward, quiet, rotator, set_effect_value, settings_of, usual_cameras, vector
from review_kit_core.setup import Problem, effect_name, slug

MOST_PLAYERS = 4
WARM = 3  # pictures thrown away before a camera's first one
PATIENT = 10.0  # seconds for Unreal's drawing thread to come to a camera's first picture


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


def same(list_, now):
    """Whether these are still the games that run. A client that joins its server, and a game that travels, get a new world for
    it, and the one from before is gone."""
    return len(list_) == len(now) and all(quiet(unreal.SystemLibrary.is_valid, a["world"]) and a["world"] == b["world"] for a, b in zip(list_, now))


APART = "Unreal is set to start each player on its own, and then only one screen can be caught. For all of them, turn on Run Under One Process in the Play settings."


def apart():
    """Whether Unreal is set to start each player as a program of its own, where nothing here can reach them."""
    settings = settings_of("LevelEditorPlaySettings")
    return bool(settings) and quiet(settings.get_editor_property, "RunUnderOneProcess") is False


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
    """Holds every running game between two frames, and moves them on together.

    It sets the shortest and the longest step each world may take, which is all that decides how far a tick moves it. The
    speed of the game (its time dilation) is left alone: the server sends that to the clients, so a change of it reaches them
    a few ticks later and would move them on once more. These two stay on the world they are set on.
    """

    def __init__(self, list_, fps):
        self.list, self.fps, self.kept = list_, fps, []

    def hold(self):
        if self.kept:
            return
        for w in self.list:
            settings = w["world"].get_world_settings()
            self.kept.append({"world": w["world"], "settings": settings, "was": [settings.get_editor_property(k) for k in STEP], "from": None, "ticks": 0})
            limit(settings, HELD, HELD)

    def step(self):
        """Lets each world take one frame. landed() stops it again."""
        for k in self.kept:
            if k["ticks"] < PATIENCE:  # a world that didn't move the last time (a game on pause) isn't waited for again
                k["from"], k["ticks"] = seconds(k["world"]), 0
                limit(k["settings"], 1.0 / self.fps, 1.0 / self.fps)

    def landed(self):
        """Called every tick after step(): holds the worlds that took their frame, and says whether all have."""
        for k in self.kept:
            if k["from"] is None:
                continue
            k["ticks"] += 1
            if seconds(k["world"]) - k["from"] >= 0.5 / self.fps or k["ticks"] >= PATIENCE:
                limit(k["settings"], HELD, HELD)
                k["from"] = None
        return all(k["from"] is None for k in self.kept)

    def release(self):
        for k in self.kept:
            quiet(limit, k["settings"], *k["was"])
        self.kept = []


STEP = ("min_undilated_frame_time", "max_undilated_frame_time")
HELD = 0.000002  # seconds a held world moves in a tick: not zero, which game code may divide by
PATIENCE = 60  # ticks: a server can be set to run slower than the editor


def seconds(world):
    return unreal.GameplayStatics.get_time_seconds(world)


def limit(settings, least, most):
    never = unreal.PropertyAccessChangeNotifyMode.NEVER
    both = [(STEP[0], least), (STEP[1], most)]
    for name, value in both if least < settings.get_editor_property(STEP[0]) else reversed(both):  # the least never above the most
        settings.set_editor_property(name, value, never)


class Watch:
    """Which effects start in the running games. new() gives the ones that started since the last time it was asked."""

    def __init__(self, list_):
        self.on = None
        self.look_in(list_)

    def look_in(self, list_):
        self.worlds = {w["world"].get_path_name(): w for w in list_ if w["screen"]}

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


class Heard(Watch):
    """The same for the first page: which assets were heard. It only fills a list there, so it takes a twentieth of the game's
    time at most: with thousands of effects in the level it looks less often."""
    rest = 0.0

    def new(self):
        start = time.perf_counter()
        if start < self.rest:
            return []
        self.look_in(worlds())  # a player who joined has another world since
        out = [{"asset": path_of(asset), "name": asset.get_name()} for _, _, asset in super().new()]
        now = time.perf_counter()
        self.rest = now + 20 * (now - start)
        return out


def put(lens, name, value):
    """Says nothing to the lens about it. Told of a change, Unreal takes one more picture through it at its next turn, which nobody needs, and
    by then the lens may be gone with what it draws into: 5.7 ends with that."""
    return quiet(lens.set_editor_property, name, value, unreal.PropertyAccessChangeNotifyMode.NEVER)


class Lens:
    """A camera in one running game that belongs to no level: pictures of it change nothing in the game."""

    def __init__(self, world, size, flags=()):
        """flags: [(one of Unreal's show flags, on)], where it isn't to show the world as the game does."""
        self.cold = True
        lib = unreal.RenderingLibrary
        self.target = lib.create_render_target2d(world, size[0], size[1], unreal.TextureRenderTargetFormat.RTF_RGBA8)
        quiet(self.target.set_editor_property, "target_gamma", 2.2)  # without it Unreal draws for another shader, and the file comes out dark
        self.camera = unreal.new_object(unreal.SceneCaptureComponent2D, world.get_world_settings())
        if flags:  # Unreal only goes by them if it is told of the change; with nothing to draw into yet, no picture comes of that
            quiet(self.camera.set_editor_property, "show_flag_settings", [unreal.EngineShowFlagsSetting(show_flag_name=n, enabled=on) for n, on in flags])
        for k, v in {"capture_every_frame": False, "capture_on_movement": False, "always_persist_rendering_state": True,
                     "capture_source": unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR, "texture_target": self.target}.items():
            put(self.camera, k, v)

    def within(self, room):
        put(self.camera, "post_process_settings", room.seen(unreal.PostProcessSettings()))
        put(self.camera, "post_process_blend_weight", 1.0)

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
        self.see(view)
        if self.cold:  # light and exposure build up over a few pictures, as they do on a screen
            for _ in range(WARM):
                self.camera.capture_scene()
            self.cold = False
        self.camera.capture_scene()
        self.write(file)

    def see(self, view):
        self.camera.set_world_location_and_rotation(vector(view["at"]), rotator(*view["turn"]), False, True)
        put(self.camera, "fov_angle", float(view["fov"]))

    def write(self, file):
        kind = unreal.DesiredImageFormat.PNG if file.endswith(".png") else unreal.DesiredImageFormat.JPG
        options = unreal.ImageWriteOptions(format=kind, compression_quality=88, overwrite_file=True, async_=False)
        end = time.monotonic() + PATIENT
        while True:
            try:
                unreal.ImageWriteBlueprintLibrary.export_to_disk(self.target, file, options)
                break
            except Exception:  # "Invalid texture supplied": Unreal's drawing thread hasn't made it yet
                if time.monotonic() > end:
                    raise
                time.sleep(0.004)
        if not os.path.exists(file):
            raise Problem("Unreal could not write a picture to %s" % os.path.dirname(file))

    def remove(self):
        put(self.camera, "texture_target", None)
        quiet(unreal.RenderingLibrary.release_render_target2d, self.target)
        self.camera = self.target = None


def player_view(world):
    m = unreal.GameplayStatics.get_player_camera_manager(world, 0)
    if not m:
        return None
    p, r = m.get_camera_location(), m.get_camera_rotation()
    return {"at": [p.x, p.y, p.z], "turn": [r.pitch, r.yaw, r.roll], "fov": float(m.get_fov_angle())}


class Beside:
    """Where a camera stands that goes with a player: always on the same side, however the player turns, so a step or a jump
    is seen as one. Without a body, it looks at what the player had in front."""

    FAR, UP = 420.0, 90.0

    def __init__(self, world, view):
        self.world, self.yaw = world, view["turn"][1]
        ahead = forward(rotator(0.0, self.yaw, 0.0))
        self.spot = [a + 300.0 * b for a, b in zip(view["at"], ahead)]

    def body(self):
        player = quiet(unreal.GameplayStatics.get_player_controller, self.world, 0)
        p = quiet(lambda: player.get_view_target().get_actor_location()) if player else None
        return [p.x, p.y, p.z] if p else self.spot

    def view(self, turn):
        x, y, z = self.body()
        out = forward(rotator(0.0, self.yaw + turn, 0.0))
        return {"at": [x - self.FAR * out[0], y - self.FAR * out[1], z + self.UP], "turn": [-math.degrees(math.atan2(self.UP, self.FAR)), self.yaw + turn, 0.0], "fov": 75.0}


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
                    put(lens, k, value)

    def off(self, lens):
        for c in self.shown:
            quiet(c.set_only_owner_see, True)
        quiet(lens.clear_hidden_components)
        if self.camera:
            for k in ("enable_first_person_field_of_view", "enable_first_person_scale"):
                put(lens, k, False)
            put(lens, "post_process_blend_weight", 0.0)


class Catch:
    """One shot, from waiting for it to its last picture. tick() until done; stop() at any time puts the games back."""

    def __init__(self, list_, asset, folder, frames, fps, size, values=None, kinds=None, now=False):
        """asset: which effect to wait for (its path), or None for the first one that starts. values: to put in it as it starts.
        now: waits for nothing. asset is then only what the shot is of: the level."""
        self.list, self.asset, self.folder, self.frames, self.fps, self.size = list_, asset, folder, frames, fps, size
        self.given, self.kinds = values or {}, kinds or {}
        self.watch, self.clock = Watch(list_), Clock(list_, fps)
        self.views, self.files, self.frame, self.state, self.lenses, self.quiet_for = [], {}, 0, "waiting", {}, 0
        self.effect = self.where = self.found = None
        self.names, self.holds, self.now, self.center = [], {}, now, None
        self.lost = 0  # shots that were not whole, because a game got another world in between

    @property
    def done(self):
        return self.state == "done"

    def tick(self):
        if self.state in ("picture", "step") and not all(quiet(unreal.SystemLibrary.is_valid, w["world"]) for w in self.list):
            self.once_more()
        if self.state == "waiting":
            now = worlds()
            if now and not same(self.list, now):
                self.list, self.watch, self.clock = now, Watch(now), Clock(now, self.fps)
        if self.state == "waiting" and self.now:
            self.clock.hold()
            self.from_now()
        elif self.state == "waiting":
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
                self.clock.step()
        elif self.state == "step" and self.clock.landed():
            self.state = "picture"

    def once_more(self):
        """A player who was still joining the server got another world for it, or the game went to another level. Half a shot is
        none: the games go on, and it waits for the next one."""
        self.stop()
        self.views, self.files, self.frame, self.quiet_for, self.holds, self.names = [], {}, 0, 0, {}, []
        self.effect = self.where = self.found = self.center = None
        self.list, self.watch, self.clock = [], Watch([]), Clock([], self.fps)
        self.state, self.lost = "waiting", self.lost + 1

    def caught(self, where, component, asset):
        self.effect, self.where, self.found = component, where, path_of(asset)
        if self.given:
            for name, value in self.given.items():
                if effect_name(name):
                    set_effect_value(component, name, self.kinds[name], value)
            component.reinitialize_system()
        names = quiet(effect_names, self.found, self.folder) or []  # read now: a short effect is gone before its last picture
        self.holds = {n: effect_value(component, n) for n in set(names) | {n for n in self.kinds if effect_name(n)}}
        self.names = names
        self.players_see([where] + [w for w in self.list if w["screen"] and w is not where], " (fires)" if len(self.list) > 1 else "")
        p, r = component.get_world_location(), component.get_world_rotation()
        for c in usual_cameras([p.x, p.y, p.z], [r.pitch, r.yaw, r.roll], 20.0):
            if c["id"] != "shooter":
                self.views.append(dict(c, world=where["world"]))
        self.level_sees()

    def from_now(self):
        """This very moment, whatever happens in it: every player's screen, and two cameras that go with the first player."""
        screens = [w for w in self.list if w["screen"]]
        if not screens:
            raise Problem("No player has a screen in this game.")
        self.where, self.found = screens[0], self.asset
        self.players_see(screens)
        view = player_view(self.where["world"])
        self.center = Beside(self.where["world"], view) if view else None
        for id_, name, turn in (("side", "Side", 90.0), ("front", "Front", 180.0)) if self.center else ():
            self.views.append({"id": id_, "name": name, "world": self.where["world"], "beside": turn, "from": "goes with %s" % self.where["name"]})
        self.level_sees()

    def players_see(self, screens, first=""):
        for i, w in enumerate(screens[:MOST_PLAYERS]):
            self.views.append({"id": slug(w["name"]), "name": w["name"] + ("" if i else first), "world": w["world"], "player": True, "from": "what this player sees"})

    def level_sees(self):
        where = self.where
        for a in list(unreal.GameplayStatics.get_all_actors_of_class(where["world"], unreal.CameraActor))[:3]:
            self.views.append({"id": "camera-%d" % (len(self.views) + 1), "name": str(a.get_actor_label())[:24], "world": where["world"], "view": actor_view(a), "from": "camera in the level"})
        os.makedirs(self.folder, exist_ok=True)
        self.state = "picture"

    def pictures(self):
        for v in self.views:
            view = player_view(v["world"]) if v.get("player") else self.center.view(v["beside"]) if v.get("beside") else v["view"]
            if not view:
                continue
            if v["id"] not in self.lenses:  # one for each view: what a camera saw before stays in its picture for a moment
                self.lenses[v["id"]] = Lens(v["world"], self.size)
            name = "%s-%03d.jpg" % (v["id"], self.frame)
            self.lenses[v["id"]].picture(view, os.path.join(self.folder, name), OwnEyes(v["world"]) if v.get("player") else None)
            self.files["%s-%03d" % (v["id"], self.frame)] = name
        alive = self.now or quiet(self.effect.is_active)
        self.quiet_for = 0 if alive else self.quiet_for + 1  # a few frames more after it has gone, to see it end

    def read(self, name):
        """(kind, value) of one of the effect's own values as this shot had it, or None."""
        return self.holds.get(name)

    def values(self):
        """[{ name, kind, value }] of all the effect had as this shot was fired."""
        return [{"name": n, "kind": self.holds[n][0], "value": self.holds[n][1]} for n in self.names if self.holds.get(n)]

    @property
    def players(self):
        """How many screens there are of this shot, or 0 for somebody who plays alone."""
        return sum(1 for v in self.views if v.get("player")) if len(self.list) > 1 else 0

    def finish(self):
        self.stop()
        self.state = "done"

    def stop(self):
        self.clock.release()
        for lens in self.lenses.values():
            lens.remove()
        self.lenses = {}
        self.state = "stopped"

    def forget(self):
        """Lets go of everything in the games. Unreal can't end a game while something still holds on to it."""
        self.stop()
        self.list, self.watch, self.effect, self.where, self.center = [], None, None, None, None
        self.clock.list = []
        self.views = [{k: v[k] for k in ("id", "name", "from")} for v in self.views]


__all__ = ["Catch", "Watch", "describe", "worlds", "forward"]
