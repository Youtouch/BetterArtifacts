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
    """Whether the viewport and the window's own camera show an effect alike, in each of the ways to look at what it costs."""
    lib = unreal.AutomationLibrary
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
        seen = {}
        for way in (None, "overdraw", "complexity", "wireframe", "unlit", None):
            stage.see(way)
            stage.look(cam)
            for who in ("the viewport", "our own camera", "our own camera, again"):
                stage.go(20, {}, None, None)
                for _ in range(10):
                    yield
                count += 1
                file, began = os.path.join(folder, "modes-%d.png" % count), time.monotonic()
                (stage.picture if who == "the viewport" else stage.plain_picture)(cam, file, small)
                while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - began < 60:
                    yield
                with open(file, "rb") as f:
                    raw = f.read()
                seen[way, who] = raw
                say("  %s by %s: brightness %s, %d bytes, %s, %.1f s; from the viewport's: %s" % (way or "as in the game", who, pictures.brightness(raw), len(raw), list(raw[16:29]), time.monotonic() - began, pictures.apart(seen[way, "the viewport"], raw)))
    finally:
        E.quiet(lib.set_editor_viewport_view_mode, M.VMI_LIT)
        E.quiet(stage.close)


def quality(bench, folder, say, small):
    """What Unreal's quality levels do to effects: whether the editor takes them from a script, what they change, and how it comes back."""
    lib, world = unreal.SystemLibrary, E.subsystem("UnrealEditorSubsystem").get_editor_world()
    read = lambda n: E.quiet(lib.get_console_variable_int_value, n)
    say("  by itself: sg.EffectsQuality %s, fx.Niagara.QualityLevel %s, sg.ShadowQuality %s" % tuple(map(read, ("sg.EffectsQuality", "fx.Niagara.QualityLevel", "sg.ShadowQuality"))))
    say("  a component: %s" % " ".join(n for n in dir(unreal.NiagaraComponent) if "scalab" in n.lower() or "quality" in n.lower()))
    say("  a system: %s" % " ".join(n for n in dir(unreal.NiagaraSystem) if not n.startswith("_") and ("effect" in n or "scal" in n or "emitter" in n)))
    usual = read("sg.EffectsQuality")
    systems = list(dict.fromkeys([bench.samples["effect"]["asset"]] + [str(a.get_path_name()).split(".")[0] for a in bench.others()]))
    for path in systems[:3] + [x for x in systems if "Shore" in x]:
        line = []
        for how in ("sg.EffectsQuality",):
            for level in (3, 3, 0, 3, 0, 1, 3, 1, 2, 3, 2, 4, 3, 0):  # again and again, as the first times one may not be ready
                lib.execute_console_command(world, "%s %d" % (how, level))
                yield
                it = E.Effect(path, [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
                try:
                    began = time.monotonic()
                    it.go(0, 60, {}, {})
                    it.go(1, 60, {}, {})
                    while it.asleep and time.monotonic() - began < 12:
                        yield
                        it.go(0, 60, {}, {})
                        it.go(1, 60, {}, {})
                    for f in range(2, 46):
                        it.go(f, 60, {}, {})
                        if f % 6 == 0:
                            yield
                    parts = it.counted.get("45") or {}
                    line.append("%s%d: %s%s" % (how[:2], level, sum(parts.values()), " asleep" if it.asleep else ""))
                except Exception as error:
                    line.append("%d NO %s" % (level, " ".join(str(error).split())[:80]))
                finally:
                    E.quiet(it.remove)
            lib.execute_console_command(world, "sg.EffectsQuality %d" % usual)
        say("  %s: %s" % (path.rsplit("/", 1)[-1], "; ".join(line)))
    # one that runs while the level changes
    it = E.Effect(systems[0], [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
    try:
        for f in range(20):
            it.go(f, 60, {}, {})
        yield
        before = dict(it.counted.get("19") or {})
        lib.execute_console_command(world, "sg.EffectsQuality 0")
        for _ in range(5):
            yield
        it.go(20, 60, {}, {})
        yield
        it.go(10, 60, {}, {})
        say("  while it runs: frame 19 had %s, frame 20 on Low %s, back to 10 %s; active %s" % (before, it.counted.get("20"), it.counted.get("10"), [c.is_active() for c in it.parts]))
    finally:
        E.quiet(it.remove)
        lib.execute_console_command(world, "sg.EffectsQuality %d" % usual)
    say("  at the end: sg.EffectsQuality %s, fx.Niagara.QualityLevel %s" % (read("sg.EffectsQuality"), read("fx.Niagara.QualityLevel")))


def scaled(folder, asset, say):
    """A copy of an effect with an effect type of its own, as studios set them up: a quarter of the particles on Low, half on Medium."""
    tools, lib = unreal.AssetToolsHelpers.get_asset_tools(), unreal.EditorAssetLibrary
    for n in ("NiagaraEffectType", "NiagaraEffectTypeFactoryNew", "NiagaraEmitterScalabilitySettings", "NiagaraEmitterScalabilitySettingsArray", "NiagaraPlatformSet"):
        say("  %s: %s" % (n, "there" if hasattr(unreal, n) else "isn't there"))
    try:
        kind = tools.create_asset("FXT_Levels", folder, unreal.NiagaraEffectType, unreal.NiagaraEffectTypeFactoryNew())
        all_, each = unreal.NiagaraEmitterScalabilitySettingsArray(), []
        for mask, scale in ((1, 0.25), (2, 0.5)):
            one = unreal.NiagaraEmitterScalabilitySettings()
            one.import_text("(Platforms=(QualityLevelMask=%d),bScaleSpawnCount=True,SpawnCountScale=%s)" % (mask, scale))
            say("  a setting: %s" % one.export_text()[:200])
            each.append(one)
        all_.set_editor_property("settings", each)
        kind.set_editor_property("emitter_scalability_settings", all_)
        lib.save_loaded_asset(kind)
        system = lib.duplicate_asset(asset, folder + "/NS_Levels")
        system.set_editor_property("effect_type", kind)
        lib.save_loaded_asset(system)
        say("  made %s with %s" % (system.get_path_name(), system.get_editor_property("effect_type")))
        return str(system.get_path_name()).split(".")[0]
    except Exception as e:
        say("  can't be made: %s" % str(e)[:500])
        return None


def staged(bench, folder, say, small):
    """The same through the window's own stage, as a person has it who picks As on Low and goes back."""
    lib, world, path = unreal.SystemLibrary, E.subsystem("UnrealEditorSubsystem").get_editor_world(), bench.samples["effect"]["asset"]
    names = ("sg.EffectsQuality", "fx.Niagara.QualityLevel", "fx.Niagara.GlobalSpawnCountScale", "fx.NiagaraGlobalSpawnCountScale", "r.EmitterSpawnRateScale", "fx.Niagara.Scalability.Enabled")

    def one(level, before, between, how):
        """before: turns between the setting and the start; between: frames in one turn."""
        lib.execute_console_command(world, "sg.EffectsQuality %d" % level)
        for _ in range(before):
            yield
        it = E.Effect(path, [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
        try:
            for f in range(46):
                it.go(f, 60, {}, {})
                if between and f % between == between - 1:
                    yield
            say("  %s, level %d: %d, %d up to there; %s" % (how, level, sum((it.counted.get("45") or {}).values()), sum(sum(x.values()) for x in it.counted.values()), " ".join("%s=%s" % (n.split(".", 1)[1], E.quiet(lib.get_console_variable_float_value, n)) for n in names)))
        finally:
            E.quiet(it.remove)
    for how, before, between in (("as measured before", 1, 6), ("all frames in one turn", 1, 0), ("three turns later, all in one", 3, 0), ("three turns later, six to a turn", 3, 6), ("at once", 0, 0)):
        for level in (3, 3, 0, 0, 3, 3):
            yield from one(level, before, between, how)
    made = scaled("/Game/Levels", bench.samples["effect"]["asset"], say)
    for level in (3, 3, 0, 0, 1, 1, 3, 3) if made else ():
        lib.execute_console_command(world, "sg.EffectsQuality %d" % level)
        yield
        it = E.Effect(made, [0.0, 0.0, 120.0], [0.0, 0.0, 0.0])
        for f in range(46):
            it.go(f, 60, {}, {})
            if f % 6 == 5:
                yield
        say("  one that has less on lower levels, level %d: %d, %d up to there" % (level, sum((it.counted.get("45") or {}).values()), sum(sum(x.values()) for x in it.counted.values())))
        E.quiet(it.remove)
    for path in [x for x in [made] if x] + [bench.samples["effect"]["asset"]] + [str(a.get_path_name()).split(".")[0] for a in bench.others()][:1]:
        s = S.new_setup("effect", path, "levels")
        s.update(at=[0.0, 0.0, 120.0], turn=[0.0, 0.0, 0.0])
        stage = Stage(s)
        try:
            stage.open()
            s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
            stage.know(s)
            for way in (None, "low", None, "low", "medium", "high", "low", "high", None):
                stage.see(way)
                turns, began = 0, time.monotonic()
                stage.go(45, {}, None, None)
                while stage.again() and time.monotonic() - began < 15:
                    yield
                    turns += 1
                    stage.go(45, {}, None, None)
                got = stage.counts() or {}
                say("  %s %s: %s on frame 45, %d up to there, after %d turns; the editor has %s" % (path.rsplit("/", 1)[-1], way or "as it is", sum((got.get("45") or {}).values()), sum(sum(x.values()) for x in got.values()), turns, stage.quality()))
                yield
        finally:
            E.quiet(stage.close)
        say("  closed: %s" % stage.quality())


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
