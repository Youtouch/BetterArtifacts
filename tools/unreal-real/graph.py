# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What Unreal's own text of a Blueprint or a material says of its graphs: counts of it, and the kinds of its lines, never the text."""
import collections
import os
import re
import time

import unreal

from review_window import editor as E


def text_of(path, file):
    asset, kind = E.load(path), None
    for name in ("ObjectExporterT3D",):
        task = unreal.AssetExportTask()
        for k, v in {"object": asset, "exporter": getattr(unreal, name)(), "filename": file, "automated": True, "prompt": False, "replace_identical": True}.items():
            task.set_editor_property(k, v)
        ok = unreal.Exporter.run_asset_export_task(task)
        kind = name if ok else None
    if not os.path.exists(file):
        return None, kind
    with open(file, "rb") as f:
        raw = f.read()
    return raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8", "replace"), kind


def steps(bench, folder, say):
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    picks = [("ours", x["asset"]) for k, x in bench.samples.items() if k in ("material", "blueprint", "data", "screen")]
    for cls in (("/Script/Engine", "Blueprint"), ("/Script/UMGEditor", "WidgetBlueprint"), ("/Script/Engine", "AnimBlueprint"), ("/Script/Engine", "Material"), ("/Script/Engine", "MaterialFunction"), ("/Script/Niagara", "NiagaraSystem")):
        found = E.quiet(registry.get_assets_by_class, unreal.TopLevelAssetPath(*cls), False) or []
        picks += [(cls[1], str(a.package_name)) for a in list(found)[:6]]
    for n, (kind, path) in enumerate(picks):
        began = time.monotonic()
        try:
            text, how = text_of(path, os.path.join(folder, "graph-%d.t3d" % n))
        except Exception as error:
            say("  %s %s: %s" % (kind, path, str(error)[:200]))
            continue
        if not text:
            say("  %s %s: nothing, %s" % (kind, path, how))
            continue
        classes = collections.Counter(m.rsplit(".", 1)[-1] for m in re.findall(r"Begin Object Class=([^ \r\n]+)", text))
        at = lambda word: len(re.findall(word, text))
        say("  %s %s: %d KB in %.2f s; begins %s, graphs %s, nodes with a place %d, pins %d, links %d, guids %d, comments %d, titles %d; kinds %s" % (kind, path.rsplit("/", 1)[-1], len(text) // 1024, time.monotonic() - began, at(r"Begin Object"),
            at(r"Begin Object Class=[^ ]*EdGraph "), at(r"NodePosX="), at(r"CustomProperties Pin"), at(r"LinkedTo=\("), at(r"NodeGuid="), at(r"NodeComment="), at(r"PinFriendlyName="), classes.most_common(8)))
        if kind == "ours":
            for line in [x.strip()[:260] for x in text.splitlines() if re.search(r"NodePos|CustomProperties Pin|EdGraph|MaterialExpressionEditor", x)][:14]:
                say("    " + line)
        yield
