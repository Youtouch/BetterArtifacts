# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What an animation sets off on its way: effects on a hand or on the ground, sounds, hit windows, footsteps.

Unreal keeps them on the animation as notifies, and sets them off while it plays. A review stands still on a frame, where Unreal sets
off nothing. So the effects are put into the level here, each as old as it is on that frame and where its bone was, and everything else is
a mark on the timeline.
"""
import unreal

from .editor import Effect, quiet, rotator, subsystem, vector

MOST = 12  # effects of one animation that are put into the level
NAME = "Moment."  # what the names of their values start with


def _get(thing, name, otherwise=None):
    got = quiet(thing.get_editor_property, name) if thing else None
    return otherwise if got is None else got


class Event:
    """One notify: when, how long, and what it does. whole: it is the asset's own, and not of an animation inside a montage."""

    def __init__(self, event, at, whole):
        lib = unreal.AnimationLibrary
        self.event, self.whole, self.at = event, whole, at
        self.long = float(quiet(lib.get_anim_notify_event_duration, event) or 0.0)
        self.does = _get(event, "notify") or _get(event, "notify_state_class")
        self.label = " ".join(str(quiet(self.does.get_notify_name) if self.does else None or "").split()) or " ".join(str(_get(event, "notify_name", "")).split()) or "Notify"
        effect = _get(self.does, "template")
        self.effect = str(effect.get_path_name()) if isinstance(effect, unreal.NiagaraSystem) else None
        self.sound = bool(_get(self.does, "sound"))
        self.socket = str(_get(self.does, "socket_name", "None"))
        self.follows = bool(_get(self.does, "attached", self.long > 0))  # one that lasts always follows
        self.name = None


def parts_of(asset):
    """[(animation, when it starts, from which second of it, until which, how fast)]: what is in a montage, slot by slot."""
    out = []
    for track in _get(asset, "slot_anim_tracks") or [] if isinstance(asset, unreal.AnimMontage) else []:
        for part in _get(_get(track, "anim_track"), "anim_segments") or []:
            inside, rate = _get(part, "anim_reference"), float(_get(part, "anim_play_rate", 1.0))
            if inside and rate > 0:
                out.append((inside, float(_get(part, "start_pos", 0.0)), float(_get(part, "anim_start_time", 0.0)), float(_get(part, "anim_end_time", 0.0)), rate))
    return out


def pose_of(asset, seconds, mesh):
    """The bones at this moment of it, or None. Only an animation itself can be asked: with a montage, Unreal 5.8 crashes."""
    if isinstance(asset, unreal.AnimMontage):
        there = [x for x in parts_of(asset) if isinstance(x[0], unreal.AnimSequence) and x[1] <= seconds + 1e-4]
        inside, start, first, last, rate = there[-1] if there else (None, 0.0, 0.0, 0.0, 1.0)
        return pose_of(inside, min(last, first + (seconds - start) * rate), mesh) if inside else None
    if not isinstance(asset, unreal.AnimSequence):
        return None
    how = unreal.AnimPoseEvaluationOptions()
    quiet(how.set_editor_property, "optional_skeletal_mesh", mesh)
    return quiet(unreal.AnimPoseExtensions.get_anim_pose_at_time, asset, max(0.0, min(asset.get_play_length(), seconds)), how)


def events_of(asset):
    """Everything that it sets off, by time. In a montage also what the animations inside it do."""
    lib = getattr(unreal, "AnimationLibrary", None)
    own = lambda a: [(e, float(quiet(lib.get_anim_notify_event_trigger_time, e) or 0.0)) for e in quiet(lib.get_animation_notify_events, a) or []] if lib else []
    out = [Event(e, at, True) for e, at in own(asset)]
    for inside, start, first, last, rate in parts_of(asset):
        for e, at in own(inside):
            if first <= at <= last:
                out.append(Event(e, start + (at - first) / rate, False))
    out.sort(key=lambda x: (x.at, x.label))
    used = {}
    for x in out:
        plain = "".join(c if c.isalnum() or c in "_-. " else " " for c in x.label)
        plain = " ".join(plain.replace(".", " ").split())[:60] or "Notify"
        used[plain.lower()] = n = used.get(plain.lower(), 0) + 1
        x.name = NAME + plain + (" %d" % n if n > 1 else "")
    return out


class Fired(Effect):
    """An effect that an animation sets off: it starts on a frame, and may stay on its bone from then on."""

    def __init__(self, event, where, seed):
        Effect.__init__(self, event.effect.split(".")[0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], seed)
        self.event, self.where, self.first = event, where, 0

    def place(self, actor, frame, fps):
        at = self.where(self.event, self.first + frame if self.event.follows else self.first)
        actor.set_actor_transform(at, False, True)

    def on_frame(self, frame, fps, first, values=None):
        """frame, first: of the animation. Before it comes there is nothing of it."""
        if first != self.first:
            self.first, self.far = first, None  # it starts somewhere else now
        if frame < first:
            return self.show(False)
        if not self.on:
            self.show(True)
        last = int(round(self.event.long * fps)) if self.event.long else None
        follow = {"follows": True} if self.event.follows else None  # then it is put in its place again on each frame
        if last is not None and frame - first > last:
            if _get(self.event.does, "destroy_at_end"):
                return self.show(False)
            if self.far is None or self.far <= last:
                self.go(last, fps, {}, {}, follow)
                for c in self.parts:
                    quiet(c.deactivate)  # it makes nothing new, and what there is lives on
        self.go(frame - first, fps, {}, {}, follow)


