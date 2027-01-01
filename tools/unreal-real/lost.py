# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The editor is gone from one moment to the next, in the middle of a review, as in a crash: what of it is there when the project is opened
again, and is the project as it was? The first editor ends itself the hard way (run.sh starts the second one)."""
import hashlib
import json
import os
import signal
import time

import unreal

from person import Person

FACTS = os.path.join(os.environ["RK_OUT"], "lost.json")
NOTE = "Too long here, seen just before it was gone"
BAR = "rkt.t('.ue-status')"
has = lambda *w: lambda got: isinstance(got, str) and any(x in got for x in w)
ok = lambda got: got == "ok"


def files(engine):
    """Every file of the project's own, by what is in it."""
    out, top = {}, os.path.join(engine.project()["folder"], "Content")
    for d, _, names in os.walk(top):
        for n in names:
            with open(os.path.join(d, n), "rb") as f:
                out[os.path.relpath(os.path.join(d, n), top)] = hashlib.sha1(f.read()).hexdigest()
    return out


def opened(p, asset, wait=180):
    unreal.EditorAssetLibrary.sync_browser_to_objects([asset])
    yield from p.until("%s is selected" % asset.rsplit("/", 1)[-1], "rkt.t('#sel-name')", has(asset.rsplit("/", 1)[-1]), 90)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("it is live in the viewport", BAR, has("Live in the viewport"), wait)


def before(bench, say, engine):
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    effect, paint = bench.samples["effect"]["asset"], bench.samples["material"]["asset"]
    p.review.open_window()
    # a note on an effect
    yield from opened(p, effect)
    yield from p.ask("ReviewKit.playing()&&rkt.press('[data-act=\"play\"]')")
    yield from p.ask("(()=>{const t=RKLink.tell;RKLink.tell=(k,m)=>{if(k==='keep')console.log('RKT kept '+Date.now());return t(k,m)};window.typed=0;document.addEventListener('input',()=>{window.typed=Date.now()},true);return 1})()")
    yield from p.until("a note is written", "(()=>{const t=rkt.q('.rk-pbody textarea');if(!t){rkt.press('[data-panel=\"feedback\"]');return 'no place for it yet'}rkt.type(t,%s);return 'ok'})()" % json.dumps(NOTE), ok, 30)
    yield from p.until("the note is in the review", "JSON.stringify(ReviewKit.feedback())", has(NOTE))
    said = time.monotonic()
    yield from p.wait("the editor has it on disk", lambda: NOTE in open(os.path.join(p.window.session.dir, "kept.feedback.json"), encoding="utf-8").read())
    say("    %.1f s after it was written" % (time.monotonic() - said))
    say("    the page is %s; it said so %s ms after the typing" % ((yield from p.ask("document.visibilityState+(document.hasFocus()?', in use':', not in use')")), p.heard.get("kept", 0) - (yield from p.ask("window.typed"))))
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#list')", lambda got: got is True)
    # a value tried on a material that is open when it happens, and not applied
    yield from opened(p, paint)
    s = p.window.session
    yield from p.ask("rkt.press('[data-panel=\"tweak\"]')")
    got = yield from p.ask("(()=>{const r=rkt.q('.rk-range[data-k]');return r&&[r.dataset.k,+r.min,+r.max,+r.value]})()")
    if p.told(isinstance(got, list), "there is a value to move", str(got)):
        k, low, high, now = got
        to = high if abs(high - now) > abs(low - now) else low
        yield from p.ask("rkt.type(rkt.q('.rk-range[data-k=\"%s\"]'),%r)" % (k, to))
        yield from p.wait("the material in the viewport has it", lambda: any(abs(c.get_scalar_parameter_value("Glow") - to) < 0.01 for c in s.stage.source.copies))
    end = time.monotonic() + 3
    while time.monotonic() < end:
        yield
    with open(FACTS, "w", encoding="utf-8") as f:
        json.dump({"effect": effect, "paint": paint, "value": got, "files": files(engine)}, f)
    say("before: %d ok, %d wrong. And now the editor is gone" % (p.good, p.bad))
    os.kill(os.getpid(), signal.SIGKILL)


def after(say, engine):
    from review_window import editor as E
    with open(FACTS, encoding="utf-8") as f:
        was = json.load(f)
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    now = files(engine)
    p.told(now == was["files"], "every file of the project is as it was", "%d files; other: %s" % (len(now), [n for n in set(now) | set(was["files"]) if now.get(n) != was["files"].get(n)][:5]))
    p.told(not E.unsaved(), "nothing is unsaved", str(sorted(E.unsaved()))[:200])
    left = [a.get_actor_label() for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if str(a.get_actor_label()).startswith("Review")]
    p.told(not left, "nothing of ours is in the level", str(left))
    p.review.open_window()
    yield from p.until("the window opens", "document.title", lambda got: isinstance(got, str) and got != "no answer" and bool(got), 90)
    name = was["effect"].rsplit("/", 1)[-1]
    yield from p.until("the review is in the list", "rkt.t('#list')", has(name), 60)
    say("    the list: %s" % str((yield from p.ask("rkt.t('#list')")))[:300])
    yield from p.ask("rkt.row('list',%s)" % json.dumps(name))
    yield from p.until("it opens live again", BAR, has("Live in the viewport"), 180)
    yield from p.until("the note is there", "JSON.stringify(ReviewKit.feedback())", has(NOTE), 60)
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#list')", lambda got: got is True)
    paint = was["paint"].rsplit("/", 1)[-1]
    yield from p.ask("rkt.row('list',%s)" % json.dumps(paint))
    yield from p.until("the other one opens live again", BAR, has("Live in the viewport"), 180)
    if was["value"]:
        k, _, _, old = was["value"]
        got = yield from p.ask("ReviewKit.versions().map(v=>[v.id,v.tokens[%s]])" % json.dumps(k))
        say("    the value it has there: %s; in the project it is %s" % (got, old))
    p.review.close_review()
    yield
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("a review after the editor was gone: %d ok, %d wrong" % (p.good, p.bad))
