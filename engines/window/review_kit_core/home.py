# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The first page of the window: what is selected, the running game, what waits for you, and every review so far."""
import glob
import os
import re
import shutil
import threading
import time

from . import extend, pages
from . import setup as S
from . import studio
from .engine import ENGINE as E
from .engine import Engine
from .files import folder, free_name, quiet, read_json, results_folder, write
from .moment import Moment
from .session import LIVE_SIZE, PASSING, Session
from .several import Several
from .speak import about, choose, into
from .team import SHELF, control, get_latest, open_item, rows, save_overview
from .together import LIVE

LOOK_EVERY = 0.5
MOST_LISTED = 500
REMOVED = "removed"  # the folder of the ones taken out of the list


def tidy():
    """Once after the editor started, beside it: what was removed goes, and so do pictures left behind when it ended with a review open."""
    where, now = folder(), time.time()

    def go():
        shutil.rmtree(os.path.join(where, REMOVED), ignore_errors=True)
        for at in glob.glob(os.path.join(glob.escape(where), "*", "*")):
            if os.path.basename(at) in PASSING and os.path.isdir(at):
                for file in glob.glob(os.path.join(glob.escape(at), "**", "*"), recursive=True):
                    try:
                        if os.path.isfile(file) and os.stat(file).st_mtime < now - 86400:  # not the ones of another editor that is open
                            os.remove(file)
                    except OSError:
                        pass
    threading.Thread(target=go, name="review-tidy", daemon=True).start()


