"""What a script gets to know about what an animation sets off on its way: effects, sounds, hit windows, footsteps."""
import unreal

from review_window import editor as E


def notifies(bench, folder, say, small):
    lib = unreal.AnimationLibrary
    path = bench.samples["animation"]["asset"]
    for f in ("add_animation_notify_event_from_source", "add_animation_notify_event_object", "add_animation_notify_state_event_object", "remove_animation_notify_events_by_track", "remove_animation_notify_events_by_name", "get_animation_notify_events_for_track", "copy_anim_notifies_from_sequence", "get_animation_sync_markers"):
        say("  %s: %s" % (f, " ".join((getattr(getattr(lib, f, None), "__doc__", None) or "isn't there").split())[:420]))
    asset = unreal.EditorAssetLibrary.duplicate_asset(path, "/Game/Notifies/A_Walk")
    lib.add_animation_notify_track(asset, "Review", unreal.LinearColor(1, 0, 0, 1))
    one = lib.add_animation_notify_event(asset, "Review", 0.3, unreal.AnimNotify_PlayNiagaraEffect)
    one.set_editor_property("template", unreal.load_asset(bench.samples["effect"]["asset"]))
    one.set_editor_property("socket_name", "hand_r")
    lib.add_animation_notify_event(asset, "Review", 0.5, unreal.AnimNotify_PlaySound).set_editor_property("sound", unreal.load_asset("/Engine/EditorSounds/Notifications/CompileSuccess"))
    lib.add_animation_notify_state_event(asset, "Review", 0.2, 0.4, unreal.AnimNotifyState_TimedNiagaraEffect).set_editor_property("template", unreal.load_asset(bench.samples["effect"]["asset"]))
    unreal.EditorAssetLibrary.save_loaded_asset(asset, False)
    yield

    def seen(what):
        say("  %s: %s" % (what, [(str(e.get_editor_property("notify_name")), round(lib.get_anim_notify_event_trigger_time(e), 3), round(lib.get_anim_notify_event_duration(e), 3), str((e.get_editor_property("notify") or e.get_editor_property("notify_state_class")).get_notify_name()),
                                    (e.get_editor_property("notify") or e.get_editor_property("notify_state_class")).get_name()) for e in lib.get_animation_notify_events(asset)]))
    seen("as it was made")
    # one of them comes later: taken out of its track and put back at another time
    try:
        with unreal.ScopedEditorTransaction("Review: another time") as t:
            asset.modify()
            events = [(e, lib.get_anim_notify_event_trigger_time(e), lib.get_anim_notify_event_duration(e)) for e in lib.get_animation_notify_events_for_track(asset, "Review")]
            say("    removed: %s" % lib.remove_animation_notify_events_by_track(asset, "Review"))
            seen("    without them")
            for e, when, long in events:
                made = lib.add_animation_notify_event_from_source(asset, e, when + (0.25 if "Niagara" in str(e.get_editor_property("notify_name")) and not long else 0.0), long, "Review")
                say("    put back: %s" % made)
        seen("  another time")
        say("    unsaved now: %s" % [str(p.get_name()) for p in unreal.EditorLoadingAndSavingUtils.get_dirty_content_packages()])
        undone = unreal.SystemLibrary.execute_console_command(None, "TRANSACTION UNDO")
        seen("  after an undo")
    except Exception as error:
        say("    NO %s" % str(error)[:400])
    yield
    tags = E.quiet(unreal.get_engine_subsystem, unreal.AssetTagsSubsystem)
    say("  collections: %s" % tags)
    if tags:
        try:
            share = unreal.CollectionScriptingShareType.LOCAL
            say("  a collection: %s" % tags.create_collection("ReviewWaiting", share))
            say("    with an asset in it: %s, %s" % (tags.add_asset_to_collection("ReviewWaiting", unreal.SoftObjectPath(path + "." + path.rsplit("/", 1)[-1])), [str(x.package_name) for x in tags.get_assets_in_collection("ReviewWaiting")]))
            say("    unsaved by that: %s" % [str(p.get_name()) for p in unreal.EditorLoadingAndSavingUtils.get_dirty_content_packages()])
            say("    gone: %s" % tags.destroy_collection("ReviewWaiting"))
        except Exception as error:
            say("  a collection NO %s" % str(error)[:300])


