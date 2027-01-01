"""What Unreal can say about the cost of an asset: how many particles each part of an effect has on each frame, what a material's program weighs,
what textures and models take up, and whether a picture can show where things are drawn over each other."""
import os
import time

import unreal

from review_window import editor as E
from review_window.stage import Stage
from review_kit_core import pictures, setup as S

MS = lambda took: "%.2f ms" % (1000 * took)


def modes(bench, folder, say, small):
    """Which call changes the view mode of the viewport that the pictures are taken of, also while it looks through a camera."""
    level, lib = E.subsystem("LevelEditorSubsystem"), unreal.AutomationLibrary
    say("  LevelEditorSubsystem: %s" % " ".join(n for n in dir(level) if "view" in n.lower()))
    say("  UnrealEditorSubsystem: %s" % " ".join(n for n in dir(E.subsystem("UnrealEditorSubsystem")) if "view" in n.lower()))
    for n in ("get_editor_active_viewport_view_mode", "set_editor_active_viewport_view_mode", "set_editor_viewport_view_mode"):
        say("  %s: %s" % (n, " ".join(str(getattr(lib, n).__doc__).split())[:400]))
    x = bench.samples["effect"]
    s = S.new_setup("effect", x["asset"], "look")
    s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
    stage, M = Stage(s), unreal.ViewModeIndex
    try:
        stage.open()
        s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
        stage.know(s)
        s["cameras"] = stage.cameras()
        stage.know(s)
        cam, count = [c["id"] for c in s["cameras"] if c["on"]][0], 0
        every = [("as it is", lambda: None), ("active, overdraw", lambda: lib.set_editor_active_viewport_view_mode(M.VMI_QUAD_OVERDRAW)), ("active, lit", lambda: lib.set_editor_active_viewport_view_mode(M.VMI_LIT)),
                 ("all, overdraw", lambda: lib.set_editor_viewport_view_mode(M.VMI_QUAD_OVERDRAW)), ("active, lit after all", lambda: lib.set_editor_active_viewport_view_mode(M.VMI_LIT)), ("all, lit", lambda: lib.set_editor_viewport_view_mode(M.VMI_LIT)),
                 ("console, overdraw", lambda: unreal.SystemLibrary.execute_console_command(E.any_world(), "viewmode quadoverdraw")), ("console, lit", lambda: unreal.SystemLibrary.execute_console_command(E.any_world(), "viewmode lit"))]
        for through in (None, cam):
            stage.look(through)
            say("  the viewport looks through %s" % through)
            for name, do in every:
                try:
                    do()
                except Exception as error:
                    say("  %s: NO %s" % (name, " ".join(str(error).split())[:200]))
                    continue
                for note in ("", ", asked to draw"):
                    if note:
                        level.editor_invalidate_viewports()
                    stage.go(20, {}, None, None)
                    for _ in range(10):
                        yield
                    count += 1
                    file, began = os.path.join(folder, "modes-%d.png" % count), time.monotonic()
                    stage.picture(cam, file, small)
                    while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
                        yield
                    with open(file, "rb") as f:
                        raw = f.read()
                    say("  %s%s: %s, active pane %s, brightness %.2f, %d bytes" % (name, note, E.quiet(lib.get_editor_active_viewport_view_mode), E.quiet(level.get_active_viewport_config_key), pictures.brightness(raw) or -1, len(raw)))
        # and the camera of our own, which takes them where no viewport is in sight
        from review_window.game import Lens
        say("  a camera's own: %s" % " ".join(n for n in dir(unreal.SceneCaptureComponent2D) if "flag" in n or "view_mode" in n or "capture_s" in n))
        say("  EngineShowFlagsSetting: %s" % " ".join(n for n in dir(unreal.EngineShowFlagsSetting) if "flag" in n or "enab" in n))
        stage.go(20, {}, None, None)
        for flags in ({}, {"QuadOverdraw": True}, {"ShaderComplexity": True}, {"ShaderComplexity": True, "QuadOverdraw": True}, {"ShaderComplexityWithQuadOverdraw": True}, {"Wireframe": True}, {"Lighting": False}, {"Lighting": False, "PostProcessing": False}):
            lens = Lens(E.subsystem("UnrealEditorSubsystem").get_editor_world(), small)
            try:
                lens.camera.set_editor_property("show_flag_settings", [unreal.EngineShowFlagsSetting(show_flag_name=n, enabled=on) for n, on in flags.items()])
                for turn in range(2):
                    file = os.path.join(folder, "lens-%d-%s.png" % (turn, "-".join(flags)))
                    lens.picture(stage.view_of(cam), file)
                    with open(file, "rb") as f:
                        raw = f.read()
                    say("  our own camera with %s: brightness %.2f, %d bytes" % (flags, pictures.brightness(raw) or -1, len(raw)))
                    for _ in range(5):
                        yield
            except Exception as error:
                say("  our own camera with %s: NO %s" % (flags, " ".join(str(error).split())[:200]))
            finally:
                E.quiet(lens.remove)
    finally:
        E.quiet(lib.set_editor_viewport_view_mode, M.VMI_LIT)
        E.quiet(stage.close)


