# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What Unreal gives a script of how a model is made: its triangles with their places in the texture, how close together the texture's points are on
it, its collision, and the pictures of its color, its normals and its roughness alone. Prints names, counts and our own test scene."""
import base64
import os
import time

import unreal

from review_kit_core import pictures
from review_kit_core import setup as S
from review_window import editor as E
from review_window import stage as stage_
from review_window.stage import Stage

MODES = (("base", "VMI_VISUALIZE_BUFFER", "BaseColor"), ("rough", "VMI_VISUALIZE_BUFFER", "Roughness"), ("normal", "VMI_VISUALIZE_BUFFER", "WorldNormal"), ("metal", "VMI_VISUALIZE_BUFFER", "Metallic"),
         ("seen", "VMI_COLLISION_VISIBILITY", ""), ("walked", "VMI_COLLISION_PAWN", ""), ("dense", "VMI_MATERIAL_TEXTURE_SCALE_ACCURACY", ""), ("uv", "VMI_MESH_UV_DENSITY_ACCURACY", ""), ("needed", "VMI_REQUIRED_TEXTURE_RESOLUTION", ""),
         ("lods", "VMI_LOD_COLORATION", ""), ("nanite", "VMI_VISUALIZE_NANITE", ""), ("unlit", "VMI_UNLIT", ""))


def steps(bench, folder, say, small):
    def timed(what, f):
        began = time.perf_counter()
        try:
            got = f()
        except Exception as error:
            say("    %s: %s: %s" % (what, type(error).__name__, str(error)[:300]))
            return None
        say("    %s: %.1f ms" % (what, 1000 * (time.perf_counter() - began)))
        return got
    say("  view modes: %s" % " ".join(n for n in dir(unreal.ViewModeIndex) if n.startswith("VMI")))
    say("  captures: %s" % " ".join(n for n in dir(unreal.SceneCaptureSource) if n.startswith("SCS")))
    for lib in ("ProceduralMeshLibrary", "StaticMeshEditorSubsystem", "EditorStaticMeshLibrary", "GeometryScript_MeshUVFunctions", "GeometryScript_AssetUtils", "SkeletalMeshEditorSubsystem", "StaticMeshDescription", "MaterialEditingLibrary"):
        say("  %s: %s" % (lib, " ".join(n for n in dir(getattr(unreal, lib, None)) if not n.startswith("_") and any(k in n for k in ("uv", "section", "collision", "texture", "description", "triangle", "statistics", "polygon", "copy")))[:1500] if hasattr(unreal, lib) else "no"))
    say("  a static mesh: %s" % " ".join(n for n in dir(unreal.StaticMesh) if not n.startswith("_") and any(k in n for k in ("uv", "num", "section", "collision", "body", "bound", "nanite", "material", "description"))))
    yield
    path = bench.samples["model"]["asset"]
    meshes = [path] + [str(d.package_name) for d in E.quiet(unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_class, unreal.TopLevelAssetPath("/Script/Engine", "StaticMesh"), False) or []][:400:20]
    for p in meshes:
        mesh = E.load(p)
        if not mesh:
            continue
        lib, slots = getattr(unreal, "ProceduralMeshLibrary", None), list(mesh.get_editor_property("static_materials"))
        say("  %s: %d slots, %s sections, LODs %s, UV channels %s, nanite %s" % (p.rsplit("/", 1)[-1] if p == path else "one of Unreal's", len(slots), E.quiet(mesh.get_num_sections, 0), E.quiet(mesh.get_num_lods), E.quiet(E.subsystem("StaticMeshEditorSubsystem").get_num_uv_channels, mesh, 0), E.quiet(mesh.get_editor_property, "nanite_settings") is not None))
        for n in range(min(4, E.quiet(mesh.get_num_sections, 0) or 0)):
            got = timed("section %d" % n, lambda: lib.get_section_from_static_mesh(mesh, 0, n)) if lib else None
            if got:
                points, tris, normals, uvs, tangents = got
                say("      %d points, %d corners, %d places; the first: %s %s %s" % (len(points), len(tris), len(uvs), (round(points[0].x, 1), round(points[0].y, 1), round(points[0].z, 1)), list(tris)[:3], (round(uvs[0].x, 4), round(uvs[0].y, 4))) if len(points) else "      nothing")
                timed("      its places as numbers", lambda: [(v.x, v.y) for v in uvs])
                timed("      its places as tuples", lambda: [v.to_tuple() for v in uvs])
            slot = slots[n].get_editor_property("material_interface") if n < len(slots) else None
            used = timed("      the textures of its material", lambda: list(unreal.MaterialEditingLibrary.get_material_used_textures(slot) if hasattr(unreal.MaterialEditingLibrary, "get_material_used_textures") else unreal.MaterialEditingLibrary.get_used_textures(slot))) if slot else None
            say("      %s" % [(type(t).__name__, E.quiet(t.blueprint_get_size_x), E.quiet(t.blueprint_get_size_y)) for t in used or []][:6])
        yield
    s = S.new_setup("model", path, "inspect")
    s.update(at=[0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
    usual = stage_.WAYS
    stage_.WAYS = usual + tuple((id_, id_, id_, mode, ()) for id_, mode, _ in MODES)
    stage, lib, world = Stage(s), unreal.SystemLibrary, E.subsystem("UnrealEditorSubsystem").get_editor_world()
    try:
        stage.open()
        s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
        stage.know(s)
        s["cameras"] = stage.cameras()
        stage.know(s)
        cam, count, none = [c["id"] for c in s["cameras"] if c["on"]][0], 0, None
        for way, mode, buffer in ((None, "", ""),) + MODES + ((None, "", ""),):
            if mode and not hasattr(unreal.ViewModeIndex, mode):
                say("  no %s" % mode)
                continue
            if buffer:
                lib.execute_console_command(world, "r.BufferVisualizationTarget %s" % buffer)
            stage.see(way)
            stage.look(cam)
            stage.go(0, {}, None, None)
            for _ in range(12):
                yield
            count += 1
            file, began = os.path.join(folder, "inspect-%d.png" % count), time.monotonic()
            stage.picture(cam, file, small)
            while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 90:
                yield
            if not os.path.exists(file):
                say("  %s: no picture" % way)
                continue
            raw = open(file, "rb").read()
            none = none or raw
            say("  %s %s: brightness %s, %.1f s, apart from the usual %s" % (way, buffer, pictures.brightness(raw), time.monotonic() - began, pictures.apart(none, raw)))
            say("PIC %s %s" % (way or "usual%d" % count, base64.b64encode(raw).decode()))
        # our own camera, with what it can take
        for name in ("SCS_BASE_COLOR", "SCS_NORMAL"):
            if not hasattr(unreal.SceneCaptureSource, name):
                continue
            stage.see(None)
            lens = stage_.Lens(world, small, ())
            try:
                eye = next((getattr(lens, k) for k in dir(lens) if isinstance(getattr(lens, k, None), unreal.SceneCaptureComponent2D)), None)
                say("  our camera: %s" % [k for k in dir(lens) if not k.startswith("__")])
                if eye:
                    eye.set_editor_property("capture_source", getattr(unreal.SceneCaptureSource, name))
                    file = os.path.join(folder, "lens-%s.png" % name)
                    lens.picture(stage.view_of(cam), file, None)
                    yield
                    raw = open(file, "rb").read()
                    say("  %s: brightness %s" % (name, pictures.brightness(raw)))
                    say("PIC %s %s" % (name.lower().replace("_", ""), base64.b64encode(raw).decode()))
            except Exception as error:
                say("  %s: %s: %s" % (name, type(error).__name__, str(error)[:300]))
            finally:
                lens.remove()
    finally:
        stage_.WAYS = usual
        E.quiet(stage.close)