def poses(bench, folder, say, small):
    """Where a hand or a foot is on each frame: from the pose that stands in the level, and from the animation itself."""
    from review_window import things
    path = bench.samples["animation"]["asset"]
    ext = getattr(unreal, "AnimPoseExtensions", None)
    say("  poses: %s" % (" ".join(n for n in dir(ext) if not n.startswith("_")) if ext else "no AnimPoseExtensions"))
    say("  how to ask: %s" % " ".join((getattr(unreal, "AnimPoseEvaluationOptions").__doc__ or "").split("Editor Properties")[-1].split())[:900])
    thing = things.Animation(path, [0.0, 0.0, 0.0], [0.0, 30.0, 0.0], {})
    try:
        thing.spawn()
        body = thing.body
        names = [str(n) for n in body.get_all_socket_names()]
        say("  sockets and bones: %d, %s" % (len(names), names[:80]))
        bones = [n for n in names if n.lower() in ("hand_r", "foot_l", "ball_l", "head", "pelvis")][:3] or names[-3:]
        frames, fps = thing.length()
        for f in (0, 5, 12, 5):
            thing.go(f, fps, {}, {})
            at_once = [body.get_socket_location(b).to_tuple() for b in bones]
            for _ in range(4):
                yield
            later = [body.get_socket_location(b).to_tuple() for b in bones]
            say("  frame %d, in the level: at once %s, later %s" % (f, [[round(x, 1) for x in t] for t in at_once], [[round(x, 1) for x in t] for t in later]))
            if ext:
                try:
                    how = unreal.AnimPoseEvaluationOptions()
                    pose = ext.get_anim_pose_at_time(thing.asset, f / float(fps), how)
                    for b, seen in zip(bones, later):
                        inside = ext.get_bone_pose(pose, b, unreal.AnimPoseSpaces.WORLD)
                        out = inside.multiply(body.get_world_transform()) if hasattr(inside, "multiply") else unreal.MathLibrary.compose_transforms(inside, body.get_world_transform())
                        turned = body.get_socket_rotation(b)
                        say("    %s from the animation: %s, turned %s; in the level turned %s" % (b, [round(x, 1) for x in out.translation.to_tuple()], [round(x, 1) for x in out.rotation.rotator().to_tuple()], [round(x, 1) for x in turned.to_tuple()]))
                except Exception as error:
                    say("    from the animation NO %s" % str(error)[:300])
    finally:
        E.quiet(thing.remove)
    # a montage: its sections, and a pose of it
    try:
        factory = unreal.AnimMontageFactory()
        say("  a maker of montages: %s" % " ".join(n for n in dir(factory) if not n.startswith("_"))[:600])
        factory.set_editor_property("source_animation", unreal.load_asset(path))
        montage = unreal.AssetToolsHelpers.get_asset_tools().create_asset("AM_Walk", "/Game/Notifies", unreal.AnimMontage, factory)
        say("  a montage: %s, %.3f s, sections %s" % (montage, montage.get_play_length(), [(str(montage.get_section_name(i)), montage.get_section_start_and_end_time(i) if hasattr(montage, "get_section_start_and_end_time") else None) for i in range(montage.get_num_sections())]))
        if ext:
            pose = ext.get_anim_pose_at_time(montage, 0.2, unreal.AnimPoseEvaluationOptions())
            say("    a pose of it: %s" % ext.get_bone_pose(pose, bones[0], unreal.AnimPoseSpaces.WORLD))
    except Exception as error:
        say("  a montage NO %s" % str(error)[:300])