def steps(bench, folder, say, small):
    for name, wanted in (("NiagaraSimCache", ""), ("MaterialEditingLibrary", "statist"), ("MaterialStatistics", "num"), ("Texture", "size"), ("Texture2D", "size"), ("SkeletalMeshEditorSubsystem", "num"), ("StaticMeshEditorSubsystem", "num"),
                         ("AutomationLibrary", "view"), ("NiagaraSystem", ""), ("NiagaraComponent", "partic"), ("NiagaraPythonEmitter", ""), ("ViewModeIndex", ""), ("SceneCaptureComponent2D", "show"), ("EditorStaticMeshLibrary", "num")):
        it = getattr(unreal, name, None)
        say("  %s: %s" % (name, " ".join(n for n in dir(it) if wanted in n.lower() and not n.startswith("_"))[:900] if it else "isn't there"))
    systems = list(dict.fromkeys([str(a.get_path_name()).split(".")[0] for a in bench.others()] + [bench.samples["effect"]["asset"]]))
    for path in systems[:30]:
        it = E.Effect(path, [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
        try:
            for f in range(121):
                it.go(f, 60, {}, {})
                if f % 4 == 0:
                    yield
            lines, read, n = {}, 0.0, 0
            for f in range(0, 121, 10):
                for cache in it.past.get(f) or []:
                    if not cache:
                        continue
                    for who in cache.get_emitter_names():
                        at = time.perf_counter()
                        got = E.quiet(cache.read_position_attribute, "Position", who, False, 0)
                        read += time.perf_counter() - at
                        n += 1
                        lines.setdefault(str(who), []).append("-" if got is None else str(len(got)))
            say("  %s: %s; %s for one%s" % (path.rsplit("/", 1)[-1], "; ".join("%s %s" % (k, " ".join(v)) for k, v in lines.items())[:600], MS(read / max(1, n)), "; it never started" if it.asleep else ""))
            cache = next((c for c in (it.past.get(60) or []) if c), None)
            if cache:
                who = cache.get_emitter_names()[0]
                for how, what in (("read_vector2_attribute", "SpriteSize"), ("read_float_attribute", "RibbonWidth"), ("read_vector_attribute", "Scale"), ("read_int_attribute", "UniqueID"), ("read_color_attribute", "Color")):
                    got = E.quiet(getattr(cache, how), what, who, 0)
                    say("    %s %s: %s" % (who, what, "nothing" if got is None else "%d, %s" % (len(got), str(got[0])[:90] if len(got) else "")))
        except Exception as error:
            say("  %s: NO %s: %s" % (path, type(error).__name__, " ".join(str(error).split())[:200]))
        finally:
            E.quiet(it.remove)
        for _ in range(5):
            yield
    lib = unreal.MaterialEditingLibrary
    reg = unreal.AssetRegistryHelpers.get_asset_registry()
    for kind, count in (("Material", 8), ("MaterialInstanceConstant", 6)):
        for a in list(reg.get_assets_by_class(unreal.TopLevelAssetPath("/Script/Engine", kind)) or [])[:count]:
            one, at = a.get_asset(), time.perf_counter()
            try:
                got = lib.get_statistics(one)
                say("  %s %s: %s, %s" % (kind, a.asset_name, {n: E.quiet(got.get_editor_property, n) for n in dir(got) if n.startswith("num")}, MS(time.perf_counter() - at)))
            except Exception as error:
                say("  %s %s: NO %s" % (kind, a.asset_name, str(error)[:200]))
            yield
    for kind in ("Texture2D", "SkeletalMesh", "StaticMesh"):
        for a in list(reg.get_assets_by_class(unreal.TopLevelAssetPath("/Script/Engine", kind)) or [])[:4]:
            one = a.get_asset()
            sm = E.subsystem("SkeletalMeshEditorSubsystem") if kind == "SkeletalMesh" else E.subsystem("StaticMeshEditorSubsystem") if kind == "StaticMesh" else None
            say("  %s %s: %s" % (kind, a.asset_name, {n: E.quiet(f) for n, f in (
                ("memory", lambda: one.blueprint_get_memory_size()), ("vertices", lambda: sm.get_num_verts(one, 0)), ("lods", lambda: sm.get_lod_count(one)), ("triangles", lambda: one.get_num_triangles(0)),
                ("vertices of a model", lambda: sm.get_number_verts(one, 0)), ("sections", lambda: sm.get_num_sections(one, 0)), ("bounds", lambda: str(one.get_bounds())[:80])) if sm or n == "memory"}))
            yield
    # a picture of where things are drawn over each other
    x = bench.samples["effect"]
    s = S.new_setup("effect", x["asset"], "look")
    s.update(at=x.get("at") or [0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
    stage = Stage(s)
    try:
        stage.open()
        s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
        stage.know(s)
        s["cameras"] = stage.cameras()
        stage.know(s)
        cam = [c["id"] for c in s["cameras"] if c["on"]][0]
        modes = [None] + [m for m in dir(unreal.ViewModeIndex) if "QUAD" in m or "COMPLEX" in m or "OVERDRAW" in m]
        say("  ways to look: %s" % modes)
        for mode in modes + [None]:
            E.quiet(unreal.AutomationLibrary.set_editor_viewport_view_mode, getattr(unreal.ViewModeIndex, mode or "VMI_LIT"))
            for n in range(2):
                stage.go(20, {}, None, None)
                for _ in range(10):
                    yield
                file, began = os.path.join(folder, "cost-%s-%d.png" % (mode, n)), time.monotonic()
                stage.picture(cam, file, small)
                while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
                    yield
                if os.path.exists(file):
                    with open(file, "rb") as f:
                        raw = f.read()
                    say("  seen as %s: brightness %s, %d bytes, %.1f s" % (mode, pictures.brightness(raw), len(raw), time.monotonic() - began))
                else:
                    say("  seen as %s: no picture" % mode)
    finally:
        E.quiet(unreal.AutomationLibrary.set_editor_viewport_view_mode, unreal.ViewModeIndex.VMI_LIT)
        E.quiet(stage.close)