def hear(event, noises):
    """Its sound, once, as loud as the notify has it. noises: the ones that play, to be stopped with the review."""
    does, world = event.does, subsystem("UnrealEditorSubsystem").get_editor_world()
    part = quiet(unreal.GameplayStatics.create_sound2d, world, _get(does, "sound"), float(_get(does, "volume_multiplier", 1.0)), float(_get(does, "pitch_multiplier", 1.0)), 0.0, None, False, True)
    if part:  # None without a sound device
        quiet(part.set_ui_sound, True)  # it plays while no game runs
        quiet(part.play, 0.0)
        noises[:] = noises[-15:] + [part]


def transform_of(event, pose, body):
    """Where the effect is, in the level, with the bones as they are in this pose of the animation."""
    lib = unreal.MathLibrary
    world, socket = body.get_world_transform(), event.socket
    bone = str(quiet(body.get_socket_bone_name, socket) or "None") if socket != "None" else "None"
    at = world
    if bone != "None" and not pose:
        at = body.get_socket_transform(socket)  # as it stands now
    elif bone != "None":
        at = lib.compose_transforms(unreal.AnimPoseExtensions.get_bone_pose(pose, bone, unreal.AnimPoseSpaces.WORLD), world)
        if bone.lower() != socket.lower():  # a socket sits somewhere on its bone
            at = lib.compose_transforms(body.get_socket_transform(socket, unreal.RelativeTransformSpace.RTS_PARENT_BONE_SPACE), at)
    offset = unreal.Transform(_get(event.does, "location_offset", vector([0, 0, 0])), _get(event.does, "rotation_offset", rotator(0, 0, 0)), vector([1, 1, 1]))
    at = lib.compose_transforms(offset, at)
    size = _get(event.does, "scale", vector([1, 1, 1]))
    if event.follows and not _get(event.does, "absolute_scale", False):
        size = vector([a * b for a, b in zip(size.to_tuple(), at.scale3d.to_tuple())])
    return unreal.Transform(at.translation, at.rotation.rotator(), size)


SPARE = "Review window"  # a track that is there for a moment
SAME = ("notify_trigger_chance", "trigger_weight_threshold", "montage_tick_type", "notify_filter_type", "notify_filter_lod", "trigger_on_dedicated_server", "trigger_on_follower", "can_be_filtered_via_request")


def move(asset, when):
    """{ one of its events: seconds }: it comes at another time. Unreal lets a script take notifies out and put them back, not move one. So
    each track that has one is made again, with everything else in it where it was. One that lasts comes back without what was set beside it,
    like its chance, so a track with such a one is left alone. Returns the names of those that did not get in."""
    lib, left = unreal.AnimationLibrary, [x.name for x in when if not x.does]
    does = lambda e: _get(e, "notify") or _get(e, "notify_state_class")
    path = lambda e: str(does(e).get_path_name()) if does(e) else ""
    beside = lambda e: [str(_get(e, k)) for k in SAME]
    usual = beside(unreal.AnimNotifyEvent())
    found = set()
    to = {str(x.does.get_path_name()): (x.name, t) for x, t in when.items() if x.does}
    tracks = lambda: [str(n) for n in quiet(lib.get_animation_notify_track_names, asset) or []]
    if to and not any(quiet(lib.get_animation_notify_events_for_track, asset, t) for t in tracks()):  # after an undo Unreal knows them by time and not by track, until a track changes
        quiet(asset.modify)
        quiet(lib.add_animation_notify_track, asset, SPARE)
        quiet(lib.remove_animation_notify_track, asset, SPARE)
    for track in tracks():
        there = [(e, float(lib.get_anim_notify_event_trigger_time(e)), float(lib.get_anim_notify_event_duration(e))) for e in quiet(lib.get_animation_notify_events_for_track, asset, track) or []]
        mine = [to[path(e)][0] for e, _, _ in there if path(e) in to]
        found.update(mine)
        if not mine:
            continue
        if any(not does(e) or _get(e, "notify_state_class") and beside(e) != usual for e, _, _ in there):
            left += mine
            continue
        quiet(asset.modify)
        lib.remove_animation_notify_events_by_track(asset, track)
        for e, at, long in there:
            at = min(to[path(e)][1] if path(e) in to else at, max(0.0, asset.get_play_length() - long))
            if _get(e, "notify_state_class"):
                lib.add_animation_notify_state_event_object(asset, at, long, does(e), track)
            else:
                lib.add_animation_notify_event_from_source(asset, at, e, track)
    return left + [name for name, _ in to.values() if name not in found]
