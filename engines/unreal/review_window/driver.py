# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Unreal's side of the contract (review_kit_core/engine.py): everything the review process asks of the editor."""
import math
import os
import time
import warnings

import unreal

import review_kit_bridge as rk

from review_kit_core import engine
from review_kit_core import setup as S
from review_kit_core.files import quiet
from review_kit_core.proof import section
from review_kit_core.setup import Problem

from . import editor, facts, game, graph, things
from .editor import M, forward, open_level, rotator, subsystem, viewport_view
from .stage import Stage, check_out

PATIENT = 1.0  # seconds to wait for a picture that was just read
MOST_ASKED = 300  # files that source control is asked about before a review goes out
HINTS = {"screen": "Texts, bars and variables come from the screen by themselves. ", "material": "Values come from the material by themselves. ", "sound": "Volume and pitch are always here, and the inputs of a MetaSound come by themselves. ",
         "data": "Its values come by themselves. ",
         "effect": "Values come from the effect by themselves. ", "game": "Values come from the effect by themselves. "}


MOST_TRIANGLES = 400000  # of a model whose places in the texture are read: a heavier one would hold the editor up


class SourceControl(engine.Control):
    def __init__(self, it):
        self.it, self.name = it, str(quiet(it.current_provider) or "source control")
        self.pushes = self.name.startswith("Git")
        self.in_parts = self.name in ("Perforce", "Subversion")  # Git can only get everything at once: that is not ours to start

    def reach(self):
        # Unreal keeps what was typed into its source control window here, for this person and this project
        saved = str(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_saved_dir()))
        kept = section([os.path.join(saved, "Config", d, "SourceControlSettings.ini") for d in ("WindowsEditor", "LinuxEditor", "MacEditor")], "PerforceSourceControl.PerforceSourceControlSettings")
        if kept.get("usep4config", "").lower() == "true":
            return []
        return [x for flag, k in (("-p", "port"), ("-u", "username"), ("-c", "workspace"), ("-H", "hostoverride")) if kept.get(k) for x in (flag, kept[k])]

    def not_submitted(self, assets):
        packages = []
        for a in assets:
            packages += [p for p in editor.uses(a) if p not in packages]
        states = quiet(self.it.query_file_states, packages[:MOST_ASKED], True) or []
        mine = lambda s: s.is_checked_out and not self.pushes  # Unreal calls every file checked out that Git has
        return [p.rsplit("/", 1)[-1] for p, s in zip(packages, states) if s.is_valid and (s.is_added or s.is_modified or mine(s) or not s.is_source_controlled)]

    def wrong(self, went_well):
        return "" if went_well else str(self.it.last_error_msg()) or "it gave no reason"

    def add(self, files):
        return self.wrong(self.it.mark_files_for_add(files, True))

    def submit(self, files, words):
        return self.wrong(self.it.check_in_files(files, words, True))

    def latest(self, folder):
        return self.wrong(self.it.sync_file(folder, True))


