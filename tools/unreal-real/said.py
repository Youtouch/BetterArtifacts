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
    yield from deeper(bench, folder, say, top)
    if "deep" in os.environ.get("RK_LOOK", ""):
        return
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


def shape(text, deep=0, most=60):
    """The names in a value and how long each is, never what they are."""
    if not text.startswith("("):
        return len(text)
    got = graph.parts(text[1:-1])
    return {k: shape(v, deep + 1) if deep < 2 else len(v) for k, v in list(got.items())[:most]} if got else "list of %d" % len(text)


def deeper(bench, folder, say, top):
    """Where the numbers of an effect's modules are: they stand in no property that the text has under a name of its own."""
    for deep, x in tree(top):
        if x.cls == "NiagaraScript" and x.get("RapidIterationParameters"):
            say("    %s: %s" % (x.name, {k: shape(x.get(k)) for k in x.more}))
            yield
    asset = E.load(bench.samples["effect"]["asset"])
    say("  other ways to text: %s" % [n for n in dir(unreal) if re.search("json|stringif|textdump|dumpasset|clipboard", n, re.I)][:60])
    for n in ("JsonObjectGraphFunctionLibrary",):
        it = getattr(unreal, n, None)
        say("  %s: %s" % (n, [f for f in dir(it) if not f.startswith("_")][:60] if it else "not there"))
        for f in ("stringify", "write_package_to_temp_file", "write_blueprint_class_to_temp_file"):
            if it and hasattr(it, f):
                say("    %s" % " ".join((getattr(it, f).__doc__ or "").split())[:900])
    options = getattr(unreal, "JsonStringifyOptions", None)
    say("  options: %s" % ([f for f in dir(options()) if not f.startswith("_")] if options else "none"))
    for cls in ("JsonStringifyFlags",):
        say("  %s: %s" % (cls, [f for f in dir(getattr(unreal, cls, None)) if f.isupper()]))
    yield
    lib = getattr(unreal, "JsonObjectGraphFunctionLibrary", None)
    if lib:
        for what in (lambda: lib.stringify([asset], options()), lambda: lib.write_package_to_temp_file(asset, options())):
            try:
                at = time.monotonic()
                got = what()
                text = got if isinstance(got, str) else str(got)
                if len(text) < 1000 and os.path.exists(text):
                    text = open(text, encoding="utf-8", errors="replace").read()
                say("    %d KB in %.2f s" % (len(text) // 1024, time.monotonic() - at))
                for m in list(re.finditer(r"SpawnRate", text))[:6]:
                    say("      ... %s" % re.sub(r"\s+", " ", text[max(0, m.start() - 160):m.end() + 200]))
                names = collections.Counter(re.findall(r'"([A-Za-z_]\w+)":', text))
                say("      names: %s" % dict(names.most_common(90)))
            except Exception as error:
                say("    NO %s: %s" % (type(error).__name__, str(error)[:400]))
            yield