class Home(Several):
    def __init__(self, say, note=None):
        """note: something to say once the page is up."""
        self.say_to_page, self.note = say, note
        self.home = self.reload = False
        self.next = self.paper = self.catcher = self.watch = self.check = self.finding = None
        self.agent, self.syncs, self.changes, self.kept = "", None, "", {}
        self.paged, self.found = 0.0, None
        self.heard, self.last, self.looked, self.game, self.wants = {}, None, 0.0, {"running": [], "words": "", "warn": ""}, None

    def page_file(self):
        out = folder("home.html")
        write(out, into(S.file("home.html").replace("/*RK-LINK*/", S.file("link.js"), 1)))
        return out

    def close(self):
        if self.catcher:
            self.catcher.forget()
        if self.check:
            self.check.close()
        if self.handing:
            self.handing.close()  # the one that was open goes out of the level
        self.catcher = self.check = self.handing = None

    def game_over(self):
        """The game is about to end, for whatever reason: let go of everything in it, or the engine can't."""
        caught = bool(self.catcher)
        if self.catcher:
            self.catcher.forget()
        if self.check:
            self.check.game_over()
        self.catcher, self.watch, self.heard, self.game = None, None, {}, {"running": [], "words": "", "warn": ""}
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
            E.log(f"{m['is']}: {error}", True)
            self.tell("%s could not do that: %s" % (E.name, error))

    # ---------- what the page asks ----------
    def on_hello(self, m):
        self.agent = str(m.get("agent") or "")
        self.last, self.looked = None, 0.0
        if self.note:
            self.tell(self.note)
            self.note = None

    def on_selected(self, m):
        x, passed = E.chosen(m.get("source")), None
        if x["source"] == "level":
            passed = E.selected().get("passed")
        x = x if m.get("source") else extend.dress(x)
        self.start(Session(x["source"], x["asset"], x["title"], x["at"], x["turn"], x["more"], say=self.say_to_page))
        if passed:
            self.next.note = ("%s isn't open." if passed["closed"] else "%s can't be reviewed by itself.") % passed["name"] + " This is the level that is open."
        if x.get("alone"):
            self.next.note = "This is %s alone. What you selected with it can't stand beside it in one review." % x["title"]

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
        return Session(kept["source"], kept["asset"], kept["name"], kept.get("at") or [0.0, 0.0, 0.0], kept.get("turn") or [0.0, 0.0, 0.0], say=self.say_to_page, host=host, compare=kept.get("compare"), sheet=kept.get("sheet"), group=kept.get("group"),
                           type_=kept.get("type"), remote=bool(host) and kept["source"] != "game" and not E.exists(kept["asset"]))

    def on_remove(self, m):
        """Takes a review of this computer out of the list. It is there for Undo until the editor is started the next time."""
        id_ = os.path.basename(str(m.get("id")))
        if not os.path.isfile(folder(id_, "setup.json")):
            raise S.Problem("That review is not on this computer any more.")
        shutil.rmtree(folder(REMOVED, id_), ignore_errors=True)
        os.makedirs(folder(REMOVED), exist_ok=True)
        try:
            os.rename(folder(id_), folder(REMOVED, id_))
        except OSError as error:  # another program has a file of it open
            raise S.Problem("It could not be removed now: %s" % error)
        self.looked = 0.0
        self.say_to_page({"is": "removed", "id": id_, "name": str((read_json(folder(REMOVED, id_, "setup.json")) or {}).get("name") or "It")})

    def on_unremove(self, m):
        id_ = os.path.basename(str(m.get("id")))
        if not os.path.isdir(folder(REMOVED, id_)) or os.path.exists(folder(id_)):
            raise S.Problem("It can't be brought back any more.")
        os.rename(folder(REMOVED, id_), folder(id_))
        self.looked = 0.0

    def on_team(self, m):
        """A review that somebody handed over."""
        self.start(open_item(str(m.get("id")), self.say_to_page, self.again))

    def on_name(self, m):
        LIVE.called(m.get("name"))
        self.last = None

    def on_speak(self, m):
        choose(bool(m.get("english")))
        self.last, self.reload = None, True

    def on_overview(self, m):
        self.paper = save_overview()
        self.tell("Saved as reviews.html in the project's ReviewKit folder. It opens in any browser." if not self.paper else "Asking %s who submitted the answers" % self.paper.name)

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
        E.start_game()

    def on_catch(self, m):
        """asset: one of the effects heard; without it, the first one that starts. moment: not an effect but the game from now on,
        for so many seconds."""
        game = E.game()
        self.wants = {"asset": m.get("asset")} if not m.get("moment") else {"asset": E.level()["asset"], "moment": Moment(m["moment"], bool(game["running"]), self.say_to_page)}
        if game["warn"]:
            self.tell(game["warn"])
        if not game["running"]:
            self.on_play(m)

    def on_stop(self, m):
        self.wants = None
        self.close()

    def on_check(self, m):
        """Does everything the window counts on work in this engine? For people who set it up, and for bug reports."""
        if not self.check:
            self.wants = None
            self.check = E.check(folder("check"), free_name(os.path.join(results_folder(), "%s-check.txt" % S.slug(E.name))), self.agent, lambda text: self.say_to_page({"is": "say", "text": "Checking: %s" % text}))

    # ---------- every tick ----------
    def tick(self):
        if self.check:
            self.check.tick()
            if self.check.done:
                bad = self.check.bad
                self.check = None
                self.tell("%s The report is in the project's ReviewKit folder as %s-check.txt. It names nothing of your project." % ("Everything the review window needs works here." if not bad else "%d thing%s didn't work." % (bad, "" if bad == 1 else "s"), S.slug(E.name)))
            return
        try:
            if self.several_tick():
                return
        except S.Problem as p:
            self.tell(str(p))
        if self.catcher:
            return self.catch_tick()
        if self.wants and self.game["running"]:
            soon = self.wants.get("moment")
            if not soon:
                self.catcher = E.catch(self.wants["asset"], folder("new-shot"), 30, 60, LIVE_SIZE)
                return
            if soon.due():
                self.catcher = E.catch(self.wants["asset"], folder("new-shot"), soon.frames, 60, LIVE_SIZE, None, None, True)
                return
        if self.watch:
            for x in self.watch.new():
                self.heard[x["asset"]] = dict(x, at=time.monotonic())
        if self.paper and self.paper.done:
            known, self.paper = self.paper.known, None
            save_overview(known or {})
            self.tell("Saved as reviews.html in the project's ReviewKit folder. It opens in any browser." + ("" if known is not None else " Who submitted the answers is not on it: source control could not be asked."))
        if self.finding:
            try:
                next(self.finding)
            except StopIteration as found:
                self.finding = None
                self.say_to_page({"is": "texts", "texts": found.value or []})
        now = time.monotonic()
        if now >= self.looked:
            self.look()
            self.looked = now + max(LOOK_EVERY, 50 * (time.monotonic() - now))  # never more than a fiftieth of the editor's time

    def look(self):
        if extend.load() and self.last and not extend.wrong():
            self.tell("Your studio's extensions were loaded again.")
        was, self.game = self.game["running"], E.game()
        if self.syncs is None:
            own = quiet(E.control)
            self.changes = own.name if own and own.name.startswith(("Perforce", "Git")) and getattr(E.things, "__func__", None) is not Engine.things else ""
            it = control()
            self.syncs = it.name if it and it.in_parts else False
        if self.game["running"] != was:
            self.watch = E.watch() if self.game["running"] else None
            if not self.game["running"]:
                self.heard = {}
        SHELF.look_again()
        state = {"is": "home", "selected": self.selected(), "game": self.game["words"], "waiting": bool(self.wants), "moment": bool(self.wants and self.wants.get("moment")),
                 "heard": [{"asset": h["asset"], "name": h["name"]} for h in sorted(self.heard.values(), key=lambda h: -h["at"])[:6]],
                 "reviews": self.reviews(), "pages": self.pages(), "folder": "ReviewKit", "me": LIVE.me(), "team": rows(LIVE.me()), "sync": self.syncs, "changes": self.changes, "off": studio.settings().get("off"), "wrong": studio.wrong() or extend.wrong(), "later": len(SHELF.later), "away": SHELF.away, "joining": bool(LIVE.visiting), "speaks": about()}
        if state != self.last:  # only what changed goes to the page
            self.last = state
            self.say_to_page(state)

    def selected(self):
        try:
            got = E.selected()
            more, source, also = got["more"], got["source"], list(got.get("also") or [])
            if self.game["running"] and source != "data":  # only values can be reviewed while a game runs
                if "data" not in also:
                    return None
                return {"name": got["name"], "source": "data", "count": 1, "sheet": False, "also": []}
            return {"name": got["title"], "source": source, "count": len(more.get("sheet") or more.get("compare") or more.get("group") or [0]), "sheet": bool(more.get("sheet")), "also": also, "what": (lambda i: i.title if i else "")(extend.kind_of(got)), "several": int(got.get("several") or 0), "opens": bool(got.get("opens")), "passed": got.get("passed")}
        except S.Problem:
            return None
        except Exception as error:
            E.log(f"selection: {error}")
            return None

    def pages(self):
        """The review pages in the project, looked for every few seconds."""
        if time.monotonic() - self.paged > 3 or self.found is None:
            self.paged, self.found = time.monotonic(), quiet(pages.pages) or []
        return self.found

    def reviews(self):
        """This computer's own reviews, the newest first. A set up is read again only when it changed."""
        out, sent, there = [], {}, folder()
        for name in os.listdir(results_folder()) if os.path.isdir(results_folder()) else []:
            m = re.fullmatch(r"(.+)-r\d.*\.feedback\.json", name)
            if m:
                sent[m.group(1)] = sent.get(m.group(1), 0) + 1
        now = {}
        for d in os.scandir(there) if os.path.isdir(there) else []:
            try:
                changed = os.stat(os.path.join(d.path, "setup.json")).st_mtime_ns
            except OSError:
                continue
            was = self.kept.get(d.name)
            now[d.name] = was if was and was[0] == changed else (changed, self.about(read_json(os.path.join(d.path, "setup.json"))))
        self.kept = now
        for id_, (changed, about) in now.items():
            if about and about["team"] not in SHELF.items:
                out.append(dict({k: v for k, v in about.items() if k not in ("team", "review")}, id=id_, at=changed // 1000000000, sent=sent.get(about["review"], 0)))
        return sorted(out, key=lambda r: -r["at"])[:MOST_LISTED]

    def about(self, kept):
        if not kept or not kept.get("review"):
            return None
        return {"name": kept["name"], "source": kept["source"], "versions": len(kept.get("shots") or []), "with": kept.get("with") or "", "team": kept.get("team"), "review": kept["review"]}

    def catch_tick(self):
        c, lost = self.catcher, getattr(self.catcher, "lost", 0)
        if not E.game()["running"]:
            self.close()
            self.wants = None
            self.tell("The game was stopped before a shot.")
            return
        try:
            c.tick()
        except Exception as error:
            E.log(f"catching a shot: {error}", True)
            self.close()
            self.wants = None
            self.tell("%s could not catch that shot: %s" % (E.name, error))
            return
        if getattr(c, "lost", 0) > lost:
            self.tell("A player was still joining, or the level changed, so that shot isn't whole. " + ("Catching it again." if c.now else "The next one is caught."), 8000)
            if self.last:
                self.say_to_page(self.last)  # it waits, as the page said before
        if c.state == "picture":
            self.say_to_page({"is": "progress", "text": "Caught it. Frame %d of up to %d" % (c.frame + 1, c.frames), "part": c.frame / float(c.frames)})
        if c.done:
            soon = self.wants.get("moment")
            self.catcher, self.wants = None, None
            name = c.found.rsplit("/", 1)[-1]
            p, r = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
            session = Session("game", c.found, name, p, r, more={"moment": soon.seconds} if soon else None, say=self.say_to_page)
            session.adopt(c)
            c.forget()
            shutil.rmtree(folder("new-shot"), ignore_errors=True)
            self.start(session)
