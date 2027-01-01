# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""For whoever changes how pictures are taken: how far apart pictures of one moment and of others are in a real Unreal, how long they
take, and small ones of our own test scene as text (lines that start with PIC), since nothing else leaves the machine."""
import base64
import json
import os
import re
import time
import zlib

import unreal

from review_kit_core import pictures, setup as S
from review_window import editor as E
from review_window.stage import Stage

SMALL = (640, 360)  # as the contract asks for them


def look(bench, folder, say, only):
    lib = unreal.SystemLibrary
    world = E.any_world()
    t = lambda: lib.get_game_time_in_seconds(world)
    level = E.subsystem("LevelEditorSubsystem")
    say("viewports: %s, active %s, time %.3f" % (E.quiet(level.get_viewport_config_keys), E.quiet(level.get_active_viewport_config_key), t()))
    for _ in range(20):
        yield
    say("20 turns later, time %.3f" % t())
    count = [0]

    def shot(stage, camera, frame, values, note, wait=3, show=False):
        stage.go(frame, values, None if stage.setup["source"] != "screen" else {"animation": "", "behind": "dark"}, None)
        for _ in range(wait):
            yield
        count[0] += 1
        file = os.path.join(folder, "look-%d.png" % count[0])
        began = time.monotonic()
        stage.picture(camera, file, SMALL)
        while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0) and time.monotonic() - began < 90:
            yield
        if not os.path.exists(file):
            say("  %s: no picture" % note)
            return None
        with open(file, "rb") as f:
            raw = f.read()
        say("  %s: %.1f s, %08x, brightness %.2f, %d bytes, time %.3f" % (note, time.monotonic() - began, zlib.crc32(raw), pictures.brightness(raw) or -1, len(raw), t()))
        if show and stage.setup["source"] != "animation":  # that one shows a character of Epic's
            say("PIC %s %s" % (note.replace(" ", "-"), base64.b64encode(raw).decode()))
        return raw

    if "still" in only:  # as Unreal does by itself over a remote desktop, and many a person to spare the computer
        level.editor_set_viewport_realtime(False)
        for _ in range(5):
            yield
        was = t()
        for _ in range(20):
            yield
        say("the viewport is kept still: 20 turns take the level %.3f s on" % (t() - was))
    if "contract" in only:
        return (yield from some(bench, folder, say, only))
    if "late" in only:
        return (yield from late(bench, folder, say))
    if "shapes" in only:
        return (yield from shapes(folder, say))
    if "tune" in only:
        import tune
        return (yield from tune.steps(dict(bench.samples, folder=folder), say))
    if "leave" in only:
        return (yield from leave(bench, say, only))
    if "cost" in only:
        import cost
        return (yield from (cost.modes if "modes" in only else cost.staged if "staged" in only else cost.quality if "quality" in only else cost.steps)(bench, folder, say, SMALL))
    if "jpg" in only:
        return (yield from jpg(folder, say))
    if "peer" in only:
        import peer
        return (yield from peer.steps(bench, say, the_engine()))
    if "chips" in only:
        return (yield from chips(bench, folder, say))
    if "reel" in only:
        return (yield from reel(bench, say, shot))
    if "twin" in only:
        return (yield from twin(bench, folder, say, shot))
    if "again" in only:
        return (yield from again(bench, folder, say, shot))
    if "crowd" in only:
        return (yield from crowd(bench, say))
    if "heavy" in only:
        return (yield from heavy(bench, say))
    if "tabs" in only:
        import tabs
        return (yield from tabs.steps(say))
    if "concert" in only:
        import concert
        say("  there is: %s" % [n for n in dir(unreal) if "MultiUser" in n])
        return (yield from concert.ada(bench, say, the_engine()))
    if "through" in only:
        return (yield from through(bench, say))
    if "lost" in only:
        import lost
        return (yield from lost.before(bench, say, the_engine()))
    if "day" in only:
        import day
        return (yield from day.steps(bench, say, the_engine()))
    if "git" in only:
        import store
        return (yield from store.steps(bench, say, the_engine()))
    if "batch" in only:
        import batch
        return (yield from batch.steps(bench, say, the_engine()))
    if "pair" in only or "guest" in only:
        import pair
        return (yield from (pair.host(bench, say, the_engine(), "link" in only) if "pair" in only else pair.guest(bench, say, the_engine())))
    if "person" in only:
        import person
        return (yield from person.steps(bench, say, the_engine(), "locked" in only))
    if "speed" in only:
        return (yield from speed(bench, say))
    if "settle" in only:
        return (yield from settle(bench, folder, say))
    if "differs" in only:
        return (yield from differs(bench, say))
    if "extend" in only:
        return (yield from extended(folder, say))
    if "structs" in only:
        return (yield from structs(folder, say))
    if "sweep" in only:
        return (yield from sweep(bench, folder, say, "events" in only))
    if "along" in only:
        return (yield from along(bench, say))
    if "guard" in only:
        return (yield from guarded(bench, say))
    if "dice" in only:
        return (yield from dice(bench, folder, say, shot))
    if "earlier" in only:
        return (yield from earlier(bench, folder, say))
    if "game" in only:
        yield from fired(bench, say)
    for source in only:
        if source == "game":
            continue
        x = bench.samples.get(source)
        if not x:
            say("%s: no sample" % source)
            continue
        s = S.new_setup(source, x["asset"], "look")
        s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        try:
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            found = [S.clean_value(v) for v in stage.values(None, folder)]
            s["values"] = found
            cams = stage.cameras() or [{"id": "view", "name": "View", "from": "the person", "on": True, "view": E.viewport_view()}]
            s["cameras"] = cams
            stage.know(s)
            today, cam = {v["name"]: v["value"] for v in found}, [c["id"] for c in cams if c["on"]][0]
            stage.look(cam)  # as somebody who looks through a camera, and lets it go again
            stage.look(None)
            say("%s: %d frames, at %s, cameras %s" % (source, s["frames"], s["at"], [(c["id"], c.get("view")) for c in cams[:2]]))
            if source == "screen":
                p = stage.source.panel
                for k in ("tick_when_offscreen", "manually_redraw", "draw_size", "space", "visible", "redraw_time"):
                    say("  %s %s" % (k, E.quiet(p.get_editor_property, k)))
                say("  target %s, widget %s, enabled %s, visible %s" % (E.quiet(p.get_render_target), E.quiet(p.get_user_widget_object), E.quiet(p.is_component_tick_enabled), E.quiet(p.is_visible)))
            a = yield from shot(stage, cam, 6, today, source + " first", show=True)
            if source == "screen":
                p = stage.source.panel
                t_ = E.quiet(p.get_render_target)
                say("  target after %s" % t_)
                for how in (lambda: unreal.ImageWriteBlueprintLibrary.export_to_disk(t_, os.path.join(folder, "a.png"), unreal.ImageWriteOptions(format=unreal.DesiredImageFormat.PNG, overwrite_file=True, async_=False)),
                            lambda: unreal.RenderingLibrary.export_render_target(world, t_, folder, "b.png"),
                            lambda: [t_.get_editor_property(x) for x in ("size_x", "size_y", "render_target_format")]):
                    try:
                        say("  export: %s; %s" % (how(), {x: os.path.getsize(os.path.join(folder, x)) for x in ("a.png", "b.png") if os.path.exists(os.path.join(folder, x))}))
                    except Exception as error:
                        say("  export: %s" % str(error)[:200])
                p.set_editor_property("manually_redraw", False)
                for _ in range(30):
                    yield
                say("  target when it draws by itself %s" % E.quiet(p.get_render_target))
                c = yield from shot(stage, cam, 6, today, source + " by itself", show=True)
                continue
            b = yield from shot(stage, cam, 6, today, source + " again")
            E.quiet(unreal.AutomationLibrary.finish_loading_before_screenshot)
            c = yield from shot(stage, cam, 6, today, source + " after loading", show=True)
            d = yield from shot(stage, cam, 6, today, source + " after loading again")
            e = yield from shot(stage, cam, 6, today, source + " after 20 turns", 20)
            f = yield from shot(stage, cam, 0, today, source + " frame 0", show=True)
            g = yield from shot(stage, cam, 6, today, source + " back at 6")
            h = yield from shot(stage, cam, min(30, s["frames"] - 1), today, source + " frame 30", show=True)
            apart = lambda x, y: "%.3f/%.3f" % pictures.apart(x, y) if x and y else "-"
            say("%s: first-again %s, again-loaded %s, loaded twice %s, 20 turns %s, 6-0 %s, back %s, 6-30 %s" % (source, apart(a, b), apart(b, c), apart(c, d), apart(d, e), apart(e, f), apart(e, g), apart(g, h)))
            if source == "animation":
                part = stage.source.actors[0].skeletal_mesh_component
                for n in (0, 6, 30):
                    stage.go(n, today, None, None)
                    for _ in range(3):
                        yield
                    say("  frame %d: position %s, hand %s" % (n, E.quiet(part.get_position), E.quiet(part.get_socket_location, "hand_r")))
        except Exception as error:
            say("%s: %s: %s" % (source, type(error).__name__, str(error)[:300]))
        finally:
            E.quiet(stage.close)


def late(bench, folder, say):
    """An effect that was made a moment ago doesn't start in 5.8 until its own editor was open once. Does the review see to that?"""
    system = E.load(bench.samples["effect"]["asset"])
    actor = E.put_in_level(system, [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
    c = actor.get_components_by_class(unreal.NiagaraComponent)[0]
    end = time.monotonic() + 4
    while time.monotonic() < end:
        yield
    say("  by itself, after 4 s: %s" % ("on" if c.is_active() else "off"))
    E.destroy(actor)
    yield from some(bench, folder, say, ["effect", "game"])
    say("  unsaved after it: %s, its editor was opened for: %s" % (sorted(E.unsaved()), sorted(E._woken)))


def shapes(folder, say):
    """Projects that are built in other ways than our samples: values in structs and lists, in structs made in the editor, inherited ones, tables of such
    structs, names in other alphabets, and a level that is loaded in parts. Each is made here, opened, tried, put back and written."""
    import bench as B
    from review_kit_core import team
    lib, B.AT = unreal.BlueprintEditorLibrary, "/Game/Shapes"
    made, had = [], E.unsaved()

    def make(name, do):
        try:
            made.append((name, do()))
        except Exception as error:
            say("  %s: can't be made here: %s: %s" % (name, type(error).__name__, " ".join(str(error).split())[:260]))

    def kept(kind, name, type_, value):
        if not lib.add_member_variable(kind, name, type_):
            raise RuntimeError("no variable %s" % name)
        lib.set_blueprint_variable_instance_editable(kind, name, True)
        lib.compile_blueprint(kind)
        if value is not None:
            unreal.get_default_object(lib.generated_class(kind)).set_editor_property(name, value)

    def of_kind(name, kind):
        factory = unreal.DataAssetFactory()
        factory.set_editor_property("data_asset_class", lib.generated_class(kind))
        return unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, B.AT, None, factory)
    number = lib.get_basic_type_by_name("real")

    def engine_structs():
        kind = B.new("BP_Tuning", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.PrimaryDataAsset)
        kept(kind, "Kick", lib.get_struct_type(unreal.Vector.static_struct()), unreal.Vector(1, 2, 3))
        kept(kind, "Falloff", lib.get_array_type(number), [24.0, 18.0, 9.0])
        kept(kind, "Tint", lib.get_struct_type(unreal.LinearColor.static_struct()), unreal.LinearColor(1, 0.5, 0, 1))
        kept(kind, "ByName", lib.get_map_type(lib.get_basic_type_by_name("name"), number), {"Head": 2.0, "Leg": 0.5})
        kept(kind, "Loud", lib.get_basic_type_by_name("bool"), True)
        kept(kind, "Rounds", lib.get_basic_type_by_name("int"), 30)
        kept(kind, "Größe", number, 1.5)
        B.save(kind)
        return B.save(of_kind("DA_Tuning", kind))
    make("a data asset with structs, a list and a map", engine_structs)

    def own_struct():
        struct = B.new("S_Row", unreal.UserDefinedStruct, unreal.StructureFactory())
        B.save(struct)
        kind = B.new("BP_Squad", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.PrimaryDataAsset)
        kept(kind, "Row", lib.get_struct_type(struct), None)
        B.save(kind)
        return B.save(of_kind("DA_Squad", kind))
    make("a data asset with a struct made in the editor", own_struct)

    def own_table():
        factory = unreal.DataTableFactory()
        factory.set_editor_property("struct", E.load(B.AT + "/S_Row"))
        table = B.new("DT_Rows", unreal.DataTable, factory)
        rows = json.loads(unreal.DataTableFunctionLibrary.export_data_table_to_json_string(table) or "[]")
        field = next(iter(E.quiet(unreal.DataTableFunctionLibrary.get_data_table_column_names, table) or ["MemberVar_0"]))
        unreal.DataTableFunctionLibrary.fill_data_table_from_json_string(table, json.dumps([{"Name": n, str(field): False} for n in ("One", "Two")]))
        say("  the table had %s, its columns are %s" % (rows, [str(x) for x in E.quiet(unreal.DataTableFunctionLibrary.get_data_table_column_names, table) or []]))
        return B.save(table)
    make("a table of a struct made in the editor", own_table)

    def inside():
        """What Unreal's Python says of such a struct, since its reference doesn't."""
        asset = E.load(B.AT + "/DA_Squad")
        row = asset.get_editor_property("Row")
        say("  the struct is a %s of %s, its text %r, its tuple %r" % (type(row).__name__, [k.__name__ for k in type(row).__mro__][:4], E.quiet(row.export_text), E.quiet(row.to_tuple)))
        say("  its class says %r" % (type(row).__doc__ or "")[:400])
        names = [m for m in __import__("re").findall(r"(\w+)=", E.quiet(row.export_text) or "")] + ["MemberVar_0", "member_var_0"]
        for n in names:
            try:
                was = row.get_editor_property(n)
                row.set_editor_property(n, True)
                asset.set_editor_property("Row", row)
                say("  %s: %r, then %r" % (n, was, asset.get_editor_property("Row").get_editor_property(n)))
                row.set_editor_property(n, was)
                asset.set_editor_property("Row", row)
            except Exception as error:
                say("  %s: %s" % (n, " ".join(str(error).split())[:200]))
        return B.AT + "/S_Row"
    make("the struct itself", inside)

    def heir():
        base = B.new("BP_Base", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.Character)
        kept(base, "Health", number, 100.0)
        B.save(base)
        child = B.new("BP_Child", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=lib.generated_class(base))
        unreal.get_default_object(lib.generated_class(child)).set_editor_property("Health", 60.0)
        return B.save(child)
    make("a Blueprint that comes from another", heir)
    child = E.quiet(E.Picked, (list(unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_package_name(B.AT + "/BP_Child")) or [None])[0])
    say("  its parent: %s" % (child and [str(child.about.get_tag_value(t)) for t in ("ParentClass", "NativeParentClass")]))

    def shot():
        """A rifle's shot that comes from the shot of all weapons: the parent has the part that flies, the child tunes it."""
        base = B.new("BP_Shot", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.Actor)
        subs, sub = unreal.get_engine_subsystem(unreal.SubobjectDataSubsystem), unreal.SubobjectDataBlueprintFunctionLibrary
        root = subs.k2_gather_subobject_data_for_blueprint(base)[0]
        for kind in (unreal.ProjectileMovementComponent, unreal.PointLightComponent):
            subs.add_new_subobject(unreal.AddNewSubobjectParams(parent_handle=root, new_class=kind, blueprint_context=base))
        for h in subs.k2_gather_subobject_data_for_blueprint(base):
            part = sub.get_object_for_blueprint(sub.get_data(h), base)
            if isinstance(part, unreal.ProjectileMovementComponent):
                part.set_editor_property("initial_speed", 3000.0)
        lib.compile_blueprint(base)
        B.save(base)
        child = B.new("BP_Shot_Rifle", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=lib.generated_class(base))
        lib.compile_blueprint(child)
        flies = lambda of: [p for p in (sub.get_object_for_blueprint(sub.get_data(h), of) for h in subs.k2_gather_subobject_data_for_blueprint(of)) if isinstance(p, unreal.ProjectileMovementComponent)]
        speed = lambda of: [(p.get_path_name(), p.get_editor_property("initial_speed")) for p in flies(of)]
        say("  a part that the parent has: %s; the child's: %s" % (speed(base), speed(child)))
        for h in subs.k2_gather_subobject_data_for_blueprint(child):
            d = sub.get_data(h)
            say("    %s inherited %s native %s: %s" % (sub.get_variable_name(d), sub.is_inherited_component(d), sub.is_native_component(d), E.quiet(lambda: sub.get_object_for_blueprint(d, child).get_path_name())))
        for p in flies(child):
            p.set_editor_property("initial_speed", 9000.0)
        say("  set in the child: the parent's %s; the child's %s" % (speed(base), speed(child)))
        lib.compile_blueprint(child)
        put = E.subsystem("EditorActorSubsystem").spawn_actor_from_object
        for of in (base, child):
            actor = put(of, E.vector((0, 0, 0)), E.rotator(0, 0), True)
            say("    one of %s in the level starts at %s" % (of.get_name(), [c.get_editor_property("initial_speed") for c in actor.get_components_by_class(unreal.ProjectileMovementComponent)]))
            E.destroy(actor)
        return B.save(child)
    make("a Blueprint that tunes a part of its parent's", shot)

    def other_letters():
        B.AT = "/Game/Shapes/Prüfung/武器"
        try:
            m = B.new("M_Größe_銃", unreal.Material, unreal.MaterialFactoryNew())
            x = unreal.MaterialEditingLibrary.create_material_expression(m, unreal.MaterialExpressionScalarParameter, -400, 0)
            x.set_editor_property("parameter_name", "Glanz stärke")
            unreal.MaterialEditingLibrary.connect_material_property(x, "", unreal.MaterialProperty.MP_ROUGHNESS)
            unreal.MaterialEditingLibrary.recompile_material(m)
            B.save(m)
            i = B.new("MI_Größe_銃", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
            unreal.MaterialEditingLibrary.set_material_instance_parent(i, m)
            return B.save(i)
        finally:
            B.AT = "/Game/Shapes"
    make("a material with other letters in its name", other_letters)
    for name, asset in made:
        at, stage, what = time.monotonic(), None, "looks"
        try:
            got = the_engine().thing(asset)
            s = S.new_setup(got["source"], got["asset"], got["name"])
            s.update(at=got["at"], turn=got["turn"], **got["more"])
            what, stage = "opens", Stage(s)
            stage.open()
            s.update(stage.settle(True))
            stage.know(s)
            what = "values"
            s["values"] = [S.clean_value(v) for v in stage.values(None, os.path.join(folder, "shapes"))]
            stage.know(s)
            if E.unsaved() - had:
                say("    only looking at it left unsaved: %s" % sorted(E.unsaved() - had))
            say("  %s: %s, %s" % (name, got["source"], {v["name"].rsplit("/", 1)[-1]: v["value"] for v in s["values"][:14]}))
            for v in [v for v in s["values"] if v["kind"] in ("float", "int", "bool", "color")][:9]:
                what, was = "tries %s" % v["name"], v["value"]
                new = {"float": lambda: was + 1, "int": lambda: was + 1, "bool": lambda: not was, "color": lambda: "#336699"}[v["kind"]]()
                stage.go(0, dict({x["name"]: x["value"] for x in s["values"]}, **{v["name"]: new}), {}, None)
                yield
                now = stage.read(v["name"])
                if not S.effect_name(v["name"]) and (not now or (abs(now[1] - new) > 0.01 if v["kind"] in ("float", "int") else now[1] != new)):
                    say("    NO, %s should be %s and is %s" % (v["name"], new, now))
            what = "writes"
            pick = next((v for v in s["values"] if v["kind"] in ("float", "int", "bool")), None)
            wrote = stage.write(None, {pick["name"]: (not pick["value"]) if pick["kind"] == "bool" else pick["value"] + 1}, "Try") if pick else None
            say("    written: %s, left %s; an approval is for %s; %.1f s" % (pick and pick["name"].rsplit("/", 1)[-1], wrote and wrote["left"], sorted(team.files_of(dict(s, asset=asset))), time.monotonic() - at))
            stage.close()
            stage = None
            after = E.property_value(pick["name"]) if pick and not S.effect_name(pick["name"]) else None
            say("    after it closed: %s; unsaved: %s" % (after, sorted(E.unsaved() - had)))
            for a in E.unsaved() - had:
                E.quiet(unreal.EditorAssetLibrary.save_asset, a, False)
            if "_Shot_" in asset:  # what is in its file, and that the parent has its own still
                import review_kit_bridge as rk
                E.quiet(unreal.EditorLoadingAndSavingUtils.reload_packages, [E.load(asset).get_outermost()])
                for x in (asset, asset.replace("_Rifle", "")):
                    say("    %s, read from its file again: %s" % (x, {n: p.get_editor_property("initial_speed") for n, p in rk.added_parts(E.load(x)).items() if isinstance(p, unreal.ProjectileMovementComponent)}))
        except Exception as error:
            say("  %s: NO, %s: %s: %s" % (name, what, type(error).__name__, " ".join(str(error).split())[:300]))
        finally:
            if stage:
                E.quiet(stage.close)
        yield
    what = "makes it"
    try:  # a level that Unreal loads in parts
        level = E.subsystem("LevelEditorSubsystem")
        level.new_level("/Game/Shapes/L_World", True)
        put = E.subsystem("EditorActorSubsystem").spawn_actor_from_object
        for n in range(6):
            put(E.load("/Engine/BasicShapes/Cube"), E.vector((n * 30000, 0, 50)), E.rotator(0, 0)).set_actor_label("Far %d" % n)
        level.save_all_dirty_levels()
        what = "opens"
        there = the_engine().level()
        s = dict(S.new_setup("level", there["asset"], there["name"]), at=[0.0, 0.0, 0.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        stage.open()
        s.update(stage.settle(True))
        s["cameras"] = stage.cameras() or [{"id": "view", "name": "View", "on": True, "from": "here", "view": E.viewport_view()}]
        stage.know(s)
        from review_kit_core import since
        parts = E.quiet(unreal.WorldPartitionBlueprintLibrary.get_actor_descs)
        say("  Unreal's list of it: %s; loaded %d; %s" % (type(parts).__name__ + " of %d" % len(parts or []), len(E.subsystem("EditorActorSubsystem").get_all_level_actors()), [E.quiet(E.described, d, True) for d in list(parts or [])[:2]]))
        for d in list(parts or [])[:2]:
            said = {}
            for k in ("name", "label", "native_class", "bounds", "actor_package", "actor_path", "guid", "class_", "class"):
                try:
                    v = d.get_editor_property(k)
                    said[k] = repr(v)[:160]
                except Exception as error:
                    said[k] = "NO: " + " ".join(str(error).split())[:120]
            say("    %s" % said)
        new = E.standing()
        say("    before it is saved it knows %d" % len(new))
        E.quiet(lambda: unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True))
        parts = E.quiet(unreal.WorldPartitionBlueprintLibrary.get_actor_descs)
        say("    once saved its list has %d; %s" % (len(parts or []), [E.quiet(E.described, d, True) for d in list(parts or [])[-2:]]))
        between = lambda a, b: [(c["what"], c["text"]) for c in since.between(since.clean({"level": a}), since.clean({"level": b}))]
        kept_ = E.standing()
        say("    what saving it changed: %s" % between(new, kept_))
        far = [a for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if str(a.get_actor_label()) == "Far 2"][0]
        far.modify()
        far.set_actor_location(E.vector((60000, 500, 50)), False, False)
        say("    one moved: %s" % between(kept_, E.standing()))
        E.quiet(lambda: unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True))
        say("    and saved: %s" % between(kept_, E.standing()))
        facts = since.facts(s, stage)
        say("  a world in parts: %s, %d cameras, it knows %d actors, an approval is for %s" % (there["asset"], len(s["cameras"]), len((facts or {}).get("level") or []), sorted(team.files_of(s))[:3]))
        stage.close()
        yield
        say("    unsaved: %s" % sorted(E.unsaved() - had))
    except Exception as error:
        say("  a world in parts: NO, %s: %s: %s" % (what, type(error).__name__, " ".join(str(error).split())[:300]))


def leave(bench, say, only):
    """Another level is opened while an effect is there, again and again: does the editor live through it? It did not once. control: an
    effect as anybody puts one in a level. solo: the same, with what we ask of ours. ahead: a review that only goes on. back: one that goes back. fresh: none to
    three turns after it came. twin: none to three turns after it went back for the first time. busy: in the very turn of a
    step, which the page asks for all the time while it plays. page: in the window itself. load: forty times, on a machine that is busy with something else."""
    import subprocess
    others = [subprocess.Popen(["sh", "-c", "while :; do :; done"]) for _ in range(2 * (os.cpu_count() or 4) if "load" in only else 0)]
    try:
        yield from left(bench, say, only)
    finally:
        for p in others:
            p.kill()


def left(bench, say, only):
    level, asset = E.subsystem("LevelEditorSubsystem"), bench.samples["effect"]["asset"]
    if "page" in only:  # as in the one that crashed: the review opens in the window, and another level comes just after its effect did
        from person import Person
        p = Person(say)
        for n in range(20):
            level.load_level(bench.samples["level"]["asset"])
            for _ in range(5):
                yield
            unreal.EditorAssetLibrary.sync_browser_to_objects([asset])
            p.review.open_window()
            if not (yield from p.until("the first page", "rkt.t('#sel-name')", lambda x: asset.rsplit("/", 1)[-1] in str(x), 120)):
                return
            yield from p.ask("rkt.press('#sel')")
            there = lambda: getattr(getattr(getattr(p.window.session, "stage", None), "source", None), "actor", None)
            yield from p.wait("its effect", lambda: bool(there()), 120)
            for _ in range(n % 4):
                yield
            say("  page, time %d: another level now" % (n + 1))
            level.new_level("/Game/Check/L_Other%d" % n)
            say("    it is there")
            for _ in range(5):
                yield
            p.review.close_review()
            yield
        return
    if "recall" in only:  # a frame from before, shown in the very turn in which the level goes: which call is it that Unreal 5.8.4 can't take there
        lib, how = unreal.NiagaraSimCacheFunctionLibrary, unreal.NiagaraSimCacheCreateParameters()

        def back(e, f):
            if "own" in only:  # as the window does it
                return e.recall(f, 60, {}, {})
            for c, cache in zip(e.echo, e.past[f]):
                if "offfirst" in only or "offkept" in only or "offidle" in only:  # its turns off before anything else of it is set: these draw right
                    c.set_component_tick_enabled(False)
                    c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.DESIRED_AGE)
                    c.set_desired_age(max(0.0, (f - 0.25) / 60.0))
                    c.set_sim_cache(cache, "offkept" not in only)
                    c.set_paused(False)
                    if "offidle" not in only:
                        c.advance_simulation(1, 1.0 / 60.0)
                    else:
                        c.set_visibility(False), c.set_visibility(True)
                    told.append(c.is_component_tick_enabled())
                    continue
                if "onestep" in only or "manysteps" in only:
                    c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False)
                    c.advance_simulation(*((1, max(0.0, (f - 0.25) / 60.0)) if "onestep" in only else (f, 1 / 60.0)))
                    c.set_paused(True)
                    continue
                if "ticked" in only:
                    c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.TICK_DELTA_TIME)
                elif "noseek" in only:
                    c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.DESIRED_AGE_NO_SEEK)
                    c.set_desired_age(max(0.0, (f - 0.25) / 60.0))
                elif "zeroage" in only:
                    c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.DESIRED_AGE)
                    c.set_desired_age(0.0)
                elif "noage" not in only:
                    c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.DESIRED_AGE)
                    c.set_desired_age(max(0.0, (f - 0.25) / 60.0))
                if "nocache" not in only:
                    c.set_sim_cache(cache, "noreset" not in only)
                if "nopause" not in only:
                    c.set_paused(False)
                if "noadvance" not in only:
                    c.advance_simulation(1, 1.0 / 60.0)
                if "halted" in only:  # nothing of it is left to the turns of the level
                    c.set_paused(True)
                if "unticked" in only:
                    c.set_component_tick_enabled(False)
                if "captured" in only:
                    lib.capture_niagara_sim_cache_immediate(lib.create_niagara_sim_cache(c), how, c, False, 0.0)
        if "cacheonly" in only:  # the one of them that is about remembered frames, alone
            unreal.SystemLibrary.execute_console_command(None, "fx.Niagara.SystemSimulation.AllowASyncSimCache 0")
            say("  remembered frames on other threads: %s" % unreal.SystemLibrary.get_console_variable_int_value("fx.Niagara.SystemSimulation.AllowASyncSimCache"))
        if "sync" in only:  # what Unreal does on other threads for effects, off: is that the work that is left behind?
            import glob as glob_, re as re_
            run = lambda c: unreal.SystemLibrary.execute_console_command(None, c)
            names = set()
            for f in glob_.glob(os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.engine_plugins_dir()), "FX/Niagara/Binaries/*/*Niagara.so")):
                names.update(n.decode("utf-16-le") for n in re_.findall(rb"f\x00x\x00\.\x00(?:[A-Za-z0-9_.]\x00)+", open(f, "rb").read()))
            say("  settings of effects: %d" % len(names))
            for n in sorted(names):
                if re_.search("async|concurrent|parallel|task|batch|simcache", n, re_.I):
                    was = unreal.SystemLibrary.get_console_variable_int_value(n)
                    if was == 1 and re_.search("async|concurrent|parallel", n, re_.I) and ("half" not in only or re_.search(only[only.index("half") + 1], n, re_.I)):
                        run(n + " 0")
                    say("    %s %s, now %s" % (n, was, unreal.SystemLibrary.get_console_variable_int_value(n)))
        began, gone, told, heard, keep = time.monotonic(), 0, [], [], []
        say("  the level editor tells: %s" % " ".join(n for k in ("LevelEditorSubsystem", "UnrealEditorSubsystem", "EditorActorSubsystem", "AssetEditorSubsystem", "EditorUtilitySubsystem", "EditorAssetSubsystem") for n in dir(getattr(unreal, k, None)) if n.startswith("on_")))
        say("  multi: %s" % " ".join(n for k in dir(unreal) if "SimCache" in k for n in [k] + [m for m in dir(getattr(unreal, k)) if "capture" in m]))
        while time.monotonic() - began < 900:
            if gone == 0 and "torn" in only and not heard:  # Unreal says that the level is about to go: its other threads get a moment to finish what they are at
                def changed(what):
                    heard.append(str(what)[:60])
                    time.sleep(0.05)
                keep.append(changed)
                level.on_map_changed.add_callable(changed)
                heard.append("listening")
            if gone == 2:
                say("  heard: %s" % heard[:12])
                say("  its turns are on afterwards: %s" % sorted(set(told)))
            level.load_level(bench.samples["level"]["asset"])
            yield
            all_ = [E.Effect(asset, [x * 200.0, y * 200.0, 120.0], [0.0, 0.0, 0.0]) for x in range(8) for y in range(5)]
            if "unreal" in only:  # nothing of ours: forty effects dropped into a level, as anybody does
                all_, spawn = [], E.subsystem("EditorActorSubsystem").spawn_actor_from_object
                for x in range(40):
                    actor = spawn(E.load(asset), E.vector((x % 8 * 200.0, x // 8 * 200.0, 120.0)), E.rotator(0, 0), True)
                    if "solo" in only:
                        for c in actor.get_components_by_class(unreal.NiagaraComponent):
                            c.set_force_solo(True)
                            c.reinitialize_system()
                for _ in range(1 + gone % 5 if "soon" in only else 8):
                    yield
                gone += 1
                if gone % 5 == 1:
                    say("  forty, %s, time %d: another level now" % (" ".join(sorted(only)), gone))
                level.new_level("/Game/Check/L_Recall%d" % gone)
                yield
                continue
            for f in (0, 1, 2, 3)[:1 + gone % 4] if "soon" in only else (0, 1, 2, 3, 4, 5, 6) + (() if "forward" in only else (2,)):
                for e in all_:
                    e.go(f, 60, {}, {})
                yield
            for _ in range(10 if "late" in only else 0):  # is it that it went back just now, or that the second one came just now
                yield
            if "nosolo" in only:
                for e in all_:
                    for c in e.echo:
                        c.set_force_solo(False)
            for f in () if "forward" in only else (2, 3, 4) if "upward" in only else (3, 4, 1):  # upward: each later than the one before, as it plays
                for e in all_:
                    back(e, f)
                yield
            for e in all_ if "forward" not in only else []:
                back(e, 5)
            for _ in range(next((int(x[5:]) for x in only if x.startswith("turns")), 1 if "later" in only else 0)):
                yield
            if "paused" in only:
                for e in all_:
                    for c in e.echo:
                        c.set_paused(True)
                yield
            if "cleared" in only:
                for e in all_:
                    for c in e.echo:
                        c.deactivate_immediate()
            gone += 1
            if gone % 5 == 1:
                say("  forty, %s, time %d, %s: another level now" % (" ".join(sorted(only)), gone, "remembered" if all_[0].recalled else "come to"))
            if "slept" in only:
                time.sleep(0.05)
            level.new_level("/Game/Check/L_Recall%d" % gone)
            yield
            for e in all_:
                E.quiet(e.remove)
        say("    that was %d times" % gone)
        return
    if "many" in only:  # forty of it at once, so that what goes wrong once in forty times goes wrong
        for how in ("the second time round", "the first time round", "starting over", "with its counts"):  # as it plays in the viewport by itself
            for n in range(12):
                level.load_level(bench.samples["level"]["asset"])
                for _ in range(3):
                    yield
                all_ = [E.Effect(asset, [x * 200.0, y * 200.0, 120.0], [0.0, 0.0, 0.0]) for x in range(8) for y in range(5)]
                frames = {"the first time round": list(range(0, 12 + n)), "starting over": [0, 3, 6, 9, 12, 0, 1] * 3}.get(how, list(range(14)) * 2 + list(range(n)))
                for k, f in enumerate(frames):
                    for e in all_:
                        if how == "starting over" and f == 0:
                            e.applied = None
                        e.go(f, 60, {}, {})
                    if k < len(frames) - 1 or n % 3 == 1:  # in the very turn of a step, in the next one, or two later
                        yield
                    if k == len(frames) - 1 and n % 3 == 2:
                        yield
                        yield
                if how == "with its counts":
                    E.quiet(lambda: [e.recall(5, 60, {}, {}) for e in all_])
                say("  forty, %s, time %d, %s: another level now" % (how, n + 1, "remembered" if all_[0].recalled else "come to"))
                level.new_level("/Game/Check/L_Many%d" % (n + 100 * len(how)))
                for _ in range(3):
                    yield
                for e in all_:
                    E.quiet(e.remove)
            say("    that was 12 times %s" % how)
        return
    for n in range(40 if "load" in only else 24 if "busy" in only else 16 if "fresh" in only or "twin" in only else 8):
        level.load_level(bench.samples["level"]["asset"])
        for _ in range(5):
            yield
        stage = None
        if "control" in only or "solo" in only:
            for k in range(4):
                actor = E.subsystem("EditorActorSubsystem").spawn_actor_from_object(E.load(asset), E.vector((k * 100, 0, 120)), E.rotator(0, 0), True)
                for c in actor.get_components_by_class(unreal.NiagaraComponent):
                    if "solo" in only:
                        c.set_force_solo(True)
                    c.reinitialize_system()
            for _ in range(n % 4 if "fresh" in only else 10 + n):
                yield
        else:
            s = dict(S.new_setup("effect", asset, "leave"), at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
            stage = Stage(s)
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            for f in range(1 if "fresh" in only else 12 + n % 9):
                stage.go(f, {}, {}, None)
                yield
            if "busy" in only:  # in the very turn in which it was asked for another frame
                stage.go([0, 1, 13 + n % 9, 14 + n % 9, 20, 5, 3, 0][n % 8], {}, {}, None) if n % 24 < 16 else (stage.source.spawn(), stage.go(n % 3, {}, {}, None))
            if "twin" in only:
                stage.go(4, {}, {}, None)
            for _ in range(n % 4 if "fresh" in only or "twin" in only else 0):
                yield
            if "back" in only:
                for f in range(10, 2 + n % 3, -1):
                    stage.go(f, {}, {}, None)
                    yield
        say("  %s, time %d: another level now" % (only[-1], n + 1))
        level.new_level("/Game/Check/L_Other%d" % n)
        say("    it is there")
        for _ in range(5):
            yield
        if stage:
            E.quiet(stage.close)


def jpg(folder, say):
    """How a picture that is there can become a tenth of its size: the ways there may be, and what each comes to."""
    png = os.path.join(folder, "jpg.png")
    E.quiet(unreal.AutomationLibrary.take_high_res_screenshot, 1280, 720, png)
    end = time.monotonic() + 90
    while time.monotonic() < end and not (os.path.exists(png) and os.path.getsize(png)):
        yield
    for _ in range(10):
        yield
    say("the picture: %s bytes" % (os.path.exists(png) and os.path.getsize(png)))
    world, R, W = E.any_world(), unreal.RenderingLibrary, unreal.ImageWriteBlueprintLibrary
    options = lambda: unreal.ImageWriteOptions(format=unreal.DesiredImageFormat.JPG, compression_quality=82, overwrite_file=True, async_=False)

    def tried(name, f):
        out = os.path.join(folder, name + ".jpg")
        try:
            at = time.monotonic()
            f(out)
            return "%s bytes, %.2f s" % (os.path.getsize(out) if os.path.exists(out) else None, time.monotonic() - at)
        except Exception as error:
            return "NO %s" % " ".join(str(error).split())[:160]
    import zlib as z
    from review_kit_core import pictures as P

    def like(name):
        """How far that one is from the picture, seen through Unreal's own eyes: the JPEG read again and written as a PNG."""
        out = os.path.join(folder, name + ".jpg")
        return "%08x" % z.crc32(open(out, "rb").read()) if os.path.exists(out) else None

    def draw(t):
        def go(out):
            target = R.create_render_target2d(world, 1280, 720, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
            canvas, size, context = R.begin_draw_canvas_to_render_target(world, target)
            canvas.draw_texture(t, unreal.Vector2D(0, 0), size, unreal.Vector2D(0, 0), unreal.Vector2D(1, 1), unreal.LinearColor(1, 1, 1, 1), unreal.BlendMode.BLEND_OPAQUE)
            R.end_draw_canvas_to_render_target(world, context)
            W.export_to_disk(target, out, options())
            R.release_render_target2d(target)
        return go

    def another(n, high=720):
        """A picture that Unreal has never seen, so that nothing it remembers helps."""
        import random
        import struct
        luck = random.Random(time.time() + n)
        colors = [bytes(luck.randrange(256) for _ in range(3)) for _ in range(40)]
        rows = b"".join(b"\0" + b"".join(colors[(x // 2 + y // 24) % 40] * 32 for x in range(40)) for y in range(high))
        part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", z.crc32(kind + data))
        path = os.path.join(folder, "new-%d.png" % n)
        with open(path, "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", 1280, high, 8, 2, 0, 0, 0)) + part(b"IDAT", z.compress(rows)) + part(b"IEND", b""))
        return path
    late = "Editor.AsyncTextureCompilation"
    do = lambda text: unreal.SystemLibrary.execute_console_command(world, text)
    was = unreal.SystemLibrary.get_console_variable_int_value(late)
    say("  %s is %s" % (late, was))

    def how(what, path, out):
        if "sync" in what:
            do(late + " 0")
        try:
            t = R.import_file_as_texture2d(world, path)
            if "srgb" in what:
                t.set_editor_property("srgb", True)
            if "flush" in what:
                do("FlushRenderingCommands")
            if "draw" in what:
                return draw(t)(out)
            if "again" in what:
                for _ in range(150):
                    try:
                        return W.export_to_disk(t, out, options())
                    except Exception:
                        time.sleep(0.01)
            W.export_to_disk(t, out, options())
        finally:
            if "sync" in what:
                do("%s %d" % (late, was))
    n = 0
    for what in ("plain", "again", "sync+again", "again", "sync+again", "plain"):
        got = []
        for _ in range(4):
            n += 1
            path = another(n)
            got.append(tried("new-%d" % n, lambda out: how(what, path, out)))
            yield
        say("  %-12s %s" % (what, "; ".join(g[:60] for g in got)))
    from review_kit_core.engine import ENGINE
    got = [ENGINE.smaller(another(n + k)) for k in range(1, 5)]
    say("  as the window does it: %s" % [f[-4:] for f in got])
    t = R.import_file_as_texture2d(world, another(n + 9))
    for turn in range(40):
        if tried("later", lambda out: W.export_to_disk(t, out, options()))[:2] != "NO":
            break
        yield
    say("  left alone, it can be written %d turns later" % turn)
    jpg_ = os.path.join(folder, "shot.jpg")
    E.quiet(unreal.AutomationLibrary.take_high_res_screenshot, 1280, 720, jpg_)
    end = time.monotonic() + 40
    while time.monotonic() < end and not any(f.startswith("shot") for f in os.listdir(folder)):
        yield
    for _ in range(5):
        yield
    say("  a screenshot called .jpg: %s" % [(f, os.path.getsize(os.path.join(folder, f)), open(os.path.join(folder, f), "rb").read(4).hex()) for f in os.listdir(folder) if f.startswith("shot")])
    yield


def through(bench, say):
    """The viewport looks through a camera, one thing more each time: which of them an Unreal can't draw. A crash says where."""
    level, actors = E.subsystem("LevelEditorSubsystem"), E.subsystem("EditorActorSubsystem")

    def turns(what, n=60):
        say("  %s ..." % what)
        for _ in range(n):
            yield
        say("  ... drawn")
    at, turn = unreal.Vector(-400, 0, 200), unreal.Rotator(0, -15, 0)
    yield from turns("the viewport by itself")
    plain = actors.spawn_actor_from_class(unreal.CameraActor, at, turn, transient=True)
    yield from turns("a camera in the level")
    level.pilot_level_actor(plain)
    yield from turns("the viewport goes along with it")
    level.set_exact_camera_view(True)
    yield from turns("and looks through its lens")
    plain.camera_component.set_constraint_aspect_ratio(False)
    yield from turns("without a shape of its own")
    E.at_once(plain.camera_component)
    yield from turns("with our exposure")
    level.set_exact_camera_view(False)
    level.eject_pilot_level_actor()
    yield from turns("given back")
    actors.destroy_actor(plain)
    for kind in ("effect", "material", "model"):
        if kind in bench.samples:
            it = actors.spawn_actor_from_object(E.load(bench.samples[kind]["asset"]), unreal.Vector(0, 0, 100), unreal.Rotator(0, 0, 0), transient=True) if kind != "material" else None
            if it:
                yield from turns("%s in the level" % kind)
                eye = E.Eye("Review: Camera")
                level.pilot_level_actor(eye.at({"at": [-400, 0, 200], "turn": [-15, 0, 0], "fov": 60}))
                level.set_exact_camera_view(True)
                yield from turns("%s through our camera" % kind, 60)
                for how, exact in (("as it is", True), ("without its lens", False)):
                    level.set_exact_camera_view(exact)
                    for n in range(3):
                        file = os.path.join(os.environ["RK_OUT"], "through-%s-%d-%d.png" % (kind, exact, n))
                        task = unreal.AutomationLibrary.take_high_res_screenshot(*SMALL, file, eye.actor, force_game_view=True)
                        yield from turns("%s, picture %d of it, the viewport %s" % (kind, n + 1, how), 20)
                        say("    done: %s, there: %s" % (task.is_task_done(), os.path.exists(file)))
                level.set_exact_camera_view(False)
                level.eject_pilot_level_actor()
                eye.remove()
                actors.destroy_actor(it)


def the_engine():
    from review_kit_core.engine import ENGINE
    return ENGINE


def speed(bench, say):
    """What the open window costs the editor, with 500 reviews of the team, and with a review open."""
    import review_window
    from review_kit_core import team
    from review_window.window import WINDOW
    asset = bench.samples["model"]["asset"]
    seen, words = team.files_of({"source": "model", "asset": asset}), ("approved", "changes-required", "approved-with-changes", None)
    for n in range(500):
        at = os.path.join(team.place(), "crate-%03d" % n)
        os.makedirs(at, exist_ok=True)
        base = {"v": 1, "round": 1, "at": "2026-12-%02dT10:00:00Z" % (1 + n % 28), "seen": seen}
        events = [dict(base, kind="handed", who="Ada", account="ada", to=["Kim"], name="Crate %d" % n, source="model", asset=asset, note="Is it too heavy?")]
        events += [dict(base, kind="answer", who="Kim", account="kim", verdict=words[n % 4])] if n % 5 else []
        for k, x in enumerate(events):
            with open(os.path.join(at, "202612%02dT10000000%dZ-%s-%s.json" % (1 + n % 28, k, x["who"].lower(), x["kind"])), "w") as f:
                json.dump(x, f)
    took, step = [], WINDOW.step

    def timed():
        began = time.perf_counter()
        try:
            step()
        finally:
            took.append(time.perf_counter() - began)
    WINDOW.step = timed

    def measure(what, seconds=15):
        del took[:]
        began, turns = time.monotonic(), 0
        while time.monotonic() - began < seconds:
            turns += 1
            yield
        spent, most = time.monotonic() - began, sorted(took, reverse=True)
        say("  %s: %.2f %% of the editor's time, %d turns, %.2f ms on average, the longest %s ms; the editor turns %.0f times a second" % (
            what, 100 * sum(took) / spent, len(took), 1000 * sum(took) / max(1, len(took)), " ".join("%.1f" % (1000 * x) for x in most[:4]), turns / spent))
    try:
        for _ in measure("nothing open", 5):
            yield
        review_window.open_window()
        for _ in measure("the first page comes up, 500 reviews"):
            yield
        for _ in measure("the first page, later"):
            yield
        unreal.EditorAssetLibrary.sync_browser_to_objects([asset])
        for _ in range(30):
            yield
        WINDOW.inbox.append({"is": "selected"})
        for _ in measure("a review of a model comes up"):
            yield
        for _ in measure("the review, later"):
            yield
    finally:
        WINDOW.step = step
        WINDOW.close()


def chips(bench, folder, say):
    """An effect whose sparks live on the graphics chip: is what is remembered of a frame really there, or only an empty promise?"""
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    for kind in ("NiagaraEmitter", "NiagaraSystem"):
        names = [str(a.package_name) for a in registry.get_assets_by_class(unreal.TopLevelAssetPath("/Script/Niagara", kind))]
        say("  %d x %s: %s" % (len(names), kind, " ".join(names)[:1500]))
    for n in ("NiagaraSystemFactoryNew", "NiagaraEmitterFactoryNew", "NiagaraEmitter", "NiagaraSystem", "NiagaraSimCache"):
        thing = getattr(unreal, n, None)
        say("  %s: %s" % (n, " ".join(m for m in dir(thing) if not m.startswith("_") and m not in dir(unreal.Object))[:700] if thing else "isn't there"))
    factory = E.quiet(lambda: unreal.NiagaraSystemFactoryNew())
    for p in ("system_to_copy", "emitters_to_add_to_new_system"):
        try:
            say("    %s: %s" % (p, str(factory.get_editor_property(p))[:200]))
        except Exception as error:
            say("    %s: NO %s" % (p, " ".join(str(error).split())[:160]))
    for path in dict.fromkeys([str(a.get_path_name()).split(".")[0] for a in bench.others()] + [bench.samples["effect"]["asset"]]):
        it = E.Effect(path, [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
        try:
            began, turns = time.monotonic(), 0
            it.go(0, 60, {}, {})
            it.go(5, 60, {}, {})
            while it.asleep and time.monotonic() - began < 60:  # as the window does: once more every second
                turns += 1
                until = time.monotonic() + 1
                while time.monotonic() < until:
                    yield
                it.go(5, 60, {}, {})
            say("  %s: active %s, remembered %s after %d more starts and %.1f s" % (path.rsplit("/", 1)[-1], [E.quiet(c.is_active) for c in it.parts], it.keeps, turns, time.monotonic() - began))
            for f in range(6, 61):
                it.go(f, 60, {}, {})
                if f % 5 == 0:
                    yield
            back = []
            for f in (30, 59, 2):
                at = time.perf_counter()
                it.go(f, 60, {}, {})
                back.append("%.1f" % (1000 * (time.perf_counter() - at)))
                yield
            say("    back to 30, 59 and 2: %s ms" % ", ".join(back))
            for f in (1, 30, 60):
                for cache in it.past.get(f) or []:
                    if not cache:
                        say("  %s, frame %d: nothing" % (path.rsplit("/", 1)[-1], f))
                        continue
                    got = []
                    for name in E.quiet(cache.get_emitter_names) or []:
                        try:
                            at = cache.read_position_attribute("Position", name, 0)
                            got.append("%s %d" % (name, len(at)))
                        except Exception as error:
                            got.append("%s: %s" % (name, " ".join(str(error).split())[:120]))
                    say("  %s, frame %d: valid %s, empty %s, %s" % (path.rsplit("/", 1)[-1], f, E.quiet(cache.is_cache_valid), E.quiet(cache.is_empty), "; ".join(got)))
        except Exception as error:
            say("  %s: NO %s" % (path.rsplit("/", 1)[-1], " ".join(str(error).split())[:200]))
        finally:
            E.quiet(it.remove)
        yield


def reel(bench, say, shot):
    """A sequence that moves a thing, forward and back: where the thing stands, and whether the picture shows it there."""
    s = S.new_setup("sequence", bench.samples["sequence"]["asset"], "reel")
    stage = Stage(s)
    stage.open()
    s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
    s["cameras"] = stage.cameras() or [{"id": "view", "name": "View", "from": "the person", "on": True, "view": E.viewport_view()}]
    stage.know(s)
    cam, lib, got = [c["id"] for c in s["cameras"] if c["on"]][0], unreal.LevelSequenceEditorBlueprintLibrary, {}
    things = [a for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if isinstance(a, unreal.StaticMeshActor)]

    def where():
        at = E.quiet(lambda: lib.get_global_position().frame.frame_number.value)
        return "at %s, %s" % (at, {str(a.get_actor_label()): round(a.get_actor_location().z, 1) for a in things})
    say("  position can be read: %s" % [n for n in dir(lib) if "position" in n or "time" in n])
    for n, frame in enumerate((0, 30, 30, 33, 30, 33, 30, 0, 30, 59, 30)):
        raw = yield from shot(stage, cam, frame, {}, "%d, %d" % (n, frame), show=True)
        say("    %s; %s" % (where(), "first" if frame not in got else "%.2f/%.2f from the first" % pictures.apart(got[frame], raw) if raw else "no picture"))
        got.setdefault(frame, raw)
        for _ in range(20):
            yield
        say("    20 turns later %s" % where())
    stage.close()


def twin(bench, folder, say, shot):
    """An effect seen going forward, and a frame of before shown in every way there is: which of them draws it?"""
    s = S.new_setup("effect", bench.samples["effect"]["asset"], "twin")
    s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
    stage = Stage(s)
    stage.open()
    s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
    s["cameras"] = stage.cameras()
    stage.know(s)
    it, lib = stage.source, unreal.NiagaraSimCacheFunctionLibrary

    def about(c):
        return {k: E.quiet(getattr(c, k)) for k in ("is_active", "get_age_update_mode", "get_desired_age", "is_paused", "is_visible", "get_sim_cache", "get_force_solo", "is_component_tick_enabled", "get_execution_state") if hasattr(c, k)}
    say("  the component has: %s" % " ".join(n for n in dir(unreal.NiagaraComponent) if any(k in n for k in ("age", "cache", "seek", "pause", "solo", "simul", "active", "render", "determin"))))
    say("  the library: %s; its choices: %s" % (" ".join(n for n in dir(lib) if "cache" in n), " ".join(n for n in dir(unreal.NiagaraSimCacheCreateParameters()) if not n.startswith("_"))))
    none = None
    it.show(False)
    none = yield from shot(stage, "side", 20, {}, "nothing", show=True)
    it.show(True)

    def seen(raw):
        return "%.3f/%.3f from nothing" % pictures.apart(none, raw) if raw and none else "no picture"
    raw = yield from shot(stage, "side", 20, {}, "forward", show=True)
    say("    forward: %s; %s" % (seen(raw), [about(c) for c in it.parts]))
    caches = it.past.get(20) or []
    for cache in caches:
        say("    remembered: %s" % ({k: E.quiet(getattr(cache, k)) for k in ("is_cache_valid", "is_empty", "get_num_frames", "get_num_emitters", "get_emitter_names", "get_start_seconds", "get_duration_seconds") if hasattr(cache, k)} if cache else "nothing"))
    it.show(False)
    mode = unreal.NiagaraAgeUpdateMode

    def now(c, cache):
        c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age((20 - 0.25) / 60), c.set_sim_cache(cache, True), c.set_paused(False)

    def start(c, cache):
        now(c, cache), c.activate(True)

    def first(c, cache):
        c.set_sim_cache(cache, True), c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age((20 - 0.25) / 60), c.set_paused(False)

    def zero(c, cache):
        now(c, cache), c.set_desired_age(0.0)

    def exact(c, cache):
        now(c, cache), c.set_desired_age(20 / 60.0)

    def seek(c, cache):
        now(c, cache), c.seek_to_desired_age((20 - 0.25) / 60)

    def ticks(c, cache):
        c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False)

    def still(c, cache):
        ticks(c, cache), c.set_paused(True)

    def noreset(c, cache):
        c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age((20 - 0.25) / 60), c.reinitialize_system(), c.set_sim_cache(cache, False), c.set_paused(False)

    def unsolo(c, cache):
        c.set_force_solo(False), now(c, cache)

    def step(c, cache):
        now(c, cache), c.advance_simulation(1, 1 / 60.0)
    for how in (now, start, first, zero, exact, seek, ticks, still, noreset, unsolo, step):
        actor, parts = it.another()
        try:
            for c, cache in zip(parts, caches):
                if cache:
                    how(c, cache)
            for wait in (3, 15):
                for _ in range(wait):
                    yield
                raw = yield from plain(stage, folder, say, "%s after %d" % (how.__name__, wait))
                say("    %s after %d turns: %s; %s" % (how.__name__, wait, seen(raw), [about(c) for c in parts]))
        except Exception as error:
            say("    %s: %s: %s" % (how.__name__, type(error).__name__, str(error)[:300]))
        finally:
            E.destroy(actor)
    stage.close()


def again(bench, folder, say, shot):
    """One twin that shows one frame of before after the other, in every way that might do without setting the age back, which is what can
    crash Unreal 5.8.4 when the level goes soon after: does each frame look as it did going forward, and does it stay?"""
    s = S.new_setup("effect", bench.samples["effect"]["asset"], "again")
    s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
    stage = Stage(s)
    stage.open()
    s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
    s["cameras"] = stage.cameras()
    stage.know(s)
    it, mode, was = stage.source, unreal.NiagaraAgeUpdateMode, {}
    for f in (0, 5, 12, 20, 30):
        was[f] = yield from shot(stage, "side", f, {}, "forward", show=True)
        for _ in range(3):
            yield
        was[f] = yield from plain(stage, folder, say, "forward %d" % f)
    say("    how far apart they are themselves: %s" % ["%d-%d %.3f/%.3f" % ((a, b) + pictures.apart(was[a], was[b])) for a, b in ((5, 12), (12, 20), (20, 30))])
    it.show(False)

    def today(c, cache, f, n):
        c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age(max(0.0, (f - 0.25) / 60.0)), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, 1 / 60.0)

    def zero(c, cache, f, n):
        c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age(0.0), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, 1 / 60.0)

    def zero_only(c, cache, f, n):
        c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age(0.0), c.set_sim_cache(cache, True), c.set_paused(False)

    def ticked(c, cache, f, n):
        c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, 1 / 60.0)

    def ticked_halted(c, cache, f, n):
        c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, 1 / 60.0), c.set_paused(True)

    def ticked_kept(c, cache, f, n):
        c.set_sim_cache(cache, False), c.set_paused(False), c.advance_simulation(1, 1 / 60.0), c.set_paused(True)

    def noage(c, cache, f, n):
        c.set_age_update_mode(mode.DESIRED_AGE_NO_SEEK), c.set_desired_age(max(0.0, (f - 0.25) / 60.0)), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, 1 / 60.0)
    def off(c, cache, f, n):  # what ended the crash, and drew an earlier frame wrong
        today(c, cache, f, n), c.set_component_tick_enabled(False)

    def off_twice(c, cache, f, n):
        today(c, cache, f, n), c.advance_simulation(1, 1 / 60.0), c.set_component_tick_enabled(False)

    def off_shown(c, cache, f, n):  # hidden and shown again, so that it hands over what there is to draw
        today(c, cache, f, n), c.set_component_tick_enabled(False), c.set_visibility(False), c.set_visibility(True)

    def off_ticked(c, cache, f, n):
        c.set_component_tick_enabled(False), c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, 1 / 60.0), c.set_visibility(False), c.set_visibility(True)

    def off_first(c, cache, f, n):  # off before anything of it is set
        c.set_component_tick_enabled(False), today(c, cache, f, n)

    def off_seek(c, cache, f, n):
        today(c, cache, f, n), c.seek_to_desired_age(max(0.0, (f - 0.25) / 60.0)), c.advance_simulation(1, 1 / 60.0), c.set_component_tick_enabled(False)

    def off_kept(c, cache, f, n):
        c.set_component_tick_enabled(False), c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age(max(0.0, (f - 0.25) / 60.0)), c.set_sim_cache(cache, False), c.set_paused(False), c.advance_simulation(1, 1 / 60.0)

    def off_idle(c, cache, f, n):  # without the step of our own
        c.set_component_tick_enabled(False), c.set_age_update_mode(mode.DESIRED_AGE), c.set_desired_age(max(0.0, (f - 0.25) / 60.0)), c.set_sim_cache(cache, True), c.set_paused(False), c.set_visibility(False), c.set_visibility(True)
    def one_step(c, cache, f, n):  # no age to go to: its own clock is moved on to the moment in one step, and then it is still, as the one that goes forward
        c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, max(0.0, (f - 0.25) / 60.0)), c.set_paused(True)

    def one_step_more(c, cache, f, n):
        c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, max(0.0, (f - 0.5) / 60.0)), c.advance_simulation(1, 0.25 / 60.0), c.set_paused(True)

    def many_steps(c, cache, f, n):
        c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(f, 1 / 60.0), c.set_paused(True)

    def full_steps(c, cache, f, n):
        c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, f / 60.0), c.set_paused(True)

    def cache_last(c, cache, f, n):  # the clock first, then the cache without a reset
        c.set_age_update_mode(mode.TICK_DELTA_TIME), c.set_sim_cache(None, True), c.set_paused(False), c.advance_simulation(1, max(0.0, (f - 0.5) / 60.0)), c.set_sim_cache(cache, False), c.advance_simulation(1, 0.25 / 60.0), c.set_paused(True)

    def no_seek_step(c, cache, f, n):
        c.set_age_update_mode(mode.DESIRED_AGE_NO_SEEK), c.set_desired_age(max(0.0, (f - 0.25) / 60.0)), c.set_sim_cache(cache, True), c.set_paused(False), c.advance_simulation(1, max(0.0, (f - 0.25) / 60.0)), c.set_paused(True)
    for how in (today, one_step, one_step_more, many_steps, full_steps, cache_last, no_seek_step):
        actor, parts = it.another()
        got = []
        try:
            for n, f in enumerate((20, 5, 12, 30, 0, 20)):
                for c, cache in zip(parts, it.past.get(f) or []):
                    c.set_visibility(bool(cache))
                    if cache:
                        how(c, cache, f, n)
                for wait in (2, 14):
                    for _ in range(wait):
                        yield
                    raw = yield from plain(stage, folder, say, "%s %d" % (how.__name__, f))
                    got.append("%d: %.3f/%.3f" % ((f,) + pictures.apart(was[f], raw)) if raw else "%d: none" % f)
        except Exception as error:
            got.append("%s: %s" % (type(error).__name__, str(error)[:300]))
        finally:
            E.destroy(actor)
        say("    %s: %s" % (how.__name__, got))
        yield
    stage.close()


