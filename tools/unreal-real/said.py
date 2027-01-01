# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""How every kind of asset reads as Unreal's own text, to say in words what changed in one: how long it is, whether it is the same twice, and
where its bulk is. Only the names of Unreal's classes and properties and counts, never what an asset of Unreal has in them."""
import collections
import os
import re
import time

import unreal

from review_window import editor as E, graph

OWN = ("effect", "picture", "model", "material", "sound", "sequence", "animation", "screen", "data")


def tree(it, deep=0):
    yield deep, it
    for x in it.inside.values():
        yield from tree(x, deep + 1)


def bulk(text):
    """Which properties take the room: [(bytes, name)]"""
    sizes = collections.Counter()
    for line in text.splitlines():
        name, is_, value = line.strip().partition("=")
        sizes[re.sub(r"\d+", "#", name)[:60] if is_ else line.strip()[:22]] += len(line)
    return sizes.most_common(14)


def steps(bench, folder, say):
    if "told" in os.environ.get("RK_LOOK", ""):
        return (yield from told(bench, folder, say))
    for kind in OWN:
        if kind not in bench.samples:
            continue
        asset = E.load(bench.samples[kind]["asset"])
        at = time.monotonic()
        text = E.object_text(asset, folder)
        took, again = time.monotonic() - at, E.object_text(asset, folder)
        a, b = text.splitlines(), again.splitlines()
        say("  %s: %d KB in %.2f s, %d of %d lines are others the second time" % (kind, len(text) // 1024, took, sum(x != y for x, y in zip(a, b)) + abs(len(a) - len(b)), len(a)))
        say("    bulk: %s" % bulk(text))
        yield
    top = graph.read(E.object_text(E.load(bench.samples["effect"]["asset"]), folder))
    seen = collections.Counter()
    for deep, x in tree(top):
        seen[x.cls] += 1
        if seen[x.cls] <= 2 and deep < 5:
            say("    %s%s: %s" % ("  " * deep, x.cls or "(named only)", ", ".join("%s (%d)" % (re.sub(r"\(\d+\)", "(#)", k), len(v)) for k, v in list(x.more.items())[:45])))
    say("    classes: %s" % dict(seen.most_common(60)))
    for deep, x in tree(top):
        got = x.get("RapidIterationParameters")
        if got:
            say("    %s %s: %s" % (x.cls, x.name, re.findall(r'Name="?([^",)]+)', got)[:40]))
            say("      its shape: %s" % re.sub(r'Name="?[^",)]+"?', "Name", got)[:500])
            break
    for deep, x in tree(top):
        if x.cls == "NiagaraNodeFunctionCall":
            say("    a call: %s" % {k: v[:120] for k, v in x.more.items()})
            say("      its pins: %s" % [{k: v[:60] for k, v in p.items()} for p in x.pins[:3]])
            break
    # one of every kind that Unreal brings along
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    first = {}
    for d in registry.get_all_assets():
        first.setdefault(str(d.asset_class_path.asset_name), str(d.package_name))
    rows, none, wrong = [], [], []
    for n, (cls, path) in enumerate(sorted(first.items())):
        if cls in ("World", "ObjectRedirector", "MapBuildDataRegistry", "Landmass"):
            continue
        say("  reading %s" % cls) if n % 20 == 0 else None
        try:
            asset = E.load(path)
            if not asset:
                continue
            at = time.monotonic()
            text = E.object_text(asset, folder)
            took = time.monotonic() - at
            if not text:
                none.append(cls)
                continue
            a, b = text.splitlines(), E.object_text(asset, folder).splitlines()
            other = [x.strip().partition("=")[0][:50] for x, y in zip(a, b) if x != y]
            rows.append((len(text) // 1024, round(took, 2), cls, len(a), collections.Counter(re.sub(r"\d+", "#", o) for o in other).most_common(3)))
        except Exception as error:
            wrong.append("%s: %s" % (cls, str(error)[:120]))
        yield
    rows.sort(reverse=True)
    say("  %d kinds have a text, %d have none: %s" % (len(rows), len(none), none))
    say("  the longest (KB, s, kind, lines): %s" % [r[:4] for r in rows[:25]])
    say("  not the same twice: %s" % [(r[2], r[4]) for r in rows if r[4]])
    say("  hardly any: %s" % [(r[2], r[3]) for r in rows if r[3] < 6])
    say("  wrong: %s" % wrong)



def told(bench, folder, say):
    """What a review makes of it: every part with its values, for our own samples, and how many of them each kind of Unreal's has."""
    from review_kit_core import graphs as G
    from review_window import facts
    from review_window.driver import Unreal
    engine = Unreal()
    if "numbers" in os.environ.get("RK_LOOK", ""):  # the form of a store and of an enum made in the editor, with every word but Unreal's own taken out
        for deep, x in tree(graph.read(E.object_text(E.load(bench.samples["effect"]["asset"]), folder))):
            if x.cls == "NiagaraScript" and "SortedParameterOffsets" in x.get("RapidIterationParameters"):
                say("    %s: %s" % (x.name, x.get("RapidIterationParameters")[:700]))
                break
        enums = E.quiet(unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_class, unreal.TopLevelAssetPath("/Script/Engine", "UserDefinedEnum"), False) or []
        for d in enums[:1]:
            say("    an enum: %s" % re.sub(r"[a-z]{3,}", "x", E.object_text(E.load(str(d.package_name)), folder))[:900])
        yield
    read = lambda path: G.clean(G.listed(engine.facts(path, folder)))
    for kind in OWN:
        if kind not in bench.samples:
            continue
        path = bench.samples[kind]["asset"]
        at = time.monotonic()
        got = engine.facts(path, folder) or []
        say("  %s: %d parts, %d values, %.3f s" % (kind, len(got), sum(len(v) for _, v in got), time.monotonic() - at))
        for part, values in got[:26]:
            say("      %s: %s" % (part, "; ".join("%s = %s" % x for x in values[:12])[:330]))
        yield
    # one value of each changed: is it told, and nothing else?
    for kind, change in (("picture", lambda a: a.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_MASKS)), ("model", lambda a: a.set_editor_property("light_map_resolution", 128)),
                         ("material", lambda a: unreal.MaterialEditingLibrary.set_material_instance_scalar_parameter_value(a, "Roughness", 0.9)), ("sound", lambda a: a.set_editor_property("volume", 0.5)),
                         ("effect", lambda a: a.set_editor_property("warmup_tick_count", 7)), ("sequence", lambda a: unreal.MovieSceneSequenceExtensions.set_playback_end(a, 77)),
                         ("animation", lambda a: a.set_editor_property("rate_scale", 1.5))):
        if kind not in bench.samples:
            continue
        name = "/Game/Check/Said_%s" % kind
        try:
            unreal.EditorAssetLibrary.duplicate_asset(bench.samples[kind]["asset"], name)
            was = read(name)
            change(E.load(name))
            marks = G.compare(read(name), was)
            names = {n["id"]: n["t"] for g in was for n in g["nodes"]}
            say("    %s changed: %s" % (kind, {names.get(k, k): v for k, v in marks["changed"].items()} or {k: len(v) for k, v in marks.items()}))
        except Exception as error:
            say("    %s changed: NO %s: %s" % (kind, type(error).__name__, str(error)[:200]))
        yield
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    some, rows, wrong = collections.defaultdict(list), [], []
    for d in registry.get_all_assets():
        cls = str(d.asset_class_path.asset_name)
        if len(some[cls]) < 12:
            some[cls].append(str(d.package_name))
    for n, (cls, paths) in enumerate(sorted(some.items())):
        if cls in ("World", "ObjectRedirector", "MapBuildDataRegistry", "Landmass"):
            continue
        counts, longest = [], 0.0
        for path in paths:
            try:
                at = time.monotonic()
                got = engine.facts(path, folder) or []
                longest = max(longest, time.monotonic() - at)
                counts.append((len(got), sum(len(v) for _, v in got)))
                if got != (engine.facts(path, folder) or []):
                    wrong.append("%s: not the same twice" % cls)
            except Exception as error:
                wrong.append("%s: %s: %s" % (cls, type(error).__name__, str(error)[:120]))
            yield
        rows.append("%s %s, %.2f s" % (cls, " ".join("%d/%d" % c for c in counts[:5]), longest))
    say("  parts and values of up to five of each kind: %s" % "; ".join(rows))
    say("  wrong: %s" % wrong[:40])
    say("  enums made in the editor: %d asked for, %d of their values have words" % (len(graph.known), sum(len(v) for v in graph.known.values())))
