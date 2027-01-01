# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""How a model is made, as the review shows it: its triangles with their places in the texture and how dense that is on it, for every model that
Unreal brings along, and its form, its surface by part and its collision. Prints counts, and pictures of our own test scene."""
import base64
import os
import time

import unreal

from review_kit_core import pictures
from review_kit_core import setup as S
from review_window import editor as E
from review_window.stage import Stage

def steps(bench, folder, say, small):
    """Every model that Unreal brings along, as the page gets it, and the ways to see how one is made, by the viewport and by the window's own camera."""
    import json
    from review_kit_core import layout
    from review_kit_core.engine import ENGINE
    path, wrong, slow, dense = bench.samples["model"]["asset"], [], [], []
    meshes = list(dict.fromkeys([path] + [str(d.package_name) for d in E.quiet(unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_class, unreal.TopLevelAssetPath("/Script/Engine", "StaticMesh"), False) or []]))
    got, none, most, began = 0, [], 0, time.monotonic()
    for n, p in enumerate(meshes):
        if time.monotonic() - began > 240:
            say("  stopped at %d of %d" % (n, len(meshes)))
            break
        mesh, at = E.load(p), time.perf_counter()
        try:
            page = layout.for_page(ENGINE.layout(p, folder))
        except Exception as error:
            wrong.append("%s: %s: %s" % (p.rsplit("/", 1)[-1], type(error).__name__, str(error)[:120]))
            continue
        took = time.perf_counter() - at
        slow.append((round(took, 2), E.quiet(mesh.get_num_triangles, 0) if mesh else None))
        if not page:
            none.append(E.quiet(mesh.get_num_triangles, 0) if mesh else "not loaded")
            continue
        got, most = got + 1, max(most, len(json.dumps(page)))
        dense += [x["density"][0] for x in page["pieces"] if x["density"]]
        if p == path:
            say("  ours: %s" % [(x["name"], x["triangles"], x["texture"], x["density"]) for x in page["pieces"]])
        if n % 20 == 0:
            yield
    dense.sort()
    say("  %d of %d models have a layout; without: triangles %s; the largest takes %d KB; the slowest %s" % (got, len(meshes), none[:12], most // 1024, sorted(slow, key=lambda x: -x[0])[:5]))
    say("  %d parts with a density, from %s over %s to %s px/cm" % (len(dense), dense[:1], dense[len(dense) // 2:][:1], dense[-1:]))
    say("  wrong: %d %s" % (len(wrong), wrong[:8]))
    s = S.new_setup("model", path, "inspect")
    s.update(at=[0.0, 0.0, 100.0], turn=[0.0, 0.0, 0.0])
    stage = Stage(s)
    try:
        stage.open()
        s.update({k: v for k, v in (stage.settle(True) or {}).items() if k != "compare"})
        stage.know(s)
        s["cameras"] = stage.cameras()
        stage.know(s)
        cam, count = [c["id"] for c in s["cameras"] if c["on"]][0], 0
        for way in (None, "form", "surface", "shots", "steps", None):
            stage.see(way)
            stage.look(cam)
            stage.go(0, {}, None, None)
            for _ in range(12):
                yield
            seen = []
            for who in ("the viewport", "the viewport again", "our own camera"):
                count += 1
                file, at = os.path.join(folder, "made-%d.png" % count), time.monotonic()
                (stage.picture if "viewport" in who else stage.plain_picture)(cam, file, small)
                while not (stage.drawn() and os.path.exists(file) and os.path.getsize(file)) and time.monotonic() - at < 90:
                    yield
                if os.path.exists(file):
                    raw = open(file, "rb").read()
                    seen.append(raw)
                    say("PIC %s-%d %s" % (way or "usual", count, base64.b64encode(raw).decode()))
                yield
            say("  %s: brightness %s, apart %s" % (way or "as in the game", [pictures.brightness(x) for x in seen], pictures.apart(*seen) if len(seen) == 2 else "?"))
    finally:
        E.quiet(stage.close)