def plain(stage, folder, say, note):
    """A picture of the level as it is, without telling the effect where to be."""
    file = os.path.join(folder, "%s.png" % note.replace(" ", "-"))
    stage.picture("side", file, SMALL)
    began = time.monotonic()
    while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0):
        if time.monotonic() - began > 30:
            return None
        yield
    raw = open(file, "rb").read()
    say("PIC %s %s" % (note.replace(" ", "-"), base64.b64encode(raw).decode()))
    return raw


def crowd(bench, say, many=16384):
    """A level as large as a big studio's: how long the editor stands still for a review in it, and whether what changed is still right."""
    import review_window
    from review_kit_core import since
    from review_window.window import WINDOW
    level, mesh = unreal.get_editor_subsystem(unreal.EditorActorSubsystem), unreal.load_asset(bench.samples["model"]["asset"])

    def timed(what, f):
        began = time.perf_counter()
        out = f()
        say("  %s: %.0f ms" % (what, 1000 * (time.perf_counter() - began)))
        return out
    began, all_ = time.monotonic(), []
    for n in range(64):
        all_.append(level.spawn_actor_from_object(mesh, unreal.Vector(200.0 * n, 0.0, -5000.0)))
    while len(all_) < many:  # one by one, Unreal writes a step for Undo for each, and runs out of memory long before
        began_, more = time.monotonic(), level.duplicate_actors(all_[:many - len(all_)], None, unreal.Vector(0.0, 200.0 * (len(all_) // 64), 0.0))
        all_ += [a for a in more or [] if a]
        say("    %d there, %.1f s" % (len(all_), time.monotonic() - began_))
        yield
        if not more:
            break
    level.set_selected_level_actors([])
    say("  %d things put into the level in %.0f s" % (len(all_), time.monotonic() - began))
    for _ in range(20):
        yield
    setup = S.new_setup("level", E.open_level()[0], "crowd")
    there = timed("all that stands in the level", E.standing)
    timed("the cameras of the level", E.level_cameras)
    was = timed("what a hand over writes down", lambda: since.facts(setup))
    size = len(json.dumps(was))
    say("  %d things, %.1f MB written down, %d bytes each" % (len(there), size / 1e6, size / max(1, len(there))))
    all_[7].set_actor_location(unreal.Vector(0.0, 0.0, 900.0), False, False)
    level.destroy_actor(all_[5])
    level.spawn_actor_from_object(mesh, unreal.Vector(0.0, 0.0, 1200.0)).set_actor_label("Barrel")
    got = timed("what changed", lambda: since.between(since.clean(was), since.clean(since.facts(setup))))
    say("  it says: %s" % [(x["what"], x["text"]) for x in got])
    took, step = [], WINDOW.step

    def one():
        began = time.perf_counter()
        try:
            step()
        finally:
            took.append(time.perf_counter() - began)
    WINDOW.step = one

    def measure(what, seconds=10):
        del took[:]
        began = time.monotonic()
        while time.monotonic() - began < seconds:
            yield
        most = sorted(took, reverse=True)[:4]
        say("  %s: %.2f %% of the editor's time, the longest %s ms" % (what, 100 * sum(took) / (time.monotonic() - began), " ".join("%.0f" % (1000 * x) for x in most)))
    try:
        review_window.open_window()
        yield from measure("the first page")
        for kind in ("effect", "model", "level"):
            if kind != "level":
                unreal.EditorAssetLibrary.sync_browser_to_objects([bench.samples[kind]["asset"]])
            for _ in range(30):
                yield
            WINDOW.inbox.append({"is": "selected"} if kind != "level" else {"is": "selected", "source": "level"})
            yield from measure("a review of %s %s comes up" % ("an" if kind == "effect" else "a", kind))
            yield from measure("and stays open", 6)
            say("    it is %r" % (getattr(WINDOW.session, "setup", None) or {}).get("source"))
            WINDOW.inbox.append({"is": "home"})
            yield from measure("back to the first page", 4)
    finally:
        WINDOW.step = step
        WINDOW.close()


def heavy(bench, say):
    """Ten seconds of each effect that Unreal brings along, by the frame: how long one step takes, what the remembered frames weigh, and how
    long it takes to go back to one. The last rounds have twenty of the longest one at once, as a weapon has with its flash, shells and trail."""
    import gc

    def weight():
        with open("/proc/self/status") as f:
            return next(int(line.split()[1]) // 1024 for line in f if line.startswith("VmRSS"))
    ms = lambda took: "%.1f ms, the longest %.1f" % (1000 * sum(took) / max(1, len(took)), 1000 * max(took or [0]))
    systems = list(dict.fromkeys([str(a.get_path_name()).split(".")[0] for a in bench.others()] + [bench.samples["effect"]["asset"]]))
    say("  effects: %s" % " ".join(s.rsplit("/", 1)[-1] for s in systems))
    found = []

    def one(path, copies=1, frames=600):
        its = [E.Effect(path, [200.0 * n, 0.0, 120.0], [0.0, 0.0, 0.0]) for n in range(copies)]
        try:
            gc.collect()
            before, took, back = weight(), [], []
            end = time.monotonic() + 60
            for f in range(frames):
                at = time.perf_counter()
                for it in its:
                    it.go(f, 60, {}, {})
                took.append(time.perf_counter() - at)
                if f % 4 == 0:
                    yield
                if time.monotonic() > end:
                    break
            after, far = weight(), len(took) - 1
            for f in (far // 2, 3, far - 1, far // 3, 0, far - 10 if far > 10 else 1):
                at = time.perf_counter()
                for it in its:
                    it.go(f, 60, {}, {})
                back.append(time.perf_counter() - at)
                yield
            kept = sum(1 for c in its[0].past.values() if any(c))
            say("  %s%s: %d frames, a step %s; %d frames remembered, %d MB more; back to one %s%s" % (
                path.rsplit("/", 1)[-1], " x %d" % copies if copies > 1 else "", len(took), ms(took), kept, after - before, ms(back), "" if not its[0].asleep else "; it never started"))
            found.append((sum(took) / len(took), path))
        except Exception as error:
            say("  %s: NO %s: %s" % (path.rsplit("/", 1)[-1], type(error).__name__, " ".join(str(error).split())[:200]))
        finally:
            for it in its:
                E.quiet(it.remove)
        for _ in range(10):
            yield
    for path in systems[:40]:
        yield from one(path)
    for copies in (5, 20):
        if found:
            yield from one(max(found)[1], copies)


def settle(bench, folder, say):
    """After an effect was made ready: does one moment stay the same picture from then on, or does Unreal start it once more by itself?"""
    x = bench.samples["effect"]
    here = [n for n in dir(unreal) if n.startswith("Niagara") or "Shader" in n or "Compil" in n]
    for n in here:
        got = [m for m in dir(getattr(unreal, n)) if "compil" in m.lower() or "shader" in m.lower() or "ready" in m.lower()]
        if got:
            say("  %s: %s" % (n, " ".join(got)[:300]))
    for turn in range(2):
        s = dict(S.new_setup("effect", x["asset"], "settle"), at=x["at"], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        stage.open()
        try:
            s["cameras"] = stage.cameras()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            stage.go(20, {}, None, None)
            began = tried = time.monotonic()
            while stage.again() and time.monotonic() - began < 30:
                yield
                if time.monotonic() - tried > 1.0:
                    tried = time.monotonic()
                    stage.go(20, {}, None, None)
            c = stage.source.parts[0]
            tell = lambda: "%s, age %.3f, complete %s" % ("on" if c.is_active() else "off", E.quiet(getattr(c, "get_desired_age", None)) or -1, E.quiet(getattr(c, "is_complete", None)))
            say("  round %d: ready after %.1f s, %s" % (turn, time.monotonic() - began, tell()))
            last = None
            for n in range(14):
                stage.go(0 if n == 12 else 20, {}, None, None)  # the last two: away from there, and back
                for _ in range(3):
                    yield
                file = os.path.join(folder, "settle-%d-%d.png" % (turn, n))
                stage.picture(s["cameras"][0]["id"], file, SMALL)
                while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file) > 0) and time.monotonic() - began < 200:
                    yield
                with open(file, "rb") as f:
                    raw = f.read()
                far = pictures.apart(last, raw) if last else [0.0]
                say("    %.1f s: %.2f to %.2f from the one before, brightness %.2f, %s" % (time.monotonic() - began, min(far), max(far), pictures.brightness(raw) or -1, tell()))
                if n in (0, 1, 11, 12, 13):
                    say("PIC settle-%d-%d %s" % (turn, n, base64.b64encode(raw).decode()))
                last = raw
        finally:
            E.quiet(stage.close)


def differs(bench, say):
    """Unreal's own window with what is different between a file as it was and today's, for each kind of asset."""
    import shutil
    lib, blueprint = unreal.BlueprintEditorLibrary, bench.samples["data"]["asset"]
    todo = [(k, x["asset"]) for k, x in bench.samples.items() if k not in ("level",) and x["asset"].startswith("/Game/")]
    olds = {}
    for kind, asset in todo:
        olds[asset] = E.earlier(asset, "check")
        os.makedirs(os.path.dirname(olds[asset][0]), exist_ok=True)
        shutil.copyfile(E.file_of_package(asset), olds[asset][0])
    b = E.load(blueprint)  # the Blueprint is another one today
    lib.add_member_variable(b, "Recoil", lib.get_basic_type_by_name("bool"))
    lib.compile_blueprint(b)
    unreal.EditorAssetLibrary.save_loaded_asset(b)
    for kind, asset in todo:
        began = time.monotonic()
        try:
            E.differences(olds[asset][1], asset, {"name": "#3", "by": "kim"})
            said = "opened"
        except Exception as error:
            said = "%s: %s" % (type(error).__name__, str(error)[:200])
        for _ in range(20):
            yield
        say("  %s: %s, %.1f s, an old one that is %s, unsaved now: %s" % (kind, said, time.monotonic() - began, type(E.load(olds[asset][1])).__name__, sorted(E.unsaved())))


def extended(folder, say):
    """The examples of a studio's extension that we ship, in the project's own Content/Python, with a kind of asset made in the editor."""
    import shutil
    import bench as B
    from review_kit_core import extend, gate, studio, team
    from review_kit_core.engine import ENGINE
    from review_kit_core.session import Session
    lib, place = unreal.BlueprintEditorLibrary, os.path.join(ENGINE.project()["folder"], "Content", "Python", "review_extensions")
    shutil.copytree(os.path.join(os.path.dirname(os.path.abspath(__file__)), "examples", "review_extensions"), place)
    B.AT = "/Game/Weapons"
    kind = B.new("BP_WeaponDefinition", unreal.Blueprint, unreal.BlueprintFactory(), parent_class=unreal.PrimaryDataAsset)
    lib.add_member_variable(kind, "Mesh", lib.get_object_reference_type(unreal.StaticMesh.static_class()))
    lib.set_blueprint_variable_instance_editable(kind, "Mesh", True)
    B.variable(kind, "Damage", 24.0, B.NUMBER)
    B.variable(kind, "Spread", 1.5, B.NUMBER)
    B.save(kind)
    mesh = unreal.EditorAssetLibrary.duplicate_asset("/Engine/BasicShapes/Cone", "/Game/Weapons/SM_Rifle")
    unreal.EditorAssetLibrary.save_loaded_asset(mesh)
    weapons = {}
    for name in ("WD_Rifle", "MF_Rifle", "WD_Pistol", "LN_Hello"):
        factory = unreal.DataAssetFactory()
        factory.set_editor_property("data_asset_class", lib.generated_class(kind))
        a = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, "/Game/Weapons", None, factory)
        a.set_editor_property("Mesh", mesh)
        weapons[name] = B.save(a)
    extend.load(True)
    say("extensions: %s, wrong: %r" % (extend.there(), extend.wrong()))
    actors = lambda: sorted(a.get_actor_label() for a in E.subsystem("EditorActorSubsystem").get_all_level_actors())
    before, dirty = actors(), E.unsaved()
    for name, asset in list(weapons.items())[:2]:
        got = ENGINE.thing(asset)
        say("%s: kinds %s" % (name, got["kinds"]))
        x = extend.dress(got)
        said = []
        s = Session(x["source"], x["asset"], x["title"], x["at"], x["turn"], x["more"], say=said.append)
        s.open()
        say("  %s of %s, %r, %d frames, values %s" % (s.setup["source"], s.setup["asset"], s.setup.get("about"), s.setup["frames"], {v["name"].rsplit("/", 1)[-1]: v["value"] for v in s.setup["values"]}))
        prints = []
        for frame in (0, 20, 0):
            s.stage.go(frame, {v["name"]: v["value"] for v in s.setup["values"]}, {})
            for _ in range(4):
                yield
            file = os.path.join(folder, "extend-%s-%d.png" % (name, len(prints)))
            began = time.monotonic()
            s.stage.picture("front", file, SMALL)
            while not (s.stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 90:
                yield
            if os.path.exists(file):
                with open(file, "rb") as f:
                    raw = f.read()
                prints.append(raw)
                say("PIC extend-%s-%d %s" % (name, len(prints), base64.b64encode(raw).decode()))
        apart = lambda a, b: str(pictures.apart(a, b))
        say("  frame 0 against 20: %s, against itself again: %s" % (apart(prints[0], prints[1]), apart(prints[0], prints[2])) if len(prints) == 3 else "  only %d pictures" % len(prints))
        price = next((v["name"] for v in s.setup["values"] if v["name"].endswith(".Price")), None)
        damage = next((v["name"] for v in s.setup["values"] if v["name"].endswith(".Damage")), None)
        if price and damage:
            s.stage.go(0, {price: 900, damage: 140.0}, {})
            say("  tried: %s and %s; the check: %s; unsaved: %s" % (s.stage.was, E.property_value(damage), studio.look_over(team.shown(s.setup)), sorted(E.unsaved() - dirty)))
            say("  written: %s" % s.stage.write(None, {price: 900, damage: 30.0}, "Try"))
            say("  after it: %s, %s, unsaved %s" % (s.stage.read(price), E.property_value(damage), sorted(E.unsaved() - dirty)))
            unreal.EditorAssetLibrary.save_asset(asset, False)
        say("  asked: %s; an approval stands for %s" % (studio.reviewers(asset), sorted(team.files_of(s.setup))))
        s.close()
        for _ in range(3):
            yield
        say("  the level is as before: %s, unsaved: %s" % (actors() == before, sorted(E.unsaved() - dirty)))
    with open(os.path.join(place, "line.py"), "w") as f:
        f.write("from review_kit_core import extend\n\n@extend.asset('Line', match=lambda a: '/LN_' in a)\ndef line(asset):\n"
                "    return {'show': '/Engine/EditorSounds/Notifications/CompileSuccess', 'values': [asset + '.Spread'], 'group': ['/Game/Weapons/WD_Pistol']}\n")
    extend.load(True)
    both = dict(ENGINE.thing(weapons["WD_Rifle"]), title="both", more={"group": [weapons["WD_Pistol"]]})
    for title, got in (("two picked together", both), ("a line as its sound", ENGINE.thing(weapons["LN_Hello"]))):
        x = extend.dress(got)
        s = Session(x["source"], x["asset"], x["title"], x["at"], x["turn"], x["more"], say=lambda m: None)
        s.open()
        own = {v["name"].rsplit("/", 1)[-1]: v["value"] for v in s.setup["values"]}
        say("%s: a %s, beside it %s, values %s" % (title, s.setup["source"], [c["asset"] for c in S.compared(s.setup)][1:], own))
        spread = next(v["name"] for v in s.setup["values"] if v["name"].endswith(".Spread"))
        s.stage.try_values({spread: 2.5})
        say("  tried %s: %s; unsaved: %s; an approval stands for %s" % (S.short(spread), E.property_value(spread), sorted(E.unsaved() - dirty), sorted(team.files_of(s.setup))))
        s.close()
        for _ in range(3):
            yield
        say("  after it: %s, the level is as before: %s, unsaved: %s" % (E.property_value(spread), actors() == before, sorted(E.unsaved() - dirty)))
    file = gate.short(ENGINE.project()["folder"], ENGINE.file_of(weapons["WD_Rifle"]))
    say("the rule of the studio: %s" % extend.lacks(gate.asset_of(file), {"id": "x", "state": "approved", "from": "Ada", "to": ["Kim"], "round": 1, "handed": {"task": ""}, "answers": {}}))
    with open(os.path.join(place, "broken.py"), "w") as f:
        f.write("from review_kit_core import extend\n\n@extend.check('Oops')\ndef oops(asset):\n    return unreal.nothing\n")
    extend.load(True)
    for _ in range(4):
        got = studio.look_over([weapons["WD_Rifle"]])
    say("one with a mistake: %s, then %s" % (extend.wrong(), got))


def structs(folder, say):
    """Reads the values of every asset that holds structs made in the editor, and writes down each step before it is taken: after a crash, the last
    line says which value it was, and who still held it."""
    import ctypes
    import faulthandler
    import gc
    import mmap
    from review_window import data
    out = os.path.dirname(os.environ.get("RK_OUT", folder) + "/x")
    trace = open(os.path.join(out, "trace.txt"), "w")
    faulthandler.enable(file=trace, all_threads=False)
    with open(os.path.join(out, "last.txt"), "wb") as f:
        f.write(b" " * 65536)
    last = open(os.path.join(out, "last.txt"), "r+b")
    ring, at, real, count = mmap.mmap(last.fileno(), 65536), [0], data.kind_of, [0]
    known = {id(k): k.__name__ for k in list(vars(unreal).values()) + [type(None), str, int, float, bool, list, dict] if isinstance(k, type)}
    word = lambda a: ctypes.c_ssize_t.from_address(a).value

    def note(text):
        raw = (text[:200] + "\n").encode("utf-8", "replace")
        if at[0] + len(raw) >= 65536:
            at[0] = 0
        ring[at[0]:at[0] + len(raw)] = raw
        at[0] += len(raw)
        ring[at[0]:at[0] + 5] = b"=====" if at[0] + 5 < 65536 else ring[at[0]:at[0] + 5]

    def kind_of(value):
        count[0] += 1
        a = id(value)
        note("%d value at %x: held by %d, of %s" % (count[0], a, word(a), known.get(word(a + 8), "?%x" % word(a + 8))))
        return real(value)
    data.kind_of = kind_of
    real_fields = data.fields

    def fields(struct):
        note("fields of %s, held by %d" % (type(struct).__name__, word(id(struct))))
        got = real_fields(struct)
        note("  are %s; held by %d" % (", ".join(got)[:120], word(id(struct))))
        return got
    data.fields = fields
    own_name = data.rk._own_name

    def named(obj, name):
        got = None
        for n in dict.fromkeys((data.rk._snake(name), name, name.replace("_", " "))):
            try:
                got = obj.get_editor_property(n)
                break
            except Exception:
                continue
        a = id(got)
        note("%s of %s: %x, held by %d, of %s %s" % (n, type(obj).__name__, a, word(a), known.get(word(a + 8), "?"), repr(got)[:40] if isinstance(got, str) else ""))
        return n
    data.rk._own_name = named
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    registry.wait_for_completion()
    found = [str(a.package_name) for a in registry.get_all_assets() if str(a.asset_class_path.asset_name).endswith("Blueprint") and "Land" in str(a.get_tag_value("NativeParentClass") or "")]
    say("%d Blueprints" % len(found))
    for turn in range(3):
        for path in sorted(found):
            before = count[0]
            note("--- %s" % path)
            if not turn:  # what Unreal says each variable is
                asset = E.load(path)
                for b in data.family(asset):
                    kinds = re.findall(r'VarName="?([^",]+)"?,.*?PinCategory="?(\w+)"?(?:,PinSubCategory="?(\w*)"?)?(?:,PinSubCategoryObject="?([^,"]*)"?)?', E.quiet(E.object_text, b, os.path.join(folder, "structs")) or "")
                    odd = [k for k in kinds if k[1] not in ("bool", "int", "real", "struct", "object", "float", "class", "name")]
                    if odd:
                        say("    %s: %s" % (str(b.get_name()), odd[:12]))
            try:
                got = data.values_of(path, os.path.join(folder, "structs"))
                say("  %d %s: %d values, %d looked at, like %s" % (turn, path, len(got), count[0] - before, [x[0].split(".", 1)[-1] for x in got if x[0].count(".") > 1][:3]))
            except Exception as error:
                say("  %d %s: %s: %s" % (turn, path, type(error).__name__, str(error)[:160]))
            del got
            gc.collect()
            yield
    say("every struct was read")


def sweep(bench, folder, say, events=False):
    """Assets that aren't ours: one of each class, and of each kind of Blueprint, that Unreal and its plugins bring along, opened as a person would.
    events: every Blueprint and screen with an event dispatcher instead, each opened twice."""
    import sys
    say("Python: malloc %r, its own settings are read: %s" % (os.environ.get("PYTHONMALLOC"), not sys.flags.ignore_environment))
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    registry.wait_for_completion()
    kinds, bad, had, began = {}, {}, E.unsaved(), time.monotonic()
    for about in registry.get_all_assets():
        name = str(about.asset_class_path.asset_name)
        if name in ("World", "ObjectRedirector", "MapBuildDataRegistry"):
            continue  # a level would be opened by asking for it
        if name.endswith("Blueprint"):
            base = str(about.get_tag_value("NativeParentClass") or "").rsplit(".", 1)[-1].strip("'")
            name += " of " + base
        kinds.setdefault(name, []).append(about)
    say("%d classes" % len(kinds))
    if events:
        every, kinds = [a for n, abouts in kinds.items() if "Blueprint" in n for a in abouts], {}
        for n, about in enumerate(every):
            if "delegate" in (E.quiet(E.object_text, E.quiet(about.get_asset), os.path.join(folder, "sweep")) or "") and time.monotonic() - began < 500:
                kinds.update({"%s %s, %s" % (about.asset_class_path.asset_name, about.package_name, turn): [about] for turn in ("first", "again")})
            if n % 20 == 0:
                yield
        say("%d of %d Blueprints and screens have an event dispatcher" % (len(kinds) / 2, len(every)))
    for name, abouts in sorted(kinds.items()):
        if time.monotonic() - began > 900:
            say("  no time for %s and the rest" % name)
            break
        about, at, what, stage = abouts[0], time.monotonic(), "", None
        try:
            pick = E.Picked(about)
            what = "loads"
            got = E.of_asset(pick, [pick])
            if not got:
                bad[name] = "nothing"
                say("  %s (%d): nothing" % (name, len(abouts)))
                continue
            what = "looks closer"
            got = E.closer(got)
            s = S.new_setup(got["source"], got["asset"], got["name"])
            s.update(at=got["at"], turn=got["turn"], **got["more"])
            what, stage = "opens", Stage(s)
            stage.open()
            what = "settles"
            s.update(stage.settle(True))
            stage.know(s)
            what = "cameras"
            cams = stage.cameras()
            what = "values"
            values = stage.values(None, os.path.join(folder, "sweep"))
            s["values"] = values
            stage.know(s)
            what = "goes"
            for n in (0, 3):
                stage.go(n, {v["name"]: v["value"] for v in values if v["on"]}, {}, None)
                yield
            what = "closes"
            stage.close()
            stage = None
            dirt, had = sorted(E.unsaved() - had), had | E.unsaved()
            say("  %s (%d): %s, %d values, %d cameras, %s frames, %s %.1f s%s%s" % (name, len(abouts), got["source"], len(values), len(cams), s["frames"], s.get("about") or "", time.monotonic() - at,
                ", with its small picture" if any(c["id"] == "itself" for c in cams) else "", ", UNSAVED: %s" % dirt if dirt else ""))
        except Exception as error:
            bad[name] = what
            say("  %s (%d): NO, %s: %s: %s" % (name, len(abouts), what, type(error).__name__, " ".join(str(error).split())[:220]))
        finally:
            if stage:
                E.quiet(stage.close)
        yield
    say("%d of %d can be reviewed, unsaved after it: %s" % (len(kinds) - len(bad), len(kinds), sorted(E.unsaved())[:8]))


def along(bench, say):
    """An asset's file that came along with a review opens beside another one of the same name, for each kind."""
    from review_kit_core import carry, gate
    from review_kit_core.engine import ENGINE
    there, lib = os.path.join(ENGINE.project()["folder"], "Saved", "along"), unreal.EditorAssetLibrary
    for kind, x in bench.samples.items():
        asset = x["asset"]
        more, carried = carry.pack([asset], kind, None)
        if not more:
            say("  %s: can't go along" % kind)
            continue
        for name, raw in more.items():
            at = os.path.join(there, *name.split("/"))
            os.makedirs(os.path.dirname(at), exist_ok=True)
            with open(at, "wb") as f:
                f.write(raw)
        path = carried[asset]
        handed = {"carried": carried, "seen": {path: gate.letters(os.path.join(ENGINE.project()["folder"], *path.split("/")))}}
        same = carry.unpack(there, handed)
        thing = E.load(asset)
        lib.set_metadata_tag(thing, "Changed", kind)  # this project has another one now
        lib.save_loaded_asset(thing, False)
        names = carry.unpack(there, handed)
        s = S.new_setup(kind, asset, "along")
        s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
        s, ok = carry.under(s, names), "opened"
        stage = Stage(s)
        try:
            stage.open()
            for n in range(12):
                stage.go(n, {}, {}, None)
                yield
        except Exception as error:
            ok = "%s: %s" % (type(error).__name__, str(error)[:200])
        finally:
            stage.close()
        tag = str(lib.get_metadata_tag(E.load(s["asset"]), "Changed"))
        say("  %s: %s, %d bytes, as %s, %s, the tag of today's: %r, before it differed: %s, unsaved now: %s" % (kind, ok, len(raw), s["asset"], type(E.load(s["asset"])).__name__, tag, same, sorted(E.unsaved())))


def guarded(bench, say):
    """Whether Unreal asks our rule when somebody submits, and only then."""
    import subprocess
    import sys
    from review_kit_core import gate, results, rounds, studio, team
    from review_kit_core.engine import ENGINE
    from review_window import guard
    asset, usecase = bench.samples["model"]["asset"], unreal.DataValidationUsecase
    ask = unreal.get_editor_subsystem(unreal.EditorValidatorSubsystem).is_object_valid

    def said(when):
        guard._read[1] = -99.0
        for use in ("SAVE", "PRE_SUBMIT"):
            result, bad, warn = ask(E.load(asset), getattr(usecase, use))
            say("  %s, %s: %s, %s, %s" % (when, use, result.name, [str(x) for x in bad], [str(x) for x in warn]))
    said("no rule")
    os.makedirs(os.path.dirname(studio.path()), exist_ok=True)
    for how in ("must", "warn"):
        with open(studio.path(), "w") as f:
            f.write('{"folders": {"/Game": {"approval": "%s"}}} ' % how)
        os.utime(studio.path(), (time.time() + (5 if how == "warn" else 0),) * 2)
        said(how)
    file = team.files_of({"source": "model", "asset": asset})
    say("  the file as a review keeps it: %s" % file)
    base = {"v": 1, "round": 1, "at": "", "seen": file}
    at = os.path.join(team.place(), "crate-1")
    os.makedirs(at, exist_ok=True)
    for n, more in enumerate((dict(base, kind="handed", who="Ada", account="ada", to=["Kim"], name="Crate", source="model", asset=asset), dict(base, kind="answer", who="Kim", account="kim", verdict="approved"))):
        with open(os.path.join(at, "20260101T00000000%dZ-%s-%s.json" % (n, more["who"].lower(), more["kind"])), "w") as f:
            json.dump(more, f)
    said("approved")
    say("  the same without Unreal: %s" % gate.look(ENGINE.project()["folder"], list(file), rounds.read_all(team.place())))
    with open(studio.path(), "w") as f:
        f.write('{"folders": {"/Game": {"approval": "must", "results": ["Automation tests"]}}}')
    os.utime(studio.path(), (time.time() + 9,) * 2)
    said("no result")
    for state in ("failed", "passed"):  # as a build machine says it: with the program, by itself
        ran = subprocess.run([sys.executable if "python" in os.path.basename(sys.executable).lower() else unreal.get_interpreter_executable_path(), results.__file__, ENGINE.project()["folder"], "--name=Automation tests", "--state=" + state,
                                 "--words=3 of 412", *file], capture_output=True, text=True)
        say("  the program: %s %s" % (ran.stdout.strip(), ran.stderr.strip()[-300:]))
        said(state)
    yield


def some(bench, folder, say, only):
    """The test of the contract with these kinds of review alone, and what its pictures show."""
    from review_kit_core import conform
    from review_kit_core.engine import ENGINE
    conform.PATIENCE = 120
    alive = lambda when: say("  %s: %s" % (when, bench.alive(None))) if "alive" in only else None

    def seen():
        """What the effects of a review are doing, without touching them."""
        out = []
        for c in unreal.ObjectIterator(unreal.NiagaraComponent):
            a, system = E.quiet(c.get_owner), E.quiet(c.get_asset)
            if a and system and "/Script" not in str(system.get_path_name()):
                out.append("%s %s%s%s" % (system.get_name(), "on" if E.quiet(c.is_active) else "off", " paused" if E.quiet(c.is_paused) else "", " hidden" if E.quiet(a.is_temporarily_hidden_in_editor) else ""))
        return ", ".join(sorted(out)) or "none"
    alive("at first")
    if "check" in only:
        check = ENGINE.check(os.path.join(folder, "check"), os.path.join(folder, "check.txt"), "", say)
        while not check.done:
            check.tick()
            yield
        alive("after the check")
        for _ in range(100):
            yield
        alive("and a hundred turns later")
    bench.samples = {k: v for k, v in bench.samples.items() if k in only}
    bench.plays = "game" in only
    yield from conform.steps(ENGINE.it, bench, lambda ok, what, more="": say("  " + conform.line(ok, what, str(more).replace("\n", " ")[:300]) + ("   | " + seen() if "effect" in what else "")))
    for source in only:
        n, had = 1, set()
        while source != "animation" and os.path.exists(os.path.join(folder, "%s-%d.png" % (source, n))):
            with open(os.path.join(folder, "%s-%d.png" % (source, n)), "rb") as f:
                raw = f.read()
            wide, high, *colors = pictures.pixels(raw)
            say("  %s-%d: %08x, %s" % (source, n, zlib.crc32(raw), ["%.1f" % (sum(c) / float(len(c))) for c in colors]))
            if raw not in had and len(had) < 4:
                had.add(raw)
                say("PIC %s-%d %s" % (source, n, base64.b64encode(raw).decode()))
            n += 1


def dice(bench, folder, say, shot):
    """Whether an effect with chance in it is the same again when somebody goes back to a frame, and goes on from there."""
    s = S.new_setup("effect", bench.samples["effect"]["asset"], "dice")
    s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
    stage = Stage(s)
    stage.open()
    s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
    s["cameras"] = stage.cameras()
    stage.know(s)
    got, began = {}, time.monotonic()
    for n, frame in enumerate((20, 30, 20, 40, 5, 20, 40, 41, 55, 41, 30)):
        raw = yield from shot(stage, "side", frame, {}, "%d, %d" % (n, frame), show=True)
        it = stage.source
        say("  frame %d: from before %s, active %s, %s" % (frame, it.recalled, [E.quiet(c.is_active) for c in (it.echo if it.recalled else it.parts)], "first" if frame not in got else "%.2f/%.2f from the first" % pictures.apart(got[frame], raw)))
        got.setdefault(frame, raw)
    began = time.monotonic()
    stage.go(0, {}, None, None)
    stage.source.applied = None
    stage.go(59, {}, None, None)
    say("59 frames, each remembered: %.3f s" % (time.monotonic() - began))
    stage.source.keeps = False
    stage.close()


def earlier(bench, folder, say):
    """Whether a file of an asset as it was before opens beside the asset of today, from the project's Saved folder."""
    import shutil
    full = unreal.Paths.convert_relative_path_to_full
    saved, content = str(full(unreal.Paths.project_saved_dir())), str(full(unreal.Paths.project_content_dir()))
    for source, x in bench.samples.items():
        path = x["asset"]
        if source == "level" or not path.startswith("/Game/"):
            continue
        name = path.rsplit("/", 1)[-1]
        os.makedirs(os.path.join(saved, "ReviewKit/earlier/r1"), exist_ok=True)
        shutil.copy(os.path.join(content, path[len("/Game/"):] + ".uasset"), os.path.join(saved, "ReviewKit/earlier/r1", name + ".uasset"))
        there = "/Temp/ReviewKit/earlier/r1/" + name
        ways = {"load_asset": lambda: unreal.load_asset(there), "with its name": lambda: unreal.load_asset(there + "." + name), "load_object": lambda: unreal.load_object(None, there + "." + name),
                "load_package": lambda: unreal.load_package(there), "ours": lambda: E.load(there)}
        got = {}
        for k, f in ways.items():
            try:
                got[k] = f()
            except Exception as error:
                got[k] = "%s: %s" % (type(error).__name__, str(error)[:90])
        say("%s: %s" % (source, {k: v if isinstance(v, str) else v and "%s %s" % (type(v).__name__, v.get_path_name()) for k, v in got.items()}))
        now = E.load(path)
        say("  another one than today's: %s; exists: %s; not saved: %s" % (E.load(there) != now, E.quiet(E.exists, there), E.quiet(E.uses, there)))
        try:
            s = S.new_setup(source, there, "earlier")
            s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
            stage = Stage(s)
            stage.open()
            for _ in range(3):
                yield
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            say("  its values: %s" % [(v["name"], v["value"]) for v in stage.values(None, folder)][:4])
            stage.close()
        except Exception as error:
            say("  a review of it: %s: %s" % (type(error).__name__, str(error)[:300]))
        yield


def fired(bench, say):
    """What becomes of an effect that is fired in the running game, for each game with a screen, from its first second on."""
    from review_window import game
    level, asset = E.subsystem("LevelEditorSubsystem"), E.load(bench.samples["effect"]["asset"])
    level.editor_request_begin_play()
    began, seen, shots = time.monotonic(), {}, []
    while time.monotonic() - began < 100:
        yield
        for w in game.worlds():
            key, at = w["world"].get_path_name(), game.seconds(w["world"])
            if key not in seen:
                seen[key] = 0
                say("%s is there after %.1f s: screen %s, %.2f s into it" % (w["name"], time.monotonic() - began, w["screen"], at))
            if not w["screen"] or at < [0.0, 1.0, 5.0, 10.0, 1e9][seen[key]]:
                continue
            seen[key] += 1
            spawn = unreal.NiagaraFunctionLibrary.spawn_system_at_location
            for how, one in (("as games do", E.quiet(spawn, w["world"], asset, unreal.Vector(0, 0, 120))), ("not destroyed by itself", E.quiet(spawn, w["world"], asset, unreal.Vector(0, 0, 120), unreal.Rotator(), unreal.Vector(1, 1, 1), False))):
                state = lambda c=one: "none" if not c else "on %s, asset %s, valid %s" % (E.quiet(c.is_active), bool(E.quiet(c.get_asset)), E.quiet(unreal.SystemLibrary.is_valid, c))
                say("  %s, %.2f s in, %s: %s" % (w["name"], at, how, state()))
                if one and how != "as games do":
                    E.quiet(one.activate, True)
                    say("    after activate(): %s" % state())
                shots.append([time.monotonic(), "%s, %.2f s in, %s" % (w["name"], at, how), state, 0])
        for x in shots:
            if x[3] < 2 and time.monotonic() - x[0] > (0.3, 3.0)[x[3]]:
                x[3] += 1
                say("    %s, %.1f s later: %s" % (x[1], time.monotonic() - x[0], x[2]()))
    level.editor_request_end_play()
    for _ in range(30):
        yield
