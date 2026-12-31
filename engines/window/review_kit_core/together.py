# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""A review that two or more people look at together, each in their own editor.

The pages do the reviewing: marks, notes, pointers and who presents go from page to page as they do between two browsers
(kit/review-kit.js, "live review together"). This carries their words over the editors' own connection (live.py) and adds
what only an editor has: the review itself, the pictures of a shot, and pictures of the effect for a colleague whose copy of
it is not the same. Nothing is open before someone makes a code or joins with one.
"""
import getpass
import json
import os
import zlib

from . import setup as S
from . import studio
from .engine import ENGINE as E
from .files import folder, quiet, read_json, write
from .tls import named
from .live import Guest, Host, Refused, clean_name, web_links

MOST_FILE = 64 * 1024 * 1024
MOST_ASKED = 24


class Together:
    def __init__(self):
        self.inviting = self.visiting = None
        self.page, self.name = False, ""
        self.reset()

    def reset(self):
        self.up, self.given, self.asked, self.parts, self.last, self.home, self.wont, self.filming = set(), {}, {}, {}, None, None, False, set()

    @property
    def on(self):
        return bool(self.inviting or self.visiting)

    def people(self):
        if self.inviting:
            return list(self.inviting.names.values())
        return [self.visiting.host] if self.visiting and self.visiting.host else []

    # ---------- your name ----------
    def file(self):
        return os.path.join(folder(), "you.json")

    def me(self):
        """The name you gave last time, or the one you signed in to this computer with."""
        if not self.name:
            self.name = self.last_name()
        return self.name

    def last_name(self):
        kept = read_json(self.file())
        if kept and kept.get("name"):
            return clean_name(kept["name"])
        login = str(quiet(E.user) or quiet(getpass.getuser) or "")
        return " ".join(w[:1].upper() + w[1:] for w in login.replace("_", ".").split(".") if w)[:40]

    def called(self, name):
        if not str(name or "").strip():
            raise S.Problem("Put your name first, so the others know who is who.")
        self.name = clean_name(name)
        write(self.file(), json.dumps(dict(read_json(self.file()) or {}, name=self.name)))
        return self.name

    # ---------- start and stop ----------
    def invite(self, name):
        """The code for the review that is open. The same one for everybody, until you leave."""
        if self.visiting:
            raise S.Problem("You are in %s's review. %s can invite more people." % ((self.visiting.host or "a colleague",) * 2))
        if not self.inviting:
            try:
                self.inviting = Host(self.called(name), page=b"" if studio.off("web") else join_page(), own=named(studio.settings().get("certificate")))
            except Refused as why:
                raise S.Problem(str(why))
            self.reset()
        return self.inviting.code

    def links(self):
        """For someone without the engine: the same code as an address that a web browser opens."""
        return web_links(self.inviting.code, self.inviting.https) if self.inviting and not studio.off("web") else []

    def join(self, name, code):
        name = self.called(name)
        self.close()
        try:
            self.visiting = Guest(name, code)
        except Refused as why:
            raise S.Problem(str(why))

    def close(self):
        for end in (self.inviting, self.visiting):
            if end:
                quiet(end.close)
        self.inviting = self.visiting = None
        self.reset()

    # ---------- the page in this window ----------
    def page_gone(self):
        self.page, self.up = False, set()

    def page_up(self, who):
        """The review's page is there, for the first time or anew: the pages say hello to each other again."""
        self.page = True
        if self.inviting:
            for id_ in list(self.inviting.names):
                self.inviting.send(id_, {"k": "again"})
        elif self.visiting and self.visiting.host:
            self.greet(who)

    def greet(self, who):
        who.say_to_page({"is": "live", "do": "join", "id": 0, "hosting": False})
        self.visiting.send({"k": "fresh"})

    def from_page(self, m):
        text = m.get("s")
        if not isinstance(text, str):
            return
        if self.inviting and m.get("id") in self.up:
            self.inviting.send(m["id"], {"k": "page", "s": text})
        elif self.visiting:
            self.visiting.send({"k": "page", "s": text})

    # ---------- every tick ----------
    def tick(self, who):
        """who: the page's other half, a Session or Home."""
        if self.inviting:
            for x in self.inviting.poll():
                self.careful(self.from_guest, who, *x)
        elif self.visiting:
            for x in self.visiting.poll():
                self.careful(self.from_host, who, *x)

    def careful(self, do, who, *x):
        """What comes from another computer is never a reason for this window to stop."""
        try:
            do(who, *x)
        except S.Problem as p:
            who.tell(str(p))
        except Exception as error:
            E.log(f"live: {x[0]}: {error}", True)

    # ---------- the one who invites ----------
    def welcome(self, who, id_):
        """Gives a guest the review as it is now, and the pictures of its shots."""
        if id_ in self.inviting.web:  # a browser has no editor to make the page: it gets the page
            html = who.page_for(self.inviting.names[id_], self.inviting.name)
            self.inviting.lines[id_].drop_files(lambda name: name == "html")
            self.inviting.send_file(id_, "html", zlib.compress(html.encode("utf-8"), 6))
        elif not who.stage:  # a page or a text: it has no part in their editor, and what comes from here is never run there
            return self.inviting.send(id_, {"k": "say", "text": "%s is looking at a page. Ask them for the link beside the code: it opens in your web browser." % self.inviting.name})
        else:
            self.inviting.send(id_, {"k": "review", "setup": S.for_others(who.setup, who.stage.view_of), "print": who.mark})
        for key, raw in who.tried.items():
            self.inviting.send_file(id_, "heard:" + key, raw)
        have = self.given.setdefault(id_, set())
        if id_ not in self.inviting.web:  # a browser's page has them inside
            for x in (who.setup.get("media") or {}).values():
                file = who.media_file(x["file"])
                if os.path.exists(file):
                    self.inviting.send_file(id_, "media:" + x["file"], file)
        for x in who.setup["shots"]:
            for name in x["files"].values():
                if (x["id"], name) not in have:
                    have.add((x["id"], name))
                    self.inviting.send_file(id_, "game:%s/%s" % (x["id"], name), os.path.join(who.dir, x["id"], name))

    def changed(self, who):
        """The setup changed or a shot came in: everybody gets the review again."""
        if self.inviting:
            self.asked = {}
            for id_ in list(self.inviting.names):
                self.welcome(who, id_)

    def other_effect(self, who):
        """The effect was changed or saved: the pictures so far are old, and a guest's own copy may be another one now."""
        if self.inviting:
            for id_ in list(self.inviting.names):
                self.inviting.send(id_, {"k": "print", "print": who.mark})

    def from_guest(self, who, what, id_, *x):
        if what == "in":
            self.welcome(who, id_)
            who.live_people()
        elif what == "out":
            self.up.discard(id_)
            for d in (self.given, self.asked):
                d.pop(id_, None)
            who.say_to_page({"is": "live", "do": "gone", "id": id_})
            who.live_people()
        elif what == "file":
            name, data, last = x
            got = self.gather((id_, name), data, last)
            if got is not None and name == "sent":
                who.sent_by(self.inviting.names.get(id_, "Guest"), json.loads(got.decode("utf-8")))
        elif x[0]["k"] == "fresh":
            if self.page:
                self.up.add(id_)
                who.say_to_page({"is": "live", "do": "join", "id": id_, "hosting": True})
        elif x[0]["k"] == "page":
            if id_ in self.up and isinstance(x[0].get("s"), str):
                who.say_to_page({"is": "live", "do": "got", "id": id_, "s": x[0]["s"]})
        elif x[0]["k"] == "shoot":
            shots = [dict(y, to=id_) for y in x[0].get("shots") or [] if isinstance(y, dict) and isinstance(y.get("n"), int) and isinstance(y.get("values"), dict)]
            self.asked[id_] = shots[:MOST_ASKED]  # only where they are now matters
            self.inviting.lines[id_].drop_files(lambda name: name.startswith("shot:"))
            if x[0].get("film") and id_ not in self.filming:
                self.filming.add(id_)
                who.tell("%s is getting every frame, so your viewport steps through them for a moment" % self.inviting.names[id_])
            elif not x[0].get("film"):
                self.filming.discard(id_)

    def next_asked(self):
        """The next picture a guest waits for."""
        for id_, shots in list(self.asked.items()):
            if shots:
                del self.asked[id_]
                self.asked[id_] = shots[1:]  # last in line now: the others first, next time
                return shots[0]
        return None

    def give_picture(self, x, path):
        if self.inviting:
            self.inviting.send_file(x["to"], "shot:%d" % x["n"], path)

    def give_recording(self, key, raw):
        """A sound with values somebody tries: the others can't make that recording themselves."""
        for id_ in list(self.inviting.names) if self.inviting else []:
            self.inviting.send_file(id_, "heard:" + key, raw)

    def gather(self, key, data, last):
        """A file that comes in pieces. Its bytes when all are here."""
        have = self.parts.setdefault(key, bytearray())
        have += data
        if len(have) > MOST_FILE:
            del self.parts[key]
            raise S.Problem("A file came that is too big to take")
        return bytes(self.parts.pop(key)) if last else None

    # ---------- the one who joins ----------
    def ask(self, shots, film=False):
        if self.visiting:
            self.visiting.send({"k": "shoot", "shots": shots, "film": film})

    def give_feedback(self, path):
        """The feedback a guest sends goes to the one who invited as well: that is where the pick is applied."""
        if self.visiting and self.visiting.host:
            self.visiting.send_file("sent", path)
            return self.visiting.host
        return None

    def from_host(self, who, what, *x):
        if what == "in":
            who.tell("Connected to %s. Getting the review." % x[0])
        elif what == "out":
            self.visiting = None
            self.reset()
            who.say_to_page({"is": "live", "do": "gone", "id": 0})
            who.live_over(x[0])
        elif what == "file":
            name, data, last = x
            got = self.gather(name, data, last)
            if got is not None and self.home:
                self.home.file_came(name, got)
        elif x[0]["k"] == "review":
            self.last = x[0]
            self.visit(who)
        elif x[0]["k"] == "print" and self.last:
            self.last = dict(self.last, print=x[0].get("print"))
            if self.home and self.same(self.home.setup) != (not self.home.remote):
                self.visit(who)
            else:
                who.say_to_page({"is": "forget"})
        elif x[0]["k"] == "again":
            if self.page and who is self.home:
                self.greet(who)
        elif x[0]["k"] == "page":
            if self.page and isinstance(x[0].get("s"), str):
                who.say_to_page({"is": "live", "do": "got", "id": 0, "s": x[0]["s"]})
        elif x[0]["k"] == "say":
            who.tell(str(x[0].get("text"))[:300])

    def same(self, setup):
        """Whether this editor would show exactly what the other one shows: the same files, and the same level open."""
        mark = self.last.get("print")
        return bool(mark) and not self.wont and setup["source"] != "game" and all(E.exists(x["asset"]) for x in S.compared(setup) or [setup]) and quiet(mark_here, setup) == mark

    def visit(self, who):
        """Opens the review that came: with the effect in this editor's own viewport where it is the same, and with pictures
        from the other one where it isn't."""
        from .session import Session
        setup = S.from_other(self.last.get("setup"))
        if who is self.home:
            who.close()  # its effect goes before the new one comes
        s = Session(setup["source"], setup["asset"], setup["name"], setup["at"], setup["turn"], say=who.say_to_page, host=self.visiting.host, setup=setup, remote=setup["source"] != "game" and not self.same(setup))
        try:
            s.open()
        except Exception as error:
            quiet(s.close)
            if s.remote:
                raise
            E.log(f"live: {error}", True)  # it won't play here: look at the other editor's pictures
            s.remote = self.wont = True
            s.open()
        self.home, who.next, who.reload = s, s, True


def mark_here(setup):
    """The same letters for all a review shows, in the same level. None when one of them has none."""
    if setup["source"] == "level":
        return None  # it uses too much to tell whether two are the same: a colleague gets pictures of this one
    marks = [E.mark(x["asset"], here=True) for x in S.compared(setup) or [setup]]
    return "+".join(marks) if all(marks) else None


def join_page():
    """What a browser gets: a page that knows how to connect, and nothing else."""
    return S.file("join.html").replace("/*RK-JOIN*/", S.file("join.js"), 1).encode("utf-8")


LIVE = Together()

