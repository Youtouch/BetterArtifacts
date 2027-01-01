# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The rest of the window, pressed in the real page: everything that is selected handed over at once and answered one after the other, a failed
build that holds the approval back, a text with an edit that goes into its file, and a review page that an agent made."""
import json
import os

import unreal

from person import Person

STRIKE = """(()=>{const d=rkt.q('.rk-doc'),w=document.createTreeWalker(d,4);let t,at=-1;while((t=w.nextNode())&&(at=t.data.indexOf(%s))<0);if(!t)return 'not there';
const r=document.createRange();r.setStart(t,at);r.setEnd(t,at+%s.length);const s=getSelection();s.removeAllRanges();s.addRange(r);setTimeout(()=>rkt.key('x'),400);return 'ok'})()"""


def steps(bench, say, engine):
    from review_kit_core import gate, results, team
    from review_kit_core.together import LIVE
    from review_window import editor as E
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    has = lambda *w: lambda got: isinstance(got, str) and any(x in got for x in w)
    ok = lambda got: got == "ok"
    bar, pill, place = "rkt.t('.ue-status')", "rkt.t('.ue-team')", "rkt.t('.ue-beside')"
    here = engine.project()["folder"]
    events = lambda kind: [f for d, _, files in os.walk(team.place()) for f in files if f.endswith("-%s.json" % kind)]
    several = [bench.samples[k]["asset"] for k in ("material", "model", "picture", "data") if k in bench.samples]

    LIVE.called("Ada")
    unreal.EditorAssetLibrary.sync_browser_to_objects(several)
    p.review.open_window()
    yield from p.until("the first page counts them", "rkt.t('#every')", has("all %d" % len(several)), 90)
    yield from p.ask("rkt.press('#every')")
    yield from p.until("the list to choose from", "document.querySelectorAll('#s-list input:checked').length", lambda n: n == len(several), 30)
    say("    it says: %s" % (yield from p.ask("rkt.t('#several').slice(0,400)")))
    yield from p.ask("(()=>{for(const [k,v] of [['s-to','Kim'],['s-me','Ada'],['s-name','Harbour'],['s-note','Do they belong together?']])rkt.type(rkt.q('#'+k),v);rkt.send(rkt.q('#several'))})()")
    yield from p.wait("all of them are in the project's files", lambda: len(events("handed")) == len(several), 300)
    yield from p.until("one line for them", "rkt.t('#handed')", has("Harbour"), 60)
    say("    it says: %s; the window: %s" % ((yield from p.ask("rkt.t('#handed').slice(0,300)")), p.told_[-2:]))
    pictures = [os.path.getsize(os.path.join(d, f)) // 1024 for d, _, files in os.walk(team.place()) for f in files if f.endswith((".png", ".jpg"))]
    say("    %d pictures in them, %s KB at most" % (len(pictures), max(pictures or [0])))

    # Kim goes through them
    LIVE.called("Kim")
    p.review.close_review()
    for _ in range(20):
        yield
    unreal.EditorAssetLibrary.sync_browser_to_objects([bench.samples["sound"]["asset"]])
    p.review.open_window()
    yield from p.until("Kim finds one line for all", "rkt.t('#todo')", has("Harbour"), 90)
    yield from p.ask("rkt.press('#todo button')")
    left = [a.rsplit("/", 1)[-1] for a in several]  # in the order of Unreal's content browser
    for n in range(len(several)):
        if not (yield from p.until("%d of %d is there" % (n + 1, len(several)), place, has("%d of %d" % (n + 1, len(several))), 180)):
            break
        what = yield from p.until("  another one, from Ada", "document.title+' '+%s" % pill, lambda x: any(w in str(x) for w in left) and "From Ada" in str(x), 60)
        left = [w for w in left if w not in str(what)]
        say("    still to come: %s" % ", ".join(left))
        say("    it says: %s" % (yield from p.ask(bar)))
        word = "changes-required" if n == 1 else "approved"
        yield from p.until("  Kim presses Answer", "rkt.press('[data-ue=\"answer\"]')", ok)
        yield from p.until("  Kim says %s" % word, "(()=>{const f=rkt.q('.ue-sheet form'),i=f&&f.querySelector('input[value=\"%s\"]');if(!i)return 'no form';if(i.disabled)return 'disabled';i.click();rkt.send(f);return 'ok'})()" % word, ok)
        yield from p.wait("  the answer is in the files", lambda: len(events("answer")) == n + 1, 90)
        if n + 1 < len(several):
            yield from p.until("  the way to the next one", "rkt.t('.ue-sheet .ue-main')", has("Next"), 60)
            yield from p.ask("rkt.send(rkt.q('.ue-sheet form'))")
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)

    # Ada sees which one came back
    LIVE.called("Ada")
    p.review.close_review()
    for _ in range(20):
        yield
    p.review.open_window()
    yield from p.until("Ada sees that one came back", "rkt.t('#todo')", has("1 to change"), 90)

    # a build that failed
    effect = bench.samples["effect"]["asset"]
    folder = os.path.join(here, "ReviewKit")
    settings = os.path.join(folder, "settings.json")
    before = open(settings, encoding="utf-8").read() if os.path.exists(settings) else None
    with open(settings, "w", encoding="utf-8") as f:
        json.dump(dict(json.loads(before or "{}"), folders={effect.rsplit("/", 1)[0]: {"approval": "must", "results": ["Automation tests"]}}), f)
    file = gate.short(here, E.file_of_package(effect))
    told = lambda state, words: results.tell(team.place(), [file], lambda f: gate.letters(os.path.join(here, *f.split("/"))), "Automation tests", state, words, "")
    told("failed", "3 of 412 failed")
    badge = "rkt.t('.ue-checks')"
    unreal.EditorAssetLibrary.sync_browser_to_objects([effect])
    yield from p.until("the effect is selected", "rkt.t('#sel-name')", has(effect.rsplit("/", 1)[-1]), 30)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("its review is open", bar, has("Live in the viewport"), 180)
    yield from p.until("Ada presses Hand over", "rkt.press('[data-ue=\"hand\"]')", ok)
    yield from p.until("the form says that the build failed", "rkt.t('.ue-sheet form')", has("3 of 412 failed"), 30)
    yield from p.ask("(()=>{const f=rkt.q('.ue-sheet form');rkt.form(f,{to:'Kim',note:'Ready?',me:'Ada'});rkt.send(f)})()")
    yield from p.until("Ada's page says who has it", pill, has("Kim"), 120)
    yield from p.until("and that there is a problem", badge, has("problem"), 60)
    LIVE.called("Kim")
    p.review.close_review()
    for _ in range(20):
        yield
    p.review.open_window()
    yield from p.until("Kim finds it", "rkt.t('#todo')", has(effect.rsplit("/", 1)[-1]), 90)
    yield from p.ask("rkt.row('todo',%s)" % json.dumps(effect.rsplit("/", 1)[-1]))
    yield from p.until("it is open for Kim", pill, has("From Ada"), 180)
    yield from p.until("Kim sees the problem", badge, has("problem"), 60)
    can = "(()=>{rkt.press('[data-ue=\"answer\"]');const i=rkt.q('.ue-sheet input[value=\"approved\"]');const r=i?(i.disabled?'held':'free'):'no form';rkt.press('.ue-cancel');return r})()"
    yield from p.until("Kim can't approve it", can, lambda x: x == "held", 30)
    told("passed", "412 of 412")
    yield from p.until("after it passed, Kim can", can, lambda x: x == "free", 60)
    if before is None:
        os.remove(settings)
    else:
        with open(settings, "w", encoding="utf-8") as f:
            f.write(before)
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)

    # a text
    os.makedirs(os.path.join(here, "Docs"), exist_ok=True)
    text = os.path.join(here, "Docs", "dash.md")
    with open(text, "w", encoding="utf-8", newline="") as f:
        f.write("# Dash\n\nThe dash goes four metres.\n\n- It has no cooldown.\n- It stops at walls.\n")
    yield from p.ask("(()=>{rkt.type(rkt.q('#path'),'Docs/dash.md');rkt.send(rkt.q('#text'))})()")
    yield from p.until("a text is a review", bar, has("From the project"), 90)
    yield from p.until("it can be read", "rkt.t('.rk-doc')", has("The dash goes four metres"))
    yield from p.ask(STRIKE % (('"It has no cooldown."',) * 2))
    yield from p.until("a line is struck out with X", "ReviewKit.texts()[0].edits", lambda x: x == 1, 20)
    yield from p.ask("rkt.press('[data-ue=\"apply\"]')")
    yield from p.wait("Apply takes it out of the file", lambda: "cooldown" not in open(text, encoding="utf-8").read(), 30)
    say("    the file: %r" % open(text, encoding="utf-8").read())
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda x: x is True)

    # a page that an agent made, with a value of the project
    if os.path.exists(os.path.join(folder, "trail")):
        yield from p.until("the page is in the list", "rkt.t('#pages')", has("Trail look"), 60)
        yield from p.ask("rkt.press('#pages button')")
        yield from p.until("it is open in the window", bar, has("From the project"), 90)
        yield from p.until("with its versions", "ReviewKit.versions().map(v=>v.label).join()", has("Wide"), 30)
    p.review.close_review()
    yield
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("a whole changelist, a build, a text and a page: %d ok, %d wrong" % (p.good, p.bad))
