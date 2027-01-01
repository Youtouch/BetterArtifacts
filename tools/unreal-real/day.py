# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A window that stays open all day: one review after another in the real page, round after round, and after each round what the editor
weighs, and what there is more of. What keeps growing would slow a studio's editor down by the evening."""
import collections
import gc
import os
import threading
import time

import unreal

from person import Person

LONG = float(os.environ.get("RK_DAY") or 900)  # seconds


def megabytes(pid="self"):
    try:
        with open("/proc/%s/status" % pid) as f:
            return next(int(line.split()[1]) // 1024 for line in f if line.startswith("VmRSS"))
    except (OSError, StopIteration):
        return 0


def browsers():
    """What Unreal's browser weighs: it runs in processes of its own."""
    return sum(megabytes(p) for p in os.listdir("/proc") if p.isdigit() and int(p) != os.getpid())


def steps(bench, say, engine):
    from review_window import editor as E
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    bar, actors = "rkt.t('.ue-status')", E.subsystem("EditorActorSubsystem")
    kinds = [k for k in ("effect", "material", "model", "animation", "sequence", "screen", "data", "picture") if k in bench.samples]
    here = os.path.join(engine.project()["folder"], "Saved")
    disk = lambda: [sum(1 for _, _, f in os.walk(here) for _ in f), sum(os.path.getsize(os.path.join(d, n)) for d, _, f in os.walk(here) for n in f if os.path.exists(os.path.join(d, n))) // 1048576]

    def now():
        unreal.SystemLibrary.collect_garbage()
        for _ in range(5):
            yield
        gc.collect()
        python = collections.Counter("%s.%s" % (type(o).__module__, type(o).__name__) for o in gc.get_objects())
        things = collections.Counter(type(o).__name__ for o in unreal.ObjectIterator())
        return {"editor MB": megabytes(), "browser MB": browsers(), "threads": threading.active_count(), "files open": len(os.listdir("/proc/self/fd")), "actors": len(actors.get_all_level_actors()),
                "Python's objects": sum(python.values()), "Unreal's objects": sum(things.values()), "files, MB kept": disk()}, python, things

    def one(kind):
        asset = bench.samples[kind]["asset"]
        unreal.EditorAssetLibrary.sync_browser_to_objects([asset])
        name, end = asset.rsplit("/", 1)[-1], time.monotonic() + 90
        for script, ok in (("rkt.t('#sel-name')", lambda g: name in str(g)), ("rkt.press('#sel')", lambda g: g == "ok"), (bar, lambda g: "Nothing in your project has changed" in str(g) or "has changed" in str(g))):
            while True:
                got = yield from p.ask(script, 5)
                if ok(got):
                    break
                if time.monotonic() > end:
                    say("    %s: %s is %s" % (kind, script, str(got)[:160]))
                    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
                    return False
        yield from p.ask("ReviewKit.playing()&&rkt.press('[data-act=\"play\"]')")
        for _ in range(6):
            yield from p.ask("rkt.press('[data-act=\"step+\"]')")
            for _ in range(3):
                yield
        yield from p.ask("(()=>{rkt.press('[data-panel=\"tweak\"]');const r=rkt.q('.rk-range[data-k]');r&&rkt.type(r,(+r.min+ +r.max)/2)})()")
        end = time.monotonic() + 15
        while p.window.session and p.window.session.job and time.monotonic() < end:
            yield
        yield from p.ask("rkt.press('[data-ue=\"home\"]')")
        end = time.monotonic() + 20
        while (yield from p.ask("!!rkt.q('#todo')", 5)) is not True and time.monotonic() < end:
            yield
        return True

    p.review.open_window()
    yield from p.until("the first page", "!!rkt.q('#todo')", lambda x: x is True, 90)
    for asset in list(bench.samples.values()):
        unreal.EditorAssetLibrary.save_asset(asset["asset"], False) if asset["asset"].startswith("/Game/") else None
    began, n, first, last = time.monotonic(), 0, None, None
    while time.monotonic() - began < LONG:
        at, good = time.monotonic(), 0
        for kind in kinds:
            good += bool((yield from one(kind)))
        n += 1
        last = yield from now()
        if n == 3:  # by then everything was there once
            first, since = last, n
        say("  round %d, %d of %d reviews, %d s: %s" % (n, good, len(kinds), time.monotonic() - at, last[0]))
    if first and n > since:
        rounds = n - since
        for what, i in (("Python", 1), ("Unreal", 2)):
            more = sorted(((v - first[i][k], k) for k, v in last[i].items() if v - first[i][k] >= rounds), reverse=True)
            say("  more of in %s after %d rounds: %s" % (what, rounds, ", ".join("%s %+d" % (k, d) for d, k in more[:25]) or "nothing"))
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    p.review.close_review()
