"""What a script gets to know about what an animation sets off on its way: effects, sounds, hit windows, footsteps."""
import unreal

from review_window import editor as E


def notifies(bench, folder, say, small):
    lib = unreal.AnimationLibrary
    path = bench.samples["animation"]["asset"]
    say("  the library: %s" % " ".join(n for n in dir(lib) if "notif" in n or "montage" in n or "section" in n or "marker" in n or "curve" in n))
    for name in ("AnimNotifyEvent", "AnimNotify", "AnimNotifyState", "AnimNotify_PlayNiagaraEffect", "AnimNotify_PlayParticleEffect", "AnimNotify_PlaySound", "AnimNotifyState_TimedNiagaraEffect", "AnimNotifyState_TimedNiagaraEffectAdvanced", "AnimNotifyState_Trail", "AnimMontage", "AnimNotifyLibrary", "AssetTagsSubsystem"):
        it = getattr(unreal, name, None)
        say("  %s: %s" % (name, " ".join(n for n in dir(it) if not n.startswith("_"))[:1500] if it else "isn't there"))
        if it and name != "AssetTagsSubsystem":
            doc = (it.__doc__ or "").split("Editor Properties", 1)[-1]
            say("    of its own: %s" % " ".join(x.strip().split(":")[0].replace("- ", "") for x in doc.splitlines() if x.strip().startswith("- ``"))[:900])
    yield
    asset = unreal.EditorAssetLibrary.duplicate_asset(path, "/Game/Notifies/A_Walk")
    say("  a copy: %s, %.3f s" % (asset, asset.get_play_length()))
    E.quiet(lib.add_animation_notify_track, asset, "Review", unreal.LinearColor(1, 0, 0, 1))
    say("  tracks: %s" % E.quiet(lib.get_animation_notify_track_names, asset))
    made = {}
    for name, when, more in (("AnimNotify_PlayNiagaraEffect", 0.3, {"template": unreal.load_asset(bench.samples["effect"]["asset"]), "socket_name": "hand_r", "attached": True}),
                             ("AnimNotify_PlaySound", 0.5, {"sound": unreal.load_asset("/Engine/EditorSounds/Notifications/CompileSuccess"), "socket_name": "foot_l"})):
        try:
            one = made[name] = lib.add_animation_notify_event(asset, "Review", when, getattr(unreal, name))
            say("  %s added: %s" % (name, one))
            for k, v in more.items():
                try:
                    one.set_editor_property(k, v)
                    say("    %s = %s" % (k, one.get_editor_property(k)))
                except Exception as error:
                    say("    %s NO %s" % (k, str(error)[:160]))
        except Exception as error:
            say("  %s NO %s" % (name, str(error)[:300]))
    try:
        made["state"] = lib.add_animation_notify_state_event(asset, "Review", 0.2, 0.4, unreal.AnimNotifyState_TimedNiagaraEffect)
        say("  a state: %s" % made["state"])
    except Exception as error:
        say("  a state NO %s" % str(error)[:300])
    yield
    for event in E.quiet(lib.get_animation_notify_events, asset) or []:
        say("  an event: %s" % str(event)[:200])
        for k in ("notify_name", "notify", "notify_state_class", "duration", "trigger_time_offset", "link_value", "display_time", "trigger_time", "montage_tick_type", "notify_trigger_chance", "track_index", "linked_montage", "trigger_on_dedicated_server", "notify_color"):
            try:
                say("    %s: %s" % (k, str(event.get_editor_property(k))[:200]))
            except Exception as error:
                say("    %s NO %s" % (k, str(error)[:120].replace("\n", " ")))
        for f in ("get_anim_notify_event_trigger_time", "get_anim_notify_event_duration"):
            if hasattr(lib, f):
                try:
                    say("    %s: %s" % (f, getattr(lib, f)(event)))
                except Exception as error:
                    say("    %s NO %s" % (f, str(error)[:120]))
        it = E.quiet(event.get_editor_property, "notify") or E.quiet(event.get_editor_property, "notify_state_class")
        if it:
            say("    it is called %s, %s; %s" % (E.quiet(getattr(it, "get_notify_name", lambda: None)), it.get_class().get_name(), " ".join("%s=%s" % (k, E.quiet(it.get_editor_property, k)) for k in ("template", "location_offset", "rotation_offset", "scale", "absolute_scale", "attached", "socket_name", "sound", "volume_multiplier", "pitch_multiplier", "follow"))[:600]))
    for event in list(E.quiet(lib.get_animation_notify_events, asset) or [])[:1]:
        for how in ("trigger_time_offset", "link_value"):
            try:
                event.set_editor_property(how, 0.11)
                say("  moved by %s: %s" % (how, lib.get_anim_notify_event_trigger_time(event)))
                say("    and in the asset: %s" % [lib.get_anim_notify_event_trigger_time(x) for x in lib.get_animation_notify_events(asset)])
            except Exception as error:
                say("  moved by %s NO %s" % (how, str(error)[:160]))
    try:
        asset.modify()
        before = asset.get_editor_property("notifies")
        say("  as a property: %s" % str(before)[:300])
    except Exception as error:
        say("  as a property NO %s" % str(error)[:200])
    # does the editor set them off by itself when the pose is put on a frame?
    actor = E.subsystem("EditorActorSubsystem").spawn_actor_from_class(unreal.SkeletalMeshActor, unreal.Vector(0, 0, 0))
    try:
        part = actor.skeletal_mesh_component
        mesh = bench.samples.get("mesh") or next((a for a in [E.quiet(asset.get_editor_property, "skeleton")] if a), None)
        say("  its skeleton: %s; the preview model: %s" % (mesh, E.quiet(lambda: mesh.get_editor_property("preview_skeletal_mesh"))))
        say("  the part: %s" % " ".join(n for n in dir(part) if "notif" in n or "socket" in n or "bone" in n)[:900])
    finally:
        E.quiet(E.subsystem("EditorActorSubsystem").destroy_actor, actor)
    # which animations that Unreal brings along have any
    found = []
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    for cls in ("AnimSequence", "AnimMontage", "AnimComposite"):
        for data in registry.get_assets_by_class(unreal.TopLevelAssetPath("/Script/Engine", cls), True) or []:
            a = E.quiet(data.get_asset)
            n = E.quiet(lib.get_animation_notify_events, a) or []
            found.append((cls, len(n), str(data.package_name)))
        yield
    say("  there are %d; with some: %s" % (len(found), [x for x in found if x[1]][:12]))
    say("  montages: %s" % [x[2] for x in found if x[0] == "AnimMontage"][:8])
    tags = E.subsystem("AssetTagsSubsystem")
    if tags:
        try:
            say("  a collection: %s" % tags.create_collection("ReviewWaiting", unreal.CollectionScriptingShareType.LOCAL))
            say("    with an asset in it: %s, %s" % (tags.add_asset_to_collection("ReviewWaiting", unreal.SoftObjectPath(path + "." + path.rsplit("/", 1)[-1])), tags.get_assets_in_collection("ReviewWaiting")))
            say("    gone: %s" % tags.destroy_collection("ReviewWaiting"))
        except Exception as error:
            say("  a collection NO %s" % str(error)[:300])
