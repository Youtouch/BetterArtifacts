# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Handing over everything of one piece of work at once: what is selected, or all that this person changed and did not submit yet.

Each asset stays a review by itself, with its own rounds and its own answer, because one of ten can be wrong. What they have in
common is a name and an order ("batch" in the file that hands it over): the reader finds them as one line, goes from one to
the next, and the author gets one line for the changelist.
"""
import os
import secrets
import threading
import time

from . import extend, proof
from . import setup as S
from . import studio
from . import team
from .engine import ENGINE as E
from .files import quiet
from .rounds import and_, in_steps, line_of_steps, same
from .session import Session
from .together import LIVE

MOST = 60            # assets in one hand over
PATIENCE = 300.0     # seconds for the pictures of one asset
TODAY = {"id": "today", "label": "Today", "tokens": {}}


class Changed:
    """Asks source control what this person has open, on a thread of its own: a server can take its time."""

    def __init__(self, it):
        self.files, self.done, self.name = None, False, it.name
        folder, options = E.project()["folder"], quiet(it.reach) or []

        def go():
            try:
                self.files = proof.opened(folder, it.name, options)
            finally:
                self.done = True
        threading.Thread(target=go, name="review-changed", daemon=True).start()


class Several:
    """Part of Home."""

    asking = None   # the question to source control that is out
    offered = ()    # what the page has a list of now: the things as the engine gave them
    handing = None  # the hand over that goes on, one asset after the other

    def on_several(self, m):
        """The page wants a list to choose from. changed: not what is selected but what this person has open."""
        if not m.get("changed"):
            return self.offer(E.things(), "")
        it = E.control()
        if not it:
            raise S.Problem("This project has no source control here, so nobody can tell what you changed. Select the assets instead.")
        self.asking = Changed(it)

    def offer(self, things, group, left=0):
        if not things:
            raise S.Problem("Nothing among it can be reviewed here." if left else "Select what belongs together in the Content Browser first.")
        self.offered = [quiet(extend.dress, x) or x for x in things[:MOST]]
        me, steps = LIVE.me(), []
        for x in self.offered:  # everybody who looks first at one of them, then who looks second
            for n, step in enumerate(in_steps(studio.reviewers(x["asset"]), me)):
                steps[n:n + 1] = [(steps[n] if n < len(steps) else []) + step]
        to = line_of_steps(in_steps(line_of_steps(steps)))
        it = team.control()
        self.say_to_page({"is": "several", "things": [{"source": x["source"], "asset": x["asset"], "name": x["title"], "of": x.get("of") or ""} for x in self.offered], "more": max(0, len(things) - MOST), "left": left, "name": group,
                          "me": me, "to": to, "names": [n for n in team.SHELF.people() if not same(n, me)][:12], "tracker": bool(studio.settings().get("tracker")), "control": it.name if it else "", "submit": team.submits(), "shared": bool(studio.settings().get("team"))})

    def on_handall(self, m):
        if self.handing:
            return
        picked = [self.offered[n] for n in sorted({int(S.number(n, -1)) for n in m.get("which") or []}) if 0 <= n < len(self.offered)]
        me = LIVE.called(m.get("me"))
        steps = in_steps(str(m.get("to") or ""), me)
        task = studio.task(m.get("task"))
        if not steps:
            raise S.Problem("Write the name of someone else who should look at it.")
        if not picked:
            raise S.Problem("Tick at least one of them.")
        if str(m.get("task") or "").strip() and not task:
            raise S.Problem("Write the task as its key, like ABC-123, or paste its address.")
        if E.game()["running"]:
            raise S.Problem("Stop the game first: each of them is opened for a moment.")
        self.handing = self.hand_all(picked, dict(m, name=me, to=line_of_steps(steps), task=task, doc=None), steps, task, str(m.get("called") or "").strip()[:80])

    def hand_all(self, picked, m, steps, task, name):
        """One turn of the editor at a time."""
        batch = {"id": "%s-%s" % (time.strftime("%Y%m%d"), secrets.token_hex(4)), "name": name or (task if task else "%d together" % len(picked)), "of": len(picked)}
        paths, done, wrong, ids = [], [], [], []
        for n, x in enumerate(picked, 1):
            self.say_to_page({"is": "handing", "text": "%d of %d: %s" % (n, len(picked), x["title"]), "part": (n - 1) / float(len(picked))})
            yield
            s = None
            try:
                s = Session(x["source"], x["asset"], x["title"], x["at"], x["turn"], x["more"], say=lambda message: None)
                s.open()
                while s.toplay or s.recorder:  # a sound that has to be played to be heard
                    s.tick()
                    yield
                dirty, mine = team.not_there_yet(s.setup)
                # with pictures it can be answered before it is submitted, and before it is saved
                goes = s.can_carry(dirty, mine)
                itself = bool(goes and goes["on"])
                along = [TODAY] if (dirty or mine) and s.can_picture() and not (itself and not s.beyond(mine)) else []
                s.batch = dict(batch, n=n)
                s.on_handed(dict(m, along=along, carry=itself))
                until = time.monotonic() + PATIENCE
                while s.gave is None:
                    if not s.run:
                        raise S.Problem("no pictures could be taken of it")
                    if time.monotonic() > until:
                        raise S.Problem("its pictures took too long")
                    s.tick()
                    yield
                paths += s.gave
                done.append(x["title"])
                ids.append(s.setup["team"])
            except S.Problem as p:
                wrong.append("%s: %s" % (x["title"], p))
            except Exception as error:
                E.log("handing over %s: %s" % (x["asset"], error), True)
                wrong.append("%s: %s" % (x["title"], error))
            finally:
                if s:
                    quiet(s.close)
            yield
        if done:
            words = "%sReview: %s, %d assets, for %s" % (task + " " if task else "", batch["name"], len(done), and_(steps[0]))
            team.remember_submit(m.get("submit"))
            told = team.deliver(paths, words, bool(m.get("submit")))
            studio.notify("%s would like %s to review %s: %d assets%s" % (m["name"], and_(steps[0]), batch["name"], len(done), " (%s)" % task if task and task != batch["name"] else ""))
            team.happened("handed", ids, m["name"])
            self.tell("%d handed over to %s%s. %s%s" % (len(done), and_(steps[0]), ", then %s" % and_(n for s in steps[1:] for n in s) if len(steps) > 1 else "", told, " Not these: %s." % "; ".join(wrong[:4]) if wrong else ""))
        else:
            self.tell("Nothing was handed over. %s" % "; ".join(wrong[:4]))
        self.say_to_page({"is": "handing", "done": True, "wrong": wrong})

    def several_tick(self):
        """True while it needs the editor for itself."""
        if self.asking and self.asking.done:
            asked, self.asking = self.asking, None
            if asked.files is None:
                raise S.Problem("%s could not be asked what you changed. It needs the %s command on this computer, signed in. Select the assets instead." % (asked.name, "git" if asked.name.startswith("Git") else "p4"))
            groups = {os.path.normcase(os.path.abspath(f)): c for f, c in asked.files}
            things = E.things([f for f, _ in asked.files])
            changes = sorted({c for c in groups.values() if c})
            self.offer(things, "Changelist %s" % changes[0] if len(changes) == 1 and changes[0] != "default" else "", max(0, len(asked.files) - len(things)))
        if not self.handing:
            return False
        try:
            next(self.handing)
        except StopIteration:
            self.handing = None
        return True


def left(item, me):
    """The others of its batch that wait for this person, after it first and then from the start: [items]."""
    if not item or not item["batch"]:
        return []
    from .rounds import todo
    mates = [i for i in team.SHELF.items.values() if i["batch"] and i["batch"]["id"] == item["batch"]["id"] and i["id"] != item["id"] and todo(i, me)]
    return sorted(mates, key=lambda i: (i["batch"]["n"] < item["batch"]["n"], i["batch"]["n"]))
