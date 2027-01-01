# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A review in a project that Git keeps, through Unreal's own source control: what was changed is found and handed over, the review's files
are submitted from the window, an earlier version comes beside today's, and the one who answered is looked up."""
import json
import os
import subprocess

import unreal

from person import Person


def steps(bench, say, engine):
    from review_kit_core import team
    from review_kit_core.together import LIVE
    from review_window import editor as E
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    has = lambda *w: lambda got: isinstance(got, str) and any(x in got for x in w)
    ok = lambda got: got == "ok"
    bar, pill = "rkt.t('.ue-status')", "rkt.t('.ue-team')"
    here = engine.project()["folder"]
    events = lambda kind: [f for d, _, files in os.walk(team.place()) for f in files if f.endswith("-%s.json" % kind)]

    def git(*a):
        got = subprocess.run(["git", *a], cwd=here, capture_output=True, text=True, timeout=60)
        if got.returncode:
            say("    git %s: %s" % (a[0], got.stderr.strip()[:200]))
        return got.stdout.strip()
    it = unreal.SourceControl
    say("  Unreal's source control: %s, on %s, answers %s" % (E.quiet(it.current_provider), E.quiet(it.is_enabled), E.quiet(it.is_available)))
    control = engine.control()
    if not p.told(control, "the project's source control is there", control.name if control else str(E.quiet(it.last_error_msg))):
        return
    paint = bench.samples["material"]["asset"]
    name = paint.rsplit("/", 1)[-1]
    git("add", "-A")
    git("commit", "-q", "-m", "The project")
    say("    in it: %s files" % len(git("ls-files").splitlines()))
    asset = E.load(paint)
    lib = unreal.MaterialEditingLibrary
    for n, glow in enumerate((0.9, 0.3)):
        lib.set_material_instance_scalar_parameter_value(asset, "Glow", glow)
        unreal.EditorAssetLibrary.save_asset(paint, False)
        if not n:
            git("add", "-A")
            git("commit", "-q", "-m", "Brighter paint, as Sam asked")

    LIVE.called("Ada")
    p.review.open_window()
    yield from p.until("the first page", "!!rkt.q('#changed')", lambda x: x is True, 90)
    yield from p.until("it offers what was changed", "rkt.press('#changed')", ok)
    yield from p.until("the material is in the list", "rkt.t('#s-list')", has(name), 60)
    say("    it says: %s" % (yield from p.ask("rkt.t('#several').slice(0,500)")))
    yield from p.ask("rkt.press('#s-no')")
    unreal.EditorAssetLibrary.sync_browser_to_objects([paint])
    yield from p.until("the material is selected", "rkt.t('#sel-name')", has(name), 30)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("its review is open", bar, has("Live in the viewport"), 120)
    s = p.window.session.setup
    p.window.session.on_setup({"frames": 2, "fps": s["fps"], "path": None, "cameras": s["cameras"], "values": s["values"]})  # two pictures, not a whole turn of it
    yield from p.until("with two frames", "window.RK_WINDOW&&RK_WINDOW.frames+' '+%s" % bar, lambda x: str(x).startswith("2 ") and "Live in the viewport" in str(x), 60)

    # what changed in it, in words
    yield from p.until("Ada presses What changed", "rkt.press('[data-ue=\"logic\"]')", ok)
    yield from p.until("it says what is different since the last commit", "rkt.t('.ue-sheet .ue-changed')", lambda t: isinstance(t, str) and "Glow: 0.3, was 0.9" in t, 60)
    say("    it says: %s" % (yield from p.ask("rkt.t('.ue-sheet').slice(0,500)")))
    yield from p.ask("rkt.press('.ue-sheet .ue-row button')")

    # an earlier one beside today's
    yield from p.until("Ada presses Earlier ones", "rkt.press('[data-ue=\"earlier\"]')", ok)
    yield from p.until("what Git has of it", "rkt.t('.ue-sheet')", has("Brighter paint"), 60)
    say("    it says: %s" % (yield from p.ask("rkt.t('.ue-sheet').slice(0,500)")))
    yield from p.ask("document.querySelectorAll('.ue-sheet .ue-file')[0].click()")
    yield from p.until("it comes beside today's", "JSON.stringify(ReviewKit.versions?ReviewKit.versions().map(v=>[v.label,v.tokens.glow]):[])", lambda t: "0.9" in str(t) and "0.3" in str(t), 400)
    say("    the two: %s" % (yield from p.ask("JSON.stringify(ReviewKit.versions().map(v=>[v.label,v.tokens]))")))
    yield from p.until("its review is open again", bar, has("Live in the viewport"), 60)

    # handed over, and submitted
    was = git("rev-parse", "HEAD")
    yield from p.until("Ada presses Hand over", "rkt.press('[data-ue=\"hand\"]')", ok)
    yield from p.until("the form says where it goes", "rkt.q('.ue-submit').hidden?'hidden':rkt.t('.ue-submit')", has("Git"), 30)
    say("    it says: %s" % (yield from p.ask("rkt.t('.ue-sheet').slice(0,900)")))
    p.told("which you changed too" not in str((yield from p.ask("rkt.t('.ue-sheet')"))), "nothing that is in Git as it is here counts as changed", str(control.not_submitted([paint])))
    yield from p.ask("(()=>{const f=rkt.q('.ue-sheet form');rkt.form(f,{to:'Kim',note:'Bright enough?',me:'Ada'});f.elements.submit.checked=true;f.elements.along.checked=false;rkt.send(f)})()")
    yield from p.wait("the review is in the project's files", lambda: events("handed"), 120)
    yield from p.wait("and in Git", lambda: git("rev-parse", "HEAD") != was, 60)
    say("    the window said: %s" % p.told_[-2:])
    say("    the commit: %s" % git("show", "--stat", "--format=%an: %s", "HEAD").replace("\n", " | ")[:600])
    p.told(all(f.startswith("ReviewKit/team/") for f in git("show", "--name-only", "--format=", "HEAD").splitlines()), "only the review's own files")
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)

    # Kim answers
    LIVE.called("Kim")
    p.review.close_review()
    for _ in range(20):
        yield
    p.review.open_window()
    yield from p.until("Kim finds it", "rkt.t('#todo')", has(name), 90)
    yield from p.ask("rkt.row('todo',%s)" % json.dumps(name))
    yield from p.until("it is open for Kim", pill, has("From Ada"), 180)
    yield from p.until("Kim sees that something changed", "rkt.t('[data-ue=\"logic\"]')", has("1 difference"), 30)
    yield from p.ask("rkt.press('[data-ue=\"logic\"]')")
    yield from p.until("and what, without asking for it", "rkt.t('.ue-sheet .ue-changed')", lambda t: isinstance(t, str) and "Glow: 0.3, was 0.9" in t, 30)
    yield from p.ask("rkt.press('.ue-sheet .ue-row button')")
    yield from p.until("Kim presses Answer", "rkt.press('[data-ue=\"answer\"]')", ok)
    yield from p.until("Kim approves", "(()=>{const f=rkt.q('.ue-sheet form'),i=f&&f.querySelector('input[value=\"approved\"]');if(!i||i.disabled)return 'no';i.click();rkt.send(f);return 'ok'})()", ok)
    yield from p.wait("the answer is in the files", lambda: events("answer"), 90)
    for _ in range(20):
        yield
    say("    the window said: %s" % p.told_[-2:])
    say("    in Git: %s" % git("log", "-4", "--format=%an: %s").replace("\n", " | "))
    yield from p.until("the pill says who approved", pill, has("approved"), 30)
    say("    it says: %s; its title: %s" % ((yield from p.ask(pill)), (yield from p.ask("rkt.q('.ue-team').title"))))
    p.review.close_review()
    yield
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("a project that Git keeps: %d ok, %d wrong" % (p.good, p.bad))