class Unreal(engine.Engine):
    name = "Unreal"
    sources = S.SOURCES
    extensions = ("Content/Python/review_extensions", "Plugins/**/Content/Python/review_extensions")
    patient = PATIENT

    # ---------- the editor ----------
    def project(self):
        full = unreal.Paths.convert_relative_path_to_full
        return {"name": os.path.splitext(os.path.basename(str(unreal.Paths.get_project_file_path())))[0], "folder": full(unreal.Paths.project_dir()), "saved": full(unreal.Paths.project_saved_dir())}

    def user(self):
        return str(unreal.SystemLibrary.get_platform_user_name())

    def language(self):
        return str(unreal.InternationalizationLibrary.get_current_language())

    def log(self, text, bad=False):
        (unreal.log_error if bad else unreal.log)("Review: %s" % text)

    def ask(self, title, text, then):
        then(unreal.EditorDialog.show_message(title, text, unreal.AppMsgType.YES_NO) == unreal.AppReturnType.YES)

    def show(self, address):
        unreal.SystemLibrary.launch_url(address)

    # ---------- what there is ----------
    def selected(self):
        return editor.selection()

    def chosen(self, source=None):
        return editor.chosen(source)

    def things(self, files=None):
        return editor.several(files)

    def thing(self, asset, source=None):
        return editor.thing(asset, source)

    def exists(self, asset):
        return editor.exists(asset)

    def level(self):
        return dict(zip(("asset", "name"), open_level()))

    def view(self):
        return viewport_view()

    def cameras(self):
        return editor.level_cameras()

    def bring_here(self, setup):
        v, was, turn = viewport_view(), setup["at"], setup["turn"]
        d = forward(rotator(*v["turn"]))
        by = v["turn"][1] - turn[1] if setup["source"] == "effect" else 0.0
        at, cameras = [v["at"][i] + d[i] * max(3 * M, setup.get("far") or 0) for i in range(3)], []
        for c in setup["cameras"]:
            x, y, z = (c["view"]["at"][i] - was[i] for i in range(3))
            a, t = math.radians(by), c["view"]["turn"]  # what was ahead is now there
            view = dict(c["view"], at=[at[0] + x * math.cos(a) - y * math.sin(a), at[1] + x * math.sin(a) + y * math.cos(a), at[2] + z], turn=[t[0], t[1] + by, t[2]])
            cameras.append(dict({k: x for k, x in c.items() if k != "actor"}, view=view))
        return {"at": at, "turn": [turn[0], turn[1] + by, turn[2]], "cameras": cameras}

    def mark(self, asset, here=False):
        return editor.fingerprint(asset, level=None if here else "")

    def marks(self, asset):
        return editor.marks(asset)

    def keep_lists(self, lists):
        """As Unreal's own collections, of the kind that only this person has."""
        with warnings.catch_warnings(action="ignore", category=DeprecationWarning):  # 5.8 calls these old, and names others for them that Python doesn't have
            self.collect(unreal.get_engine_subsystem(unreal.AssetTagsSubsystem), lists)

    @staticmethod
    def collect(tags, lists):
        for name, assets in lists.items():
            there = {str(x.package_name) for x in tags.get_assets_in_collection(name)} if tags.collection_exists(name) else None
            if there is None:
                if not assets or not tags.create_collection(name, unreal.CollectionShareType.LOCAL):
                    continue
                there = set()
            for asset in there ^ set(assets):
                data = editor.quiet(unreal.EditorAssetLibrary.find_asset_data, asset)
                if data and data.is_valid():
                    (tags.remove_asset_data_from_collection if asset in there else tags.add_asset_data_to_collection)(name, data)

    def standing(self):
        return editor.standing()

    def file_of(self, asset):
        return editor.file_of_package(asset.split(".")[0])

    def earlier(self, asset, id):
        return editor.earlier(asset, id)

    compares = True
    textures = True

    def differences(self, old, new, was):
        editor.differences(old, new, was)

    def graphs(self, asset, folder):
        it = editor.load(asset)
        read = graph.graphs if isinstance(it, unreal.Blueprint) else graph.material if isinstance(it, (unreal.Material, unreal.MaterialFunction)) else None
        graph.ask[0] = lambda path: editor.object_text(quiet(editor.load, path), folder)
        return read(editor.object_text(it, folder)) if read else None

    tells = True

    def facts(self, asset, folder):
        it = editor.load(asset)
        if isinstance(it, unreal.Texture):  # its text has the whole picture in it
            return [("Texture", editor.set_in(it))]
        graph.ask[0] = lambda path: editor.object_text(quiet(editor.load, path), folder)
        return facts.facts(editor.object_text(it, folder))

    opens = True

    def open_it(self, asset):
        if not quiet(editor.subsystem("AssetEditorSubsystem").open_editor_for_assets, [editor.load(asset)]):
            raise Problem("Unreal has no editor for it.")

    def go_to(self, id, view=None):
        editor.go_to(id, view)

    def under(self, view, x, y, shape):
        return editor.under(view, x, y, shape)

    def uses(self, asset):
        return editor.uses(asset)

    def not_saved(self, asset):
        dirty = editor.unsaved()
        return [p.rsplit("/", 1)[-1] for p in editor.uses(asset) if p in dirty]

    # ---------- a review ----------
    def stage(self, setup):
        return Stage(setup)

    def hint(self, source):
        return HINTS.get(source, "")

    def smaller(self, png, keep=False):
        """A tenth of the size."""
        jpg = png[:-4] + ".jpg"

        def make():
            texture = unreal.RenderingLibrary.import_file_as_texture2d(editor.any_world(), png)
            options = unreal.ImageWriteOptions(format=unreal.DesiredImageFormat.JPG, compression_quality=82, overwrite_file=True, async_=False)
            end = time.monotonic() + self.patient
            while texture:
                try:
                    return unreal.ImageWriteBlueprintLibrary.export_to_disk(texture, jpg, options)
                except Exception:  # "Invalid texture supplied": Unreal's drawing thread hasn't come to it yet
                    if time.monotonic() > end:
                        return None
                    time.sleep(0.004)
        quiet(make)
        # an Unreal that never makes one may not hold up a hand over with hundreds of pictures
        self.patient = PATIENT if os.path.exists(jpg) else self.patient / 2
        if os.path.exists(jpg) and os.path.getsize(jpg) > 0:
            if not keep:
                quiet(os.remove, png)
            return jpg
        return png

    # ---------- the running game ----------
    def game(self):
        running = game.worlds()
        return {"running": [w["world"].get_path_name() for w in running], "words": game.describe(running), "warn": game.APART if game.apart() else ""}

    def start_game(self):
        subsystem("LevelEditorSubsystem").editor_request_begin_play()

    def watch(self):
        return game.Heard(game.worlds())

    def catch(self, asset, folder, frames, fps, size, values=None, kinds=None, now=False):
        return game.Catch(game.worlds(), asset, folder, frames, fps, size, values, kinds, now)

    # ---------- the project ----------
    def write(self, values, title):
        old = rk.apply_values(values, save=False, transaction=title)
        return [n for n in values if n not in old]

    def page_values(self, doc):
        return rk._feedback_values(doc)[1:]

    def check_out(self, files):
        check_out(files)

    def control(self):
        it = getattr(unreal, "SourceControl", None)
        return SourceControl(it) if it and quiet(it.is_enabled) and quiet(it.is_available) else None

    def layout(self, path, folder):
        mesh = editor.load(path)
        if not isinstance(mesh, unreal.StaticMesh) or not hasattr(unreal, "ProceduralMeshLibrary") or not 0 < (quiet(mesh.get_num_triangles, 0) or 0) <= MOST_TRIANGLES:
            return None
        lib, slots, out = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem), list(mesh.get_editor_property("static_materials")), {}
        for n in range(mesh.get_num_sections(0)):
            points, corners, normals, places, tangents = unreal.ProceduralMeshLibrary.get_section_from_static_mesh(mesh, 0, n)
            at = quiet(lib.get_lod_material_slot, mesh, 0, n)
            at = at if isinstance(at, int) and 0 <= at < len(slots) else min(n, len(slots) - 1)
            slot = slots[at] if slots else None
            x = out.setdefault(at, {"name": str(slot.get_editor_property("material_slot_name")) if slot else "", "points": [], "corners": [], "places": [], "texture": things.largest_texture(slot.get_editor_property("material_interface")) if slot else None})
            first = len(x["points"])
            x["corners"] += [first + c for c in corners]
            x["points"] += [(v.x, v.y, v.z) for v in points]
            x["places"] += [(v.x, v.y) for v in places]
        return list(out.values())

    def measured(self, path):
        asset = editor.load(path)
        if isinstance(asset, unreal.StaticMesh):
            lib = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
            return {"triangles": quiet(asset.get_num_triangles, 0), "vertices": quiet(lib.get_number_verts, asset, 0), "materials": quiet(lib.get_number_materials, asset)}
        if isinstance(asset, unreal.SkeletalMesh):
            return {"vertices": quiet(unreal.get_editor_subsystem(unreal.SkeletalMeshEditorSubsystem).get_num_verts, asset, 0), "materials": len(quiet(asset.get_editor_property, "materials") or [])}
        if isinstance(asset, unreal.Texture2D):
            return {"texture": max(quiet(asset.blueprint_get_size_x) or 0, quiet(asset.blueprint_get_size_y) or 0), "memory": (quiet(asset.blueprint_get_memory_size) or 0) / 1048576.0}
        if isinstance(asset, unreal.MaterialInterface):
            return things.weight_of(asset)
        if isinstance(asset, unreal.SoundBase):
            return {"seconds": quiet(asset.get_editor_property, "duration")}
        return {}

    def validate(self, path):
        """Unreal's own Data Validation, with the rules a studio wrote for it."""
        asset = editor.load(path)
        if not asset:
            return None
        validator = quiet(unreal.get_editor_subsystem, unreal.EditorValidatorSubsystem) if hasattr(unreal, "EditorValidatorSubsystem") else None
        got = quiet(validator.is_object_valid, asset, unreal.DataValidationUsecase.MANUAL) if validator else None
        if not got:
            return {"looked": False, "bad": [], "warn": []}
        result, errors, warnings = got
        bad = [str(e) for e in errors] or (["Data Validation says it is not valid"] if result == unreal.DataValidationResult.INVALID else [])
        return {"looked": result != unreal.DataValidationResult.NOT_VALIDATED, "bad": bad, "warn": [str(w) for w in warnings]}

    def check(self, folder, report, agent, say):
        from .check import Check
        return Check(folder, report, agent, say)
