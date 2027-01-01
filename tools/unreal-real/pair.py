# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A live review between two real editors on one machine, each with a project, a level and a window of its own. They have nothing in common but
the code that one of them gives the other, and a folder in which this test notes how far each has come."""
import json
import os
import re
import time

import unreal

from person import TOOLS, Person

AT = "/work/pair"
FRAME = "+(/frame (\\d+)/.exec(rkt.t('.rk-time'))||[])[1]"
STEP = "rkt.press('[data-act=\"step'+((%s)>50?'-':'+')+'\"]')" % FRAME  # it may have stopped on the last frame, and there is none after that
LIVE = "(()=>{const l=window.ReviewKit&&ReviewKit.live&&ReviewKit.live();return l?[!!l.on,String(l.with||''),String(l.presenter||'')]:null})()"


def put(name, what=True):
    with open(os.path.join(AT, name + ".tmp"), "w", encoding="utf-8") as f:
        json.dump(what, f)
    os.replace(os.path.join(AT, name + ".tmp"), os.path.join(AT, name))


def got(name):
    try:
        with open(os.path.join(AT, name), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def on(name):
    return lambda l: isinstance(l, list) and l[0] and name in l[1]


def host(bench, say, engine, link=False):
    from review_window import editor as E
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    # one that both have, as with a project from source control: our own samples are made anew in each
    both = [str(a.get_path_name()).split(".")[0] for a in bench.others()]
    asset = (both + [bench.samples["effect"]["asset"]])[0]
    say("  the effect is %s" % asset)
    unreal.EditorAssetLibrary.sync_browser_to_objects([asset])
    p.review.open_window()
    yield from p.until("the effect is on the first page", "rkt.t('#sel-name')", lambda x: asset.rsplit("/", 1)[-1] in str(x), 90)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("its review is open", "rkt.t('.ue-status')", lambda x: "Live in the viewport" in str(x), 180)
    yield from p.until("Ada presses Live review", "rkt.press('[data-ue=\"live\"]')", lambda x: x == "ok")
    yield from p.until("the form is there", "!!rkt.q('.ue-sheet form')", lambda x: x is True)
    yield from p.ask("(()=>{const f=rkt.q('.ue-sheet form');rkt.form(f,{me:'Ada'});rkt.send(f)})()")
    codes = yield from p.until("there is a code", "[...document.querySelectorAll('.ue-sheet textarea')].map(x=>x.value)", lambda x: isinstance(x, list) and x and all(x))
    if not codes:
        put("code", "none")
        return p
    if link:  # Kim has no Unreal: a browser with the address that Ada sent
        codes = yield from p.until("and an address", "[...document.querySelectorAll('.ue-sheet textarea')].map(x=>x.value)", lambda x: isinstance(x, list) and len(x) > 1 and x[1].startswith("http"), 60) or [codes[0], ""]
        put("link", codes[1])
    put("code", codes[0])
    say("    there is: %s" % {f: os.path.getsize(os.path.join(AT, f)) for f in os.listdir(AT)})
    if not (yield from p.until("Kim's editor has joined", LIVE, on("Kim"), 300)):
        return p
    yield from p.ask("ReviewKit.playing()&&rkt.press('[data-act=\"play\"]')")
    for _ in range(5):
        yield
    for n in range(3):
        before = yield from p.ask(FRAME)
        yield from p.ask(STEP)
        frame = yield from p.until("step %d" % (n + 1), FRAME, lambda x: isinstance(x, int) and x != before)
        put("frame", frame)
        began = time.monotonic()
        yield from p.wait("  Kim's page is on frame %s too" % frame, lambda: got("kim") == frame, 60)
        say("    after %.1f s" % (time.monotonic() - began))
    put("note", True)
    yield from p.until("Kim's note is on Ada's page", "ReviewKit.others().map(o=>o.name).join()", lambda x: "Kim" in str(x), 120)
    yield from p.wait("Kim presents", lambda: got("presents"), 120)
    yield from p.until("Ada's page says that Kim presents", LIVE, lambda l: isinstance(l, list) and l[2] == "Kim", 60)
    at = yield from p.wait("Kim steps", lambda: got("theirs"), 60)
    yield from p.until("Ada's page follows to frame %s" % at, FRAME, lambda x: x == at, 60)
    p.review.close_review()
    put("over")
    yield from p.wait("Kim hears that it is over", lambda: got("heard"), 90)
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("a live review, Ada's side: %d ok, %d wrong" % (p.good, p.bad))
    return p


def browser(p, say):
    """Kim without Unreal. The tab of the second editor is an ordinary browser here: nothing of ours runs in that editor for it."""
    link = re.sub(r"//[^/:]+", "//127.0.0.1", got("link"))
    p.window.browser.load_url(link)
    yield from p.until("the door opens", "document.title", lambda x: "Join a live review" in str(x), 60)
    yield from p.ask("(()=>{rkt.type(rkt.q('#name'),'Kim');rkt.send(rkt.q('#form'))})()")
    # the review is a page inside that page
    inside = lambda script: "(()=>{const w=document.getElementById('page').contentWindow;if(!w.ReviewKit)return 'not there yet';if(!w.rkt)w.eval(%s);return w.eval(%s)})()" % (json.dumps(TOOLS.split("window.onerror")[0]), json.dumps(script))
    if not (yield from p.until("Kim is in Ada's review", inside(LIVE), on("Ada"), 180)):
        say("    the page: %s" % (yield from p.ask("document.body.textContent.replace(/\\s+/g,' ').slice(0,500)")))
        return p
    yield from p.until("the pictures come from Ada's Unreal", inside("rkt.t('.ue-status')"), lambda x: "Pictures from Ada" in str(x), 60)
    last, end = None, time.monotonic() + 300
    while not got("note") and time.monotonic() < end:
        now = yield from p.ask(inside(FRAME), 5)
        if now != last and isinstance(now, int):
            last = now
            put("kim", now)
        yield
    yield from p.until("there is a picture", inside("(()=>{const c=[...document.querySelectorAll('.rk-stage canvas')].find(x=>x.offsetParent);if(!c)return 0;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4096)n+=d[i]+d[i+1]+d[i+2];return n})()"), lambda n: isinstance(n, (int, float)) and n > 0, 90)
    yield from p.ask(inside("ReviewKit.open({format:'betterartifacts.feedback/1.3',review:ReviewKit.config.review||ReviewKit.config.id,round:1,reviewer:'Kim',comments:{overall:'Too wide at the end'}})"))
    yield from p.ask(inside("rkt.press('[data-act=\"live-now\"]')"))
    yield from p.until("Kim takes over", inside("rkt.press('[data-live=\"present\"]')"), lambda x: x == "ok")
    yield from p.until("Kim presents", inside(LIVE), lambda l: isinstance(l, list) and l[2] == "Kim", 60)
    put("presents")
    before = yield from p.ask(inside(FRAME))
    yield from p.ask(inside(STEP))
    now = yield from p.until("Kim steps", inside(FRAME), lambda x: isinstance(x, int) and x != before)
    put("theirs", now)
    yield from p.wait("Ada closes", lambda: got("over"), 200)
    yield from p.until("it says that it is over", "document.getElementById('over').hidden?'':document.getElementById('over').textContent", lambda x: "ended" in str(x), 60)
    put("heard")
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("a live review by link, Kim's side: %d ok, %d wrong" % (p.good, p.bad))
    return p


def guest(bench, say, engine):
    p = Person(say)
    engine.ask = lambda title, text, then: then(True)
    p.review.open_window()
    yield from p.until("the first page", "!!rkt.q('#join')", lambda x: x is True, 120)
    yield from p.wait("Ada's code", lambda: got("code") and True, 300)
    say("    there is: %s" % {f: os.path.getsize(os.path.join(AT, f)) for f in os.listdir(AT)})
    code = got("code")
    if not code or code == "none":
        return p
    if got("link"):
        return (yield from browser(p, say))
    yield from p.ask("(()=>{rkt.type(rkt.q('#code'),%s);rkt.type(rkt.q('#me'),'Kim');rkt.send(rkt.q('#join'))})()" % json.dumps(code))
    if not (yield from p.until("Kim is in Ada's review", LIVE, on("Ada"), 180)):
        say("    the page: %s" % (yield from p.ask("document.body.textContent.replace(/\\s+/g,' ').slice(0,500)")))
        return p
    say("    it says: %s" % (yield from p.ask("rkt.t('.ue-status')")))
    last, end = None, time.monotonic() + 300
    while not got("note") and time.monotonic() < end:
        now = yield from p.ask(FRAME, 5)
        if now != last and isinstance(now, int):
            last = now
            put("kim", now)
        yield
    says = yield from p.ask("rkt.t('.ue-status')")
    p.told("Live in the viewport" in str(says), "Kim has the effect in an own viewport, not as pictures from Ada's", says)
    yield from p.ask("ReviewKit.open({format:'betterartifacts.feedback/1.3',review:ReviewKit.config.review||ReviewKit.config.id,round:1,reviewer:'Kim',comments:{overall:'Too wide at the end'}})")
    yield from p.ask("rkt.press('[data-act=\"live-now\"]')")
    yield from p.until("Kim takes over", "rkt.press('[data-live=\"present\"]')", lambda x: x == "ok")
    yield from p.until("Kim presents", LIVE, lambda l: isinstance(l, list) and l[2] == "Kim", 60)
    put("presents")
    before = yield from p.ask(FRAME)
    yield from p.ask(STEP)
    now = yield from p.until("Kim steps", FRAME, lambda x: isinstance(x, int) and x != before)
    put("theirs", now)
    yield from p.wait("Ada closes", lambda: got("over"), 200)
    yield from p.until("it says that it is over", "document.body.textContent.replace(/\\s+/g,' ')", lambda x: "ended the live review" in str(x), 60)
    put("heard")
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    say("a live review, Kim's side: %d ok, %d wrong" % (p.good, p.bad))
    for _ in range(300):
        yield
    return p
