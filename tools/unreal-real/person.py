# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A review as two people do it, through the window itself: the page in Unreal's own browser is pressed and typed in, and what comes of it
is looked up in the page, in Unreal and in the files. Everything else here talks to our Python and leaves the page out."""
import glob
import json
import os
import sys
import time

import unreal

TOOLS = """window.rkt=window.rkt||{
 q:s=>document.querySelector(s), t:s=>{const e=document.querySelector(s);return e&&!e.hidden?e.textContent.replace(/\\s+/g,' ').trim():''},
 press:s=>{const e=document.querySelector(s);if(!e)return 'no '+s;e.click();return 'ok'},
 row:(l,w)=>{const e=[...document.querySelectorAll('#'+l+' button')].find(b=>b.textContent.includes(w));if(!e)return 'no row';e.click();return 'ok'},
 type:(e,v)=>{e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))},
 form:(f,o)=>{for(const k in o){const e=f.elements[k];if(e)rkt.type(e,o[k])}},
 send:f=>f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})),
 key:k=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}))};
window.onerror=(m)=>{console.log('RKT e '+JSON.stringify(String(m)))};"""


class Person:
    def __init__(self, say):
        import review_window
        self.window, self.say, self.heard, self.n, self.errors = sys.modules["review_window.window"].WINDOW, say, {}, 0, []
        self.review, self.good, self.bad = review_window, 0, 0
        take = self.window.take

        def hear(line, console=True):
            if line.startswith("RKT "):
                _, n, got = line.split(" ", 2)
                if n == "e":
                    self.errors.append(json.loads(got))
                else:
                    self.heard[n] = json.loads(got)
                return None
            return take(line, console)
        self.window.take = hear
        tell, self.told_ = self.window.say, []

        def say_(message):
            if message.get("is") == "say":
                self.told_.append(str(message.get("text"))[:200])
            return tell(message)
        self.window.say = say_

    def ask(self, script, wait=30):
        """What this comes to in the page."""
        self.n += 1
        n, end = str(self.n), time.monotonic() + wait
        while not self.window.browser and time.monotonic() < end:
            yield
        self.window.run_script("%s;console.log('RKT %s '+JSON.stringify((()=>{try{return %s}catch(e){return 'failed: '+e.message}})()??null))" % (TOOLS, n, script))
        while n not in self.heard and time.monotonic() < end:
            yield
        return self.heard.pop(n, "no answer")

    def until(self, what, script, ok, wait=60):
        """Asks the page until it is so."""
        end, got = time.monotonic() + wait, None
        began = time.monotonic()
        while time.monotonic() < end:
            got = yield from self.ask(script, 5)
            if ok(got):
                return self.told(True, what, "%.1f s" % (time.monotonic() - began), got)
            for _ in range(5):
                yield
        return self.told(False, what, "after %d s it is %s" % (wait, str(got)[:300]), None)

    def told(self, ok, what, more="", got=True):
        self.good, self.bad = self.good + bool(ok), self.bad + (not ok)
        self.say("  %s %s%s" % ("ok     " if ok else "NO     ", what, ": " + more if more else ""))
        return got if ok else None

    def wait(self, what, f, wait=60):
        end, got = time.monotonic() + wait, None
        while time.monotonic() < end:
            try:
                got = f()
            except Exception as error:
                got = None
                last = str(error)[:200]
            else:
                last = ""
            if got:
                return self.told(True, what, str(got)[:160] if got is not True else "", got)
            yield
        return self.told(False, what, last, None)


def lock(folder):
    """As Perforce leaves a project: every file is read-only until somebody checks it out. Folders are not."""
    for name in ("Content", "Config", "ReviewKit"):
        for d, _, files in os.walk(os.path.join(folder, name)):
            for f in files:
                at = os.path.join(d, f)
                if os.access(at, os.W_OK):  # the others are read-only since before Unreal started
                    os.chmod(at, 0o444)


def steps(bench, say, engine, locked=False):
    from review_kit_core import team
    from review_kit_core.together import LIVE
    from review_window import editor as E
    p = Person(say)
    engine = getattr(engine, "it", engine)
    engine.ask = lambda title, text, then: then(True)  # nobody is there to press Yes
    bar, pill = "rkt.t('.ue-status')", "rkt.t('.ue-team')"
    import cost
    asset = cost.scaled("/Game/Levels", bench.samples["effect"]["asset"], say) or bench.samples["effect"]["asset"]  # a studio's own, with less on lower qualities
    name = asset.rsplit("/", 1)[-1]
    has = lambda *w: lambda got: isinstance(got, str) and any(x in got for x in w)
    ok = lambda got: got == "ok"
    events = lambda kind: [f for d, _, files in os.walk(team.place()) for f in files if f.endswith("-%s.json" % kind)]

    settle = lambda: lock(engine.project()["folder"]) if locked else None
    if locked:
        say("    the project is %s, our code in %s" % (engine.project()["folder"], os.path.dirname(p.review.__file__)))
    settle()
    LIVE.called("Ada")
    unreal.EditorAssetLibrary.sync_browser_to_objects([asset])
    p.review.open_window()
    yield from p.until("the page answers", "document.title", lambda got: got != "no answer", 60)
    say("    it was loaded again %d times; by the console %s" % (p.window.again, p.window.console))
    yield from p.until("the first page shows the effect that is selected", "rkt.t('#sel-name')", has(name), 90)
    yield from p.until("Ada opens it", "rkt.press('#sel')", ok)
    if not (yield from p.until("it is live in the viewport", bar, has("Live in the viewport"), 180)):
        return p
    say("    the page: %s" % (yield from p.ask("[document.title,innerWidth,innerHeight,navigator.userAgent.replace(/.*(Chrome\\/\\d+).*/,'$1'),document.querySelectorAll('[data-ue]').length]")))
    s = p.window.session

    # by the frame, on each camera
    yield from p.ask("ReviewKit.playing()&&rkt.press('[data-act=\"play\"]')")
    frame = "+(/frame (\\d+)/.exec(rkt.t('.rk-time'))||[])[1]"
    yield from p.ask("(()=>{for(let i=%s;i>40;i--)rkt.press('[data-act=\"step-\"]');return 1})()" % frame)  # it may have stopped on the last frame, and there is none after that
    was = yield from p.ask(frame)
    yield from p.ask("rkt.press('[data-act=\"step+\"]')")
    yield from p.until("a step moves it by one frame", frame, lambda got: isinstance(got, int) and got == (was or 0) + 1)
    yield from p.until("the page has its picture", "(()=>{const c=[...document.querySelectorAll('.rk-stage canvas')].find(x=>x.offsetParent);if(!c)return 0;const g=c.getContext('2d');try{const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4096)n+=d[i]+d[i+1]+d[i+2];return n}catch(e){return -1}})()", lambda n: isinstance(n, (int, float)) and n != 0, 120)
    from review_kit_core import pictures
    shots = os.path.join(s.dir, "shots")
    for n in sorted(os.listdir(shots) if os.path.isdir(shots) else [])[:8]:
        with open(os.path.join(shots, n), "rb") as f:
            raw = f.read()
        say("    %s: %d bytes, brightness %s" % (n, len(raw), E.quiet(pictures.brightness, raw)))
    say("    a camera of our own takes them: %s; on its way: %s; the page shows: %s" % (s.plain, bool(s.job), (yield from p.ask("[rkt.t('.ue-status'),[...document.querySelectorAll('.rk-stage canvas')].map(c=>[c.width,c.height,!!c.offsetParent,c.closest('[data-cam]')&&c.closest('[data-cam]').dataset.cam])]"))))
    cams = yield from p.ask("[...document.querySelectorAll('[data-screenpick]')].map(b=>b.dataset.screenpick)")
    for cam in (cams or [])[:3] if isinstance(cams, list) else []:
        yield from p.until("the camera %s" % cam, "rkt.press('[data-screenpick=\"%s\"]')" % cam, ok)

    # Ada flies to where the sparks come at her, and steps on
    far = lambda a, b: sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5
    here = lambda: s.stage.view_of(s.stage.looking)["at"] if s.stage.looking else None
    yield from p.wait("the viewport looks through the camera", lambda: not s.job and s.stage.looking == (cams[:3][-1] if isinstance(cams, list) and cams else s.stage.looking) and here() and far(engine.view()["at"], here()) < 5, 60)
    eye, was = s.stage.eye.actor, here()
    there = [was[0] + 120, was[1] - 60, was[2] + 30]
    eye.set_actor_location(unreal.Vector(*there), False, True)
    yield from p.wait("she flies away from the camera", lambda: far(engine.view()["at"], there) < 5, 30)
    shots = s.n
    yield from p.ask("rkt.press('[data-act=\"step+\"]')")
    yield from p.wait("a picture of the next frame is taken", lambda: s.n > shots and not s.job, 60)
    if s.n <= shots or s.job:
        say("    pictures: %s before, %s now; on its way: %s; wanted: %s; the page is at %s; it waits for its effect: %s; at hand: %s" % (shots, s.n, s.job, s.want, s.now, s.stage.again(), sorted(s.have)))
    for _ in range(20):
        yield
    p.told(far(engine.view()["at"], there) < 5, "she is still where she flew", "%d cm from there" % far(engine.view()["at"], there))
    yield from p.ask("rkt.press('[data-screenpick][aria-pressed=\"true\"]')")
    yield from p.wait("a press on the camera takes her back", lambda: far(engine.view()["at"], was) < 5, 30)

    # what it costs, and where it is drawn over itself
    yield from p.until("the page says how many particles this frame has", "rkt.t('.ue-cost')", has("particle"))
    yield from p.ask("rkt.press('.ue-cost')")
    yield from p.until("it says in which part, and where the most are", "rkt.t('.ue-sheet')", has("At most"))
    yield from p.ask("rkt.press('.ue-all')")
    got = yield from p.until("the frames that nobody was on are counted", "rkt.t('.ue-sheet')", has("Counted on every frame"))
    say("    it costs: %s" % str(got)[:400])
    yield from p.ask("rkt.press('.ue-sheet .ue-cancel')")
    yield from p.wait("the viewport is back on her frame", lambda: not s.counting and not s.want and not s.job and s.stage.source.frame == s.now["frame"], 30)
    for _ in range(max(0, 12 - s.now["frame"])):  # she may have stopped it before its first particle
        on = s.now["frame"]
        yield from p.ask("rkt.press('[data-act=\"step+\"]')")
        end = time.monotonic() + 10
        while time.monotonic() < end and not (s.now["frame"] > on and not s.want):
            yield
    yield from p.wait("it has begun on the frame she is on", lambda: s.now["frame"] >= 12 and not s.want and not s.job, 60)

    def seen():
        file = max((f for f in s.have.values() if os.path.exists(f)), key=os.path.getmtime, default=None)
        if file:
            with open(file, "rb") as f:
                raw = f.read()
            return (len(raw), round(pictures.brightness(raw) or -1, 1)) if raw[:4] == b"\x89PNG" else (len(raw), None)
    mode, lit = lambda: str(E.quiet(unreal.AutomationLibrary.get_editor_active_viewport_view_mode)), seen()
    usual = mode()
    for name_ in ("Overdraw", "Shader complexity", "Wireframe", "As in the game"):
        yield from p.ask("(rkt.press('[data-ue=\"ways\"]'),[...document.querySelectorAll('.ue-ways button')].find(b=>b.textContent.includes('%s')).click(),1)" % name_)
        yield from p.until("the page shows it as: %s" % name_, "rkt.t('[data-ue=\"ways\"]')", lambda got, w=name_: got == w)
        yield from p.wait("a picture of that comes", lambda: s.have and not s.job and not s.want, 60)
        now, how = seen(), mode()
        alike = bool(now and lit and None not in (now[1], lit[1]) and abs(now[1] - lit[1]) < 1)
        p.told((how == usual) == alike == (name_ == "As in the game"), "the viewport and the picture go with it", "%s; the picture %s, as in the game %s; by a camera of our own: %s" % (how, now, lit, s.plain))

    # as players have it whose effects quality is lower, which this effect has fewer particles for
    level = lambda: E.quiet(unreal.SystemLibrary.get_console_variable_int_value, "sg.EffectsQuality")
    many = lambda: sum(sum(parts.values()) for f, parts in (s.stage.counts() or {}).items() if int(f) <= s.now["frame"])
    frame, had, full = s.now["frame"], level(), None
    yield from p.wait("its particles up to this frame are counted", lambda: not s.job and not s.want and s.stage.source.frame == frame and many(), 60)
    full = many()
    for name_ in ("As on Low", "As on High", "As on Low", "As in the game"):
        low = name_ == "As on Low"
        yield from p.ask("(rkt.press('[data-ue=\"ways\"]'),[...document.querySelectorAll('.ue-ways button')].find(b=>b.textContent.includes('%s')).click(),1)" % name_)
        yield from p.until("the page shows it %s" % name_, "rkt.t('[data-ue=\"ways\"]')", lambda got, w=name_: got == w)
        yield from p.wait("the same frame of it stands there", lambda: not s.job and not s.want and not s.stage.again() and s.stage.source.frame == frame and s.have and str(frame) in (s.stage.counts() or {}), 60)
        p.told((many() < full) == low and (level() == 0 if low else level() == had if name_ == "As in the game" else level() == 2), "it has the particles of that quality", "%d up to frame %d, and %d as it was; the editor's quality is %s, and was %s" % (many(), frame, full, level(), had))

    # the same effect in the dark: a closed room stands in the level for a moment, and she looks at it in there
    room, middle = [], [was[0] + 6000.0, was[1], was[2] + 1000.0]
    for axis in range(3):
        for side in (-1, 1):
            a = E.subsystem("EditorActorSubsystem").spawn_actor_from_object(unreal.load_asset("/Engine/BasicShapes/Cube"), unreal.Vector(*[m + (side * 1000.0 if n == axis else 0.0) for n, m in enumerate(middle)]), unreal.Rotator(), True)
            a.set_actor_scale3d(unreal.Vector(*[0.5 if n == axis else 20.5 for n in range(3)]))
            room.append(a)
    yield from p.ask("rkt.press('[data-screenpick][aria-pressed=\"true\"]')")
    yield from p.wait("the viewport looks through the camera again", lambda: not s.job and not s.want and here() and far(engine.view()["at"], here()) < 5 and seen(), 60)
    first, lit = [list(c.get_world_location().to_tuple()) for c in s.stage.source.parts][0], seen()
    s.stage.eye.actor.set_actor_location(unreal.Vector(middle[0] - 300.0, middle[1], middle[2]), False, True)
    yield from p.wait("she stands in the room", lambda: far(engine.view()["at"], middle) < 400, 30)
    yield from p.ask("rkt.press('[data-ue=\"place\"]')")
    yield from p.until("the page comes with that place, and it is the one in sight", "(document.querySelector('[data-screenpick][aria-pressed=\"true\"]')||{}).textContent", has("place 2"), 60)
    yield from p.wait("the effect stands in the room", lambda: s.stage.place and far(s.stage.source.parts[0].get_world_location().to_tuple(), middle) < 1000 and not s.job and not s.want and s.have, 60)
    for _ in range(30):
        yield
    dark = seen()
    p.told(bool(lit and dark and None not in (lit[1], dark[1])) and dark[1] < lit[1] - 5, "it is darker there, in the picture too", "%s, and outside %s" % (dark, lit))
    yield from p.ask("document.querySelector('[data-screenpick]').click()")
    yield from p.wait("a press on the first camera has it outside again", lambda: not s.stage.place and far(s.stage.source.parts[0].get_world_location().to_tuple(), first) < 300 and not s.job, 60)
    for a in room:
        a.destroy_actor()

    # a reference beside it: three pictures as the frames of a clip, and a clip that the page records, if Unreal's browser can
    n = len(s.setup["shots"])
    MAKE = """(window._made=null,(async()=>{try{const files=new DataTransfer();%s;
      const f=rkt.q('.ue-sheet form');f.elements.file.files=files.files;f.elements.file.dispatchEvent(new Event('change',{bubbles:true}));f.querySelector('.ue-main').click();window._made='sent '+files.files.length}catch(e){window._made='failed: '+e}})(),1)"""
    PICTURES = """for(const [i,c] of ['#f00','#0f0','#00f'].entries()){const cv=document.createElement('canvas');cv.width=640;cv.height=360;const g=cv.getContext('2d');g.fillStyle=c;g.fillRect(0,0,640,360);files.items.add(new File([await new Promise(r=>cv.toBlob(r,'image/png'))],'flash.'+(i+8)+'.png',{type:'image/png'}))}"""
    CLIP = """const cv=document.createElement('canvas');cv.width=320;cv.height=180;const g=cv.getContext('2d'),rec=new MediaRecorder(cv.captureStream(30),{mimeType:'video/webm'}),parts=[];rec.ondataavailable=e=>parts.push(e.data);
      const over=new Promise(r=>{rec.onstop=r});rec.start();for(let i=0;i<30;i++){g.fillStyle=i<15?'#f00':'#00f';g.fillRect(0,0,320,180);await new Promise(r=>setTimeout(r,60))}rec.stop();await over;files.items.add(new File(parts,'range.webm',{type:'video/webm'}))"""
    for name_, make in (("three pictures", PICTURES), ("a clip", CLIP)):
        if name_ == "a clip":
            can = yield from p.ask("[!!window.MediaRecorder&&MediaRecorder.isTypeSupported('video/webm'),document.createElement('video').canPlayType('video/webm'),document.createElement('video').canPlayType('video/mp4; codecs=\"avc1.42E01E\"')]")
            say("    Unreal's browser: records .webm %s, plays .webm %r, plays .mp4 %r" % tuple(can if isinstance(can, list) and len(can) == 3 else ("?", can, "?")))
            if not (isinstance(can, list) and can[0] and can[1]):
                break
        yield from p.ask("(rkt.press('[data-ue=\"compare\"]'),rkt.press('[data-ue=\"reference\"]'),1)")
        yield from p.until("the form for a reference", "!!rkt.q('.ue-sheet [name=\"file\"]')", lambda got: got is True)
        yield from p.ask(MAKE % make)
        yield from p.until("the page sent %s" % name_, "window._made||rkt.t('.ue-sheet .ue-wrong')", has("sent"), 60)
        n += 1
        yield from p.wait("%s beside it, as a version" % name_, lambda want=n: len(s.setup["shots"]) == want, 120)
        say("    it is: %s" % ({k: s.setup["shots"][-1].get(k) for k in ("label", "frames", "reference")} if s.setup["shots"] else None))
        yield from p.until("the page is there with it", "ReviewKit.versions().length", lambda got, want=n: got == want + 1, 60)
        yield from p.ask("(ReviewKit.show(ReviewKit.versions()[ReviewKit.versions().length-1].id),1)")
        yield from p.until("and shows its picture", "(()=>{const c=[...document.querySelectorAll('.ue-cam canvas')].find(x=>x.offsetParent&&!x.parentNode.classList.contains('ue-old'));if(!c)return 0;try{c.getContext('2d').getImageData(20,20,1,1);return [c.width,'not from a file']}catch(e){return [c.width,'from a file']}})()", lambda got, want=640 if n == 1 else 320: isinstance(got, list) and got == [want, "from a file"], 60)
        sizes = [os.path.getsize(f) for f in sorted(glob.glob(os.path.join(s.dir, "shots", "**", "reference-*"), recursive=True))]
        say("    its frames: %d files of %s bytes" % (len(sizes), sizes[:3]))
        yield from p.ask("(ReviewKit.show(ReviewKit.versions()[0].id),1)")

    def stands():
        """Where it stands by Unreal's own collections, as the Content Browser shows them."""
        tags = unreal.get_engine_subsystem(unreal.AssetTagsSubsystem)
        return [n for n in E_team.LISTS if tags.collection_exists(n) and asset in [str(x.package_name) for x in tags.get_assets_in_collection(n)]]
    from review_kit_core import team as E_team

    # over to Kim
    yield from p.until("Ada presses Hand over", "rkt.press('[data-ue=\"hand\"]')", ok)
    yield from p.until("the form opens", "!!rkt.q('.ue-sheet form')", lambda got: got is True)
    say("    it says: %s" % str((yield from p.ask("rkt.t('.ue-sheet form')")))[:500])
    yield from p.ask("(()=>{const f=rkt.q('.ue-sheet form');rkt.form(f,{to:'Kim',note:'Is the tail too long up close?',me:'Ada'});rkt.send(f)})()")
    yield from p.wait("the review is in the project's files", lambda: events("handed"), 120)
    yield from p.wait("the Content Browser has it among what is in review", lambda: stands() == [E_team.LISTS[1]], 40)
    yield from p.until("Ada's page says who has it", pill, has("Kim"))
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda got: got is True)

    # a value, of a material
    paint = bench.samples["material"]["asset"]
    unreal.EditorAssetLibrary.sync_browser_to_objects([paint])
    yield from p.until("the material is selected", "rkt.t('#sel-name')", has(paint.rsplit("/", 1)[-1]), 30)
    yield from p.ask("rkt.press('#sel')")
    yield from p.until("it is live in the viewport", bar, has("Live in the viewport"), 120)
    s = p.window.session
    first, bright = s.setup["cameras"][0]["id"], {}
    yield from p.ask("rkt.press('[data-ue=\"even\"]')")
    tab = "(document.querySelector('[data-screenpick][aria-pressed=\"true\"]')||{}).textContent"
    yield from p.until("it stands in even light, under a clear sky", tab, has("Clear sky"), 60)
    for id_, name_ in (("clear-sky", "Clear sky"), ("cloudy", "Cloudy"), ("overcast", "Overcast")):
        yield from p.ask("[...document.querySelectorAll('[data-screenpick]')].find(b=>b.textContent=='%s').click()" % name_)
        file = yield from p.wait("a picture of it: %s" % name_, lambda i=id_: next((f for k, f in s.have.items() if '"%s"' % i in str(k) and os.path.exists(f)), None) if not s.job else None, 90)
        if file:
            with open(file, "rb") as f:
                bright[id_] = round(pictures.brightness(f.read()) or -1, 1)
    p.told(len(bright) == 3 and min(bright.values()) > 20 and s.stage.place and s.stage.place[0][2] < -100000, "each is lit, far below the level", str(bright))
    yield from p.ask("document.querySelector('[data-screenpick]').click()")
    yield from p.wait("and back in the level's own light", lambda: not s.stage.place and not s.job and s.stage.looking == first, 60)
    yield from p.ask("rkt.press('[data-panel=\"tweak\"]')")
    range_ = yield from p.ask("(()=>{const r=rkt.q('.rk-range[data-k]');return r&&[r.dataset.k,+r.min,+r.max,+r.value]})()")
    if p.told(isinstance(range_, list), "there is a value to move", str(range_)):
        k, low, high, now = range_
        to = high if abs(high - now) > abs(low - now) else low
        yield from p.ask("rkt.type(rkt.q('.rk-range[data-k=\"%s\"]'),%r)" % (k, to))
        yield from p.wait("the material in the viewport has it", lambda: [round(c.get_scalar_parameter_value("Glow"), 3) for c in s.stage.source.copies] if any(abs(c.get_scalar_parameter_value("Glow") - to) < 0.01 for c in s.stage.source.copies) else None)
        say("    it was %s; the page has %s" % (now, (yield from p.ask("JSON.stringify(ReviewKit.versions().map(v=>v.tokens))"))))
        yield from p.ask("rkt.press('[data-ue=\"apply\"]')")
        yield from p.wait("Apply puts it into the project", lambda: paint in E.unsaved() or None)
        say("    the window said: %s" % p.told_[-3:])
        unreal.EditorAssetLibrary.save_asset(paint, False)

        yield from p.ask("rkt.press('[data-ue=\"home\"]')")
        yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda got: got is True)

    # the graphs of a Blueprint: a copy of one that comes with Unreal
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    theirs = next((str(a.package_name) for a in registry.get_assets_by_class(unreal.TopLevelAssetPath("/Script/Engine", "Blueprint"), False) or [] if str(a.asset_name) == "BP_SkeletalMeshPreview"), None)
    logic = "/Game/Person/BP_Logic"
    if p.told(theirs and unreal.EditorAssetLibrary.duplicate_asset(theirs, logic), "there is a Blueprint with graphs", str(theirs)):
        unreal.EditorAssetLibrary.sync_browser_to_objects([logic])
        yield from p.until("the Blueprint is selected", "rkt.t('#sel-name')", has("BP_Logic"), 30)
        yield from p.ask("rkt.press(rkt.q('#also')&&!rkt.q('#also').hidden?'#also':'#sel')")
        yield from p.until("it opens", "[...document.querySelectorAll('[data-screenpick]')].map(b=>b.textContent)", lambda got: isinstance(got, list) and len(got) > 1, 120)
        s = p.window.session
        drawn = [x["id"] for x in s.graphs_for_page()["pages"]]
        most = max(s.graphs_for_page()["pages"], key=lambda x: len(x["nodes"]))
        yield from p.ask("document.querySelector('[data-screenpick=\"%s\"]').click()" % most["id"])
        yield from p.until("its nodes are on the page", "document.querySelectorAll('.ue-graph[data-cam=\"%s\"] .ue-gnode').length" % most["id"], lambda got: got == len(most["nodes"]), 30)
        say("    %d views of it: %s" % (len(drawn), (yield from p.ask("(()=>{const all=[...document.querySelectorAll('.ue-graph[data-cam=\"%s\"] .ue-gnode')].filter(n=>!n.classList.contains('ue-g-comment')),r=all.map(n=>n.getBoundingClientRect());let over=0;r.forEach((a,i)=>r.forEach((b,j)=>{if(j>i&&a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)over++}));return all.length+' nodes, '+document.querySelectorAll('.ue-graph[data-cam=\"%s\"] path').length+' wires, '+over+' pairs that touch'})()" % (most["id"], most["id"])))))
        yield from p.wait("the editor heard which graph is in sight", lambda: s.on_graph == most["id"], 20)
        yield from p.ask("rkt.press('[data-ue=\"home\"]')")
        yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda got: got is True)

    # Kim, later
    settle()
    LIVE.called("Kim")
    p.review.close_review()
    for _ in range(20):
        yield
    p.review.open_window()
    yield from p.until("Kim finds it under what waits", "rkt.t('#todo')", has(name), 90)
    yield from p.wait("and the Content Browser among what waits for Kim", lambda: stands() == [E_team.LISTS[0]], 40)
    yield from p.ask("rkt.row('todo',%s)" % json.dumps(name))
    yield from p.until("it opens live for Kim", bar, has("Live in the viewport"), 180)
    yield from p.until("it says who it is from", pill, has("From Ada"))
    yield from p.ask("ReviewKit.open({format:'betterartifacts.feedback/1.3',review:ReviewKit.config.id,round:1,reviewer:'Kim',state:{v:1,marks:[{id:'m1',kind:'pin',opt:'today',x:300,y:200,label:'Too long here',t:0.15,color:'#ffb020'}]}})")
    yield from p.until("Kim presses Answer", "rkt.press('[data-ue=\"answer\"]')", ok)
    yield from p.until("Kim approves", "(()=>{const f=rkt.q('.ue-sheet form');if(!f)return 'no form';f.querySelector('input[value=\"approved\"]').click();if(f.querySelector('.ue-main').disabled)return 'disabled: '+f.textContent.slice(0,300);rkt.send(f);return 'ok'})()", ok)
    yield from p.wait("the answer is in the project's files", lambda: events("answer"), 120)
    yield from p.ask("rkt.press('[data-ue=\"home\"]')")
    yield from p.until("back on the first page", "!!rkt.q('#todo')", lambda got: got is True)

    # Ada again, and somebody opens another level meanwhile
    settle()
    LIVE.called("Ada")
    p.review.close_review()
    for _ in range(20):
        yield
    p.review.open_window()
    say("    the lists: %s" % (yield from p.until("Ada's lists are there", "rkt.t('#which')", has("Approved"), 60)))
    yield from p.ask("(()=>{const b=[...document.querySelectorAll('#which button')].find(x=>/Approved/.test(x.textContent));b&&b.click();return 'ok'})()")
    yield from p.until("Ada finds it among the approved ones", "rkt.t('#handed')", has(name), 30)
    yield from p.ask("rkt.row('handed',%s)" % json.dumps(name))
    yield from p.wait("the Content Browser has it among the approved ones", lambda: stands() == [E_team.LISTS[3]], 40)
    yield from p.until("it says that Kim approved it", pill, has("Approved by Kim"), 180)
    from review_kit_core import gate
    here = engine.project()["folder"]
    from review_kit_core import rounds
    say("    a submit now: %s" % gate.look(here, [gate.short(here, E.file_of_package(asset))], rounds.read_all(team.place())))
    E.subsystem("LevelEditorSubsystem").new_level("/Game/Person/L_Other")
    for _ in range(60):
        yield
    w = p.window
    say("    the browser: the same one %s, loaded again %d times, title %r, its address %s" % (E.quiet(w.find_browser) == w.browser, w.again, str(E.quiet(w.browser.get_title_text)) if w.browser else None, str(E.quiet(w.browser.get_url))[-40:] if w.browser else None))
    yield from p.until("the page is there again in another level", "document.title", lambda got: isinstance(got, str) and got and got != "no answer" and not got.startswith("failed"), 120)
    say("    it says: %s" % (yield from p.ask("[document.title,rkt.t('.ue-status'),rkt.t('#sel-name')]")))

    # a colleague without Unreal, by a link: the door answers
    yield from p.until("Ada presses Live review", "rkt.press('[data-ue=\"live\"]')", ok)
    yield from p.ask("(()=>{const f=rkt.q('.ue-sheet form');rkt.form(f,{me:'Ada'});rkt.send(f)})()")
    links = yield from p.until("there is a code and a link", "[...document.querySelectorAll('.ue-sheet textarea')].map(x=>x.value)", lambda got: isinstance(got, list) and len(got) > 0 and all(got))
    if links:
        import threading
        import urllib.request
        got = []

        def knock():
            try:
                with urllib.request.urlopen(links[-1].split("#")[0], timeout=20) as r:
                    got.append("%d, %d bytes" % (r.status, len(r.read())))
            except Exception as error:
                got.append("NO " + type(error).__name__ + " " + str(error)[:120])
        threading.Thread(target=knock, daemon=True).start()
        yield from p.wait("the link's page comes", lambda: got and got[0].startswith("200") and got[0], 40)
        if got and not got[0].startswith("200"):
            say("    " + got[0])
    p.review.close_review()
    yield
    now = lambda: unreal.SystemLibrary.get_game_time_in_seconds(E.any_world())
    for _ in range(20):
        yield
    was = now()
    for _ in range(40):
        yield
    say("    after the review, 40 turns take the level %.2f s on" % (now() - was))
    p.told(not p.errors, "no error in the page", "; ".join(p.errors)[:600])
    left = [a.get_actor_label() for a in E.subsystem("EditorActorSubsystem").get_all_level_actors() if str(a.get_actor_label()).startswith("Review")]
    ours = [n for n in E.unsaved() if "Review" in n]
    p.told(not ours, "and nothing of ours is unsaved", "the tab is %s; unsaved: %s" % (p.window.blueprint and p.window.blueprint.get_path_name(), ours))
    p.told(not left, "nothing of ours is left in the level", str(left) if left else "")
    say("a review by two people: %d ok, %d wrong" % (p.good, p.bad))
    return p
