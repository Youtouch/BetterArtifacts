# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The first page of the window: what is selected, the running game, what waits for you, and every review so far."""
import glob
import os
import shutil
import time

import unreal

from . import pages
from review_kit_core import setup as S
from . import studio
from .check import Check
from .editor import chosen, name_of, quiet, selection
from .game import APART, Catch, Watch, apart, describe, path_of, worlds
from .session import LIVE_SIZE, Session, folder, read_json, results_folder, write
from .team import SHELF, get_latest, open_item, provider, rows, save_overview, SYNCS
from .together import LIVE

LOOK_EVERY = 0.5


class Home:
    def __init__(self, say, note=None):
        """note: something to say once the page is up."""
        self.say_to_page, self.note = say, note
        self.home = self.reload = False
        self.next = self.catcher = self.watch = self.check = self.finding = None
        self.agent, self.syncs = "", None
        self.paged, self.found = 0.0, None
        self.heard, self.last, self.looked, self.running, self.wants = {}, None, 0.0, [], None

    def page_file(self):
        out = folder("home.html")
        read = lambda name: open(os.path.join(S.HERE, name), encoding="utf-8").read()
        write(out, read("home.html").replace("/*RK-LINK*/", read("link.js"), 1))
        return out

    def close(self):
        if self.catcher:
            self.catcher.forget()
        if self.check:
            self.check.close()
        self.catcher = self.check = None

    def game_over(self):
        """Unreal is about to end the game, for whatever reason: let go of everything in it, or Unreal can't."""
        caught = bool(self.catcher)
        if self.catcher:
            self.catcher.forget()
        if self.check:
            self.check.game_over()
        self.catcher, self.watch, self.running, self.heard = None, None, [], {}
        if caught:
            self.wants = None
            self.tell("The game was stopped before a shot.")

    def tell(self, text):
        self.say_to_page({"is": "say", "text": text})

    def got(self, m):
        do = getattr(self, "on_" + m["is"], None)
        if not do:
            return
        try:
            do(m)
        except S.Problem as p:
            self.tell(str(p))
        except Exception as error:
            unreal.log_error(f"Review: {m['is']}: {error}")
            self.tell("Unreal could not do that: %s" % error)

    # ---------- what the page asks ----------
    def on_hello(self, m):
        self.agent = str(m.get("agent") or "")
        self.last, self.looked = None, 0.0
        if self.note:
            self.tell(self.note)
            self.note = None

    def on_selected(self, m):
        self.start(Session(*chosen(), say=self.say_to_page))

    def on_open(self, m):
        kept = read_json(os.path.join(folder(os.path.basename(str(m.get("id")))), "setup.json"))
        if not kept:
            raise S.Problem("That review is not on this computer any more.")
        if kept.get("team") and SHELF.read(kept["team"]):
            return self.on_team({"id": kept["team"]})
        self.start(self.again(kept))

    def again(self, kept):
        """A review of this computer, as it was left."""
        if kept["source"] in ("page", "text"):
            return pages.open_kept(kept, self.say_to_page)
        host = kept.get("with")
        return Session(kept["source"], kept["asset"], kept["name"], kept.get("at") or [0.0, 0.0, 0.0], kept.get("turn") or [0.0, 0.0, 0.0], say=self.say_to_page, host=host, compare=kept.get("compare"), sheet=kept.get("sheet"),
                           remote=bool(host) and kept["source"] != "game" and not unreal.EditorAssetLibrary.does_asset_exist(kept["asset"]))

    def on_team(self, m):
        """A review that somebody handed over."""
        self.start(open_item(str(m.get("id")), self.say_to_page, self.again))

    def on_name(self, m):
        LIVE.called(m.get("name"))
        self.last = None

    def on_overview(self, m):
        save_overview()
        self.tell("Saved as reviews.html in the project's ReviewKit folder. It opens in any browser.")

    def on_latest(self, m):
        get_latest()
        SHELF.all()
        self.tell("Up to date.")

    def on_file(self, m):
        """A review page or a text of the project."""
        self.start(pages.open_path(m.get("path"), self.say_to_page))

    def on_texts(self, m):
        """Somebody is about to choose a text: look for them, a little at every turn."""
        if not self.finding:
            self.finding = pages.texts()

    def start(self, session):
        LIVE.close()  # one that was being joined
        try:
            session.open()
        except Exception:
            quiet(session.close)
            raise
        self.next, self.reload = session, True

    # ---------- a colleague's review ----------
    def on_join(self, m):
        studio.refuse("live", "Joining a review")
        LIVE.join(m.get("name"), m.get("code"))
        self.tell("Connecting")

    def live_over(self, why):
        self.tell(why)

    def on_play(self, m):
        from .editor import subsystem
        subsystem("LevelEditorSubsystem").editor_request_begin_play()

    def on_catch(self, m):
        """asset: one of the effects heard; without it, the first one that starts."""
        self.wants = {"asset": m.get("asset")}
        if apart():
            self.tell(APART)
        if not worlds():
            self.on_play(m)

    def on_stop(self, m):
        self.wants = None
        self.close()

    def on_check(self, m):
        """Does everything the window counts on work in this Unreal? For people who set it up, and for bug reports."""
        if not self.check:
            self.wants = None
            self.check = Check(folder("check"), os.path.join(results_folder(), "unreal-check.txt"), self.agent, lambda text: self.say_to_page({"is": "say", "text": "Checking: %s" % text}))

    # ---------- every tick ----------
    def tick(self):
        if self.check:
            self.check.tick()
            if self.check.done:
                bad = sum(1 for x in self.check.lines if x.startswith("NO"))
                self.check = None
                self.tell("%s The report is in the project's ReviewKit folder as unreal-check.txt. It names nothing of your project." % ("Everything the review window needs works here." if not bad else "%d thing%s didn't work." % (bad, "" if bad == 1 else "s")))
            return
        if self.catcher:
            return self.catch_tick()
        if self.wants and self.running:
            self.catcher = Catch(self.running, self.wants["asset"], folder("new-shot"), 30, 60, LIVE_SIZE)
            return
        if self.watch:
            for _, _, asset in self.watch.new():
                self.heard[path_of(asset)] = {"asset": path_of(asset), "name": asset.get_name(), "at": time.monotonic()}
        if self.finding:
            try:
                next(self.finding)
            except StopIteration as found:
                self.finding = None
                self.say_to_page({"is": "texts", "texts": found.value or []})
        now = time.monotonic()
        if now - self.looked >= LOOK_EVERY:
            self.looked = now
            self.look()

    def look(self):
        was = [w["world"].get_path_name() for w in self.running]
        self.running = worlds()
        if self.syncs is None:
            self.syncs = provider() in SYNCS and provider()
        if [w["world"].get_path_name() for w in self.running] != was:
            self.watch = Watch(self.running) if self.running else None
            if not self.running:
                self.heard = {}
        SHELF.look_again()
        state = {"is": "home", "selected": self.selected(), "game": describe(self.running), "waiting": bool(self.wants),
                 "heard": [{"asset": h["asset"], "name": h["name"]} for h in sorted(self.heard.values(), key=lambda h: -h["at"])[:6]],
                 "reviews": self.reviews(), "pages": self.pages(), "folder": "ReviewKit", "me": LIVE.me(), "team": rows(LIVE.me()), "sync": self.syncs, "off": studio.settings().get("off"), "wrong": studio.wrong(), "later": len(SHELF.later), "joining": bool(LIVE.visiting)}
        if state != self.last:  # only what changed goes to the page
            self.last = state
            self.say_to_page(state)

    def selected(self):
        if self.running:
            return None
        try:
            got = selection()
            return {"name": name_of(got), "source": got[0], "count": len(got[5].get("sheet") or got[5].get("compare") or [0]), "sheet": bool(got[5].get("sheet"))}
        except S.Problem:
            return None
        except Exception as error:
            unreal.log(f"Review: selection: {error}")
            return None

    def pages(self):
        """The review pages in the project, looked for every few seconds."""
        if time.monotonic() - self.paged > 3 or self.found is None:
            self.paged, self.found = time.monotonic(), quiet(pages.pages) or []
        return self.found

    def reviews(self):
        out = []
        sent = results_folder()
        for path in glob.glob(folder("*", "setup.json")):
            kept = read_json(path)
            if not kept or not kept.get("review") or kept.get("team") in SHELF.items:
                continue
            files = glob.glob(os.path.join(sent, "%s-r*.feedback.json" % glob.escape(kept["review"])))
            out.append({"id": os.path.basename(os.path.dirname(path)), "name": kept["name"], "source": kept["source"], "versions": len(kept.get("shots") or []), "with": kept.get("with") or "",
                        "at": int(os.path.getmtime(path)), "sent": len(files)})
        return sorted(out, key=lambda r: -r["at"])[:40]

    def catch_tick(self):
        c = self.catcher
        if not worlds():
            self.close()
            self.wants = None
            self.tell("The game was stopped before a shot.")
            return
        try:
            c.tick()
        except Exception as error:
            unreal.log_error(f"Review: catching a shot: {error}")
            self.close()
            self.wants = None
            self.tell("Unreal could not catch that shot: %s" % error)
            return
        if c.state == "picture":
            self.say_to_page({"is": "progress", "text": "Caught it. Frame %d of up to %d" % (c.frame + 1, c.frames), "part": c.frame / float(c.frames)})
        if c.done:
            self.catcher, self.wants = None, None
            name = c.found.rsplit("/", 1)[-1]
            p, r = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
            session = Session("game", c.found, name, p, r, say=self.say_to_page)
            session.adopt(c)
            c.forget()
            shutil.rmtree(folder("new-shot"), ignore_errors=True)
            self.start(session)
