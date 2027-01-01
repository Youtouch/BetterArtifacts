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


def near(got, all_, over):
    """How well the sizes fit that we give the nodes: Unreal's own ones never touch where somebody cared. Which kinds do, in which direction, and by how much."""
    for page in G.pages(got):
        ids = set(page["nodes"])
        boxes = [(n["x"], n["y"]) + G.size(n) + (n["k"],) for n in got[page["graph"]]["nodes"] if n["id"] in ids and n["k"] != "comment"]
        all_["next to each other"] += len(boxes)
        for i, a in enumerate(boxes if len(boxes) < 400 else []):
            for b in boxes[i + 1:]:
                wide, high = min(a[0] + a[2] - b[0], b[0] + b[2] - a[0]), min(a[1] + a[3] - b[1], b[1] + b[3] - a[1])
                if wide > 0 and high > 0:
                    all_["touching"] += 1
                    first = a if (a[0] < b[0] if wide < high else a[1] < b[1]) else b
                    over.setdefault("%s is too %s" % (first[4], "wide" if wide < high else "high"), []).append(round(min(wide, high)))


def told_near(over, say):
    say("  sizes: %s" % {k: (len(v), "half of them by more than %d" % sorted(v)[len(v) // 2]) for k, v in sorted(over.items(), key=lambda x: -len(x[1]))[:24]})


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
    over = {}
    all_, kinds, plain, lost, rig, wrong, slow, largest = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter(), [], [], []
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
            pins, told = {}, set()
            for g, _ in graph.all_graphs(top):
                here = {(y.name, p.get("PinId")): p for y in g.inside.values() for p in y.pins}
                for x in g.inside.values():
                    plain.update([x.cls] if x.cls and not graph.title(x, "")[0] and x.cls != "K2Node_Knot" else [])
                    kinds[x.cls] += 1
                    if "Rig" in x.cls:
                        rig.update(list(x.more))
                        rig.update("pin " + k for p in x.pins for k in p)
                        rig.update(["model " + ("there" if x.get("ModelNodePath") else "not there"), "pins with one above: %s" % any("ParentPin" in p for p in x.pins)])
                    for p in x.pins:
                        to = [w.strip().rsplit(" ", 1) for w in p.get("LinkedTo", "").strip("()").split(",") if w.strip()]
                        pins[g.name, x.name, p.get("PinId")] = len(to) if p.get("Direction") == '"EGPD_Output"' else 0
                        if p.get("Direction") != '"EGPD_Output"':
                            continue
                        for w in to:  # which of them get lost, and why
                            other = here.get(tuple(w))
                            lost.update(["into another graph"] if not other and w[0] not in g.inside else ["a pin that isn't there, of " + g.inside[w[0]].cls] if not other else ["into an output"] if other.get("Direction") == '"EGPD_Output"' else ["twice the same names"] if (g.name, x.name, p.get("PinName"), w[0], other.get("PinName")) in told else [])
                            told.add((g.name, x.name, p.get("PinName"), w[0], (other or {}).get("PinName")))
            links, there = sum(len(g["links"]) for g in got), sum(pins.values())
            if links != there:
                wrong.append("%s: %d links of %d" % (path.rsplit("/", 1)[-1], links, there))
            all_.update({"read": 1, "graphs": len(got), "nodes": sum(len(g["nodes"]) for g in got), "links": links, "pages": len(pages), "with none": not got})
            near(got, all_, over)
            slow.append((round(done - read, 2), round(read - at, 2), len(text) // 1024, path.rsplit("/", 1)[-1]))
            largest.append((len(pages), sum(len(g["nodes"]) for g in got), path.rsplit("/", 1)[-1]))
        except Exception as error:
            wrong.append("%s: %s: %s" % (path.rsplit("/", 1)[-1], type(error).__name__, str(error)[:160]))
        if time.monotonic() - began > 0.05 or n % 10 == 0:
            yield
    say("  %s" % dict(all_))
    say("  kinds: %s" % dict(kinds.most_common(90)))
    told_near(over, say)
    say("  without a title: %s" % dict(plain))
    say("  wrong: %d %s" % (len(wrong), wrong[:30]))
    say("  links that get lost: %s" % dict(lost))
    say("  what a node of a rig has: %s" % dict(rig.most_common(80)))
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
    over = {}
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
            keys.update(p["n"] for g in got for x in g["nodes"] for p in x.get("in", []) if p["id"].startswith("= "))
            near(got, all_, over)
            kinds.update(re.findall(r"Begin Object Class=/Script/[^ ]*?\.(\w+)", text))
            holds.update(re.sub(r"\d+", "#", k) for k in re.findall(r"^\s*([\w()]+)=\([^\r\n]*Expression=\"?/", text, re.M))
        except Exception as error:
            wrong.append("%s: %s: %s" % (path.rsplit("/", 1)[-1], type(error).__name__, str(error)[:160]))
        if n % 5 == 0:
            yield
    say("  %s" % dict(all_))
    say("  kinds: %s" % dict(kinds.most_common(70)))
    told_near(over, say)
    say("  values shown: %s" % dict(keys.most_common(110)))
    say("  what holds a link: %s" % dict(holds.most_common(90)))
    say("  wrong: %d %s" % (len(wrong), wrong[:30]))
    say("  slowest: %s" % sorted(slow, reverse=True)[:5])
