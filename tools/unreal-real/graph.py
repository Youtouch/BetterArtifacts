# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Every Blueprint that Unreal brings along, read the way a review reads its graphs: how many nodes and links come through, what has no title
of its own, and how long it takes. Only counts and the names of Unreal's classes, never what is in them."""
import collections
import os
import re
import time

import unreal

from review_kit_core import graphs as G
from review_window import editor as E, graph


def steps(bench, folder, say):
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    picks = []
    for cls in (("/Script/Engine", "Blueprint"), ("/Script/UMGEditor", "WidgetBlueprint"), ("/Script/Engine", "AnimBlueprint")):
        picks += [(cls[1], str(a.package_name)) for a in E.quiet(registry.get_assets_by_class, unreal.TopLevelAssetPath(*cls), True) or []]
    picks = sorted(set(picks))[::1 if os.environ.get("RK_LOOK", "").endswith("all") else 3]
    for line in E.object_text(E.load(bench.samples["blueprint"]["asset"] if "blueprint" in bench.samples else bench.samples["data"]["asset"]), folder).splitlines():
        if line.startswith("   ") and not line.startswith("    ") and "=" in line:
            say("    " + line[:200])
    say("  %d to read" % len(picks))
    all_, kinds, plain, wrong, slow, largest = collections.Counter(), collections.Counter(), collections.Counter(), [], [], []
    for n, (kind, path) in enumerate(picks):
        began = time.monotonic()
        try:
            asset = E.load(path)
            if not isinstance(asset, unreal.Blueprint):
                all_["not a Blueprint"] += 1
                continue
            at = time.monotonic()
            text = E.object_text(asset, folder)
            read = time.monotonic()
            got = G.clean(graph.graphs(text))
            done = time.monotonic()
            pages, twice = G.pages(got), G.compare(got, G.clean(graph.graphs(text)))
            if G.differs(twice):
                wrong.append("%s: differs from itself" % path.rsplit("/", 1)[-1])
            top = graph.read(text)
            pins = {}
            for g, _ in graph.all_graphs(top):
                for x in g.inside.values():
                    plain.update([x.cls] if x.cls and not graph.title(x, "")[0] and x.cls != "K2Node_Knot" else [])
                    kinds[x.cls] += 1
                    for p in x.pins:
                        pins[p.get("PinId")] = len([w for w in p.get("LinkedTo", "").strip("()").split(",") if w.strip()]) if p.get("Direction") == '"EGPD_Output"' else 0
            links, there = sum(len(g["links"]) for g in got), sum(pins.values())
            if links != there:
                wrong.append("%s: %d links of %d" % (path.rsplit("/", 1)[-1], links, there))
            all_.update({"read": 1, "graphs": len(got), "nodes": sum(len(g["nodes"]) for g in got), "links": links, "pages": len(pages), "with none": not got})
            for page in pages:  # how well the sizes fit that we give the nodes: Unreal's own ones never touch where somebody cared
                ids = set(page["nodes"])
                boxes = [(n["x"], n["y"]) + G.size(n) for n in got[page["graph"]]["nodes"] if n["id"] in ids and n["k"] != "comment"]
                all_["next to each other"] += len(boxes)
                all_["touching"] += sum(1 for i, a in enumerate(boxes) for b in boxes[i + 1:] if a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]) if len(boxes) < 400 else 0
            slow.append((round(done - read, 2), round(read - at, 2), len(text) // 1024, path.rsplit("/", 1)[-1]))
            largest.append((len(pages), sum(len(g["nodes"]) for g in got), path.rsplit("/", 1)[-1]))
        except Exception as error:
            wrong.append("%s: %s: %s" % (path.rsplit("/", 1)[-1], type(error).__name__, str(error)[:160]))
        if time.monotonic() - began > 0.05 or n % 10 == 0:
            yield
    say("  %s" % dict(all_))
    say("  kinds: %s" % dict(kinds.most_common(90)))
    say("  without a title: %s" % dict(plain))
    say("  wrong: %d %s" % (len(wrong), wrong[:30]))
    say("  slowest, in seconds (ours, Unreal's, KB): %s" % sorted(slow, reverse=True)[:6])
    say("  largest (pages, nodes): %s" % sorted(largest, reverse=True)[:6])
    # and the titles that our own words for a class give, for a person to read through: only for classes, never for an asset
    say("  words: %s" % sorted({(c, graph.split_name(re.sub(r"^\w*?Node_", "", c))) for c in kinds if c and c.replace("K2Node_", "") not in graph.TITLES}))


def materials(bench, folder, say):
    """The same for every material and material function. The lines of text are of the bench's own material alone."""
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    own = E.load(bench.samples["material"]["asset"])
    own = own.get_base_material() if hasattr(own, "get_base_material") else own
    say("  ours: %s" % own.get_path_name())
    for line in E.object_text(own, folder).splitlines()[:150]:
        say("    " + line[:230])
    picks = []
    for cls in ("Material", "MaterialFunction"):
        picks += [str(a.package_name) for a in E.quiet(registry.get_assets_by_class, unreal.TopLevelAssetPath("/Script/Engine", cls), False) or []]
    say("  %d to read" % len(picks))
    all_, kinds, keys, holds, wrong, slow = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter(), [], []
    for n, path in enumerate(sorted(set(picks))[::4]):
        try:
            asset = E.load(path)
            if not asset:
                all_["not there"] += 1
                continue
            at = time.monotonic()
            text = E.object_text(asset, folder)
            got = G.clean(graph.material(text))
            slow.append((round(time.monotonic() - at, 2), len(text) // 1024, path.rsplit("/", 1)[-1]))
            links, there = sum(len(g["links"]) for g in got), len(re.findall(r"\bExpression=\"?/", text))
            if links != there:
                wrong.append("%s: %d links of %d" % (path.rsplit("/", 1)[-1], links, there))
            if G.differs(G.compare(got, G.clean(graph.material(text)))):
                wrong.append("%s: differs from itself" % path.rsplit("/", 1)[-1])
            all_.update({"read": 1, "nodes": sum(len(g["nodes"]) for g in got), "links": links, "expected": there, "pages": len(G.pages(got)), "with none": not got})
            for g in got:
                keys.update(p["n"] for x in g["nodes"] for p in x.get("in", []) if p["id"].startswith("= "))
                for page in G.pages(got):
                    ids = set(page["nodes"])
                    boxes = [(x["x"], x["y"]) + G.size(x) for x in g["nodes"] if x["id"] in ids and x["k"] != "comment"]
                    all_["next to each other"] += len(boxes)
                    all_["touching"] += sum(1 for i, a in enumerate(boxes) for b in boxes[i + 1:] if a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]) if len(boxes) < 400 else 0
            kinds.update(re.findall(r"Begin Object Class=/Script/[^ ]*?\.(\w+)", text))
            holds.update(re.sub(r"\d+", "#", k) for k in re.findall(r"^\s*([\w()]+)=\([^\r\n]*Expression=\"?/", text, re.M))
        except Exception as error:
            wrong.append("%s: %s: %s" % (path.rsplit("/", 1)[-1], type(error).__name__, str(error)[:160]))
        if n % 5 == 0:
            yield
    say("  %s" % dict(all_))
    say("  kinds: %s" % dict(kinds.most_common(70)))
    say("  values shown: %s" % dict(keys.most_common(110)))
    say("  what holds a link: %s" % dict(holds.most_common(90)))
    say("  wrong: %d %s" % (len(wrong), wrong[:30]))
    say("  slowest: %s" % sorted(slow, reverse=True)[:5])
