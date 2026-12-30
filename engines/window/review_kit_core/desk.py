# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The review window behind its page: takes what the page says, gives the review its turn, and goes from one page to the next.

An add-on makes one of these with a way to show a page and to run a line of script in it. Where its editor can show web pages
that is a tab; where it can't, a web browser beside the editor. It calls step() at every turn of the editor, and take() with
each line the page writes to its console.
"""
import collections

from .files import file_url, quiet
from .home import Home
from .link import Pieces, call, in_address
from .team import SHELF
from .together import LIVE


class Desk:
    def __init__(self):
        self.session, self.pieces, self.inbox, self.out, self.address = None, Pieces(), collections.deque(), collections.deque(), 0

    # ---------- what the add-on does ----------
    def show_page(self, address):
        """Shows this page: a file:// address."""
        raise NotImplementedError

    def run_script(self, script):
        """Runs a line of JavaScript in the page that is shown."""
        raise NotImplementedError

    # ---------- words ----------
    def take(self, line):
        """A line of the page's console."""
        m = self.pieces.take(line)
        if m:
            self.inbox.append(m)  # done in the next step: the editor may be in the middle of the browser's own work now

    def look_at_address(self, url):
        """The other way the page can say something: the end of its own address."""
        got = in_address(url)
        if got and got[0] != self.address:
            self.address = got[0]
            self.take(got[1])
            self.say({"is": "ack", "n": got[0]})

    def say(self, message):
        self.out.append(message)

    # ---------- from page to page ----------
    def home(self, note=None):
        return Home(self.say, note)

    def go(self, to):
        """Shows the home page or a review: either has page_file(), got(), tick() and close()."""
        if self.session and self.session is not to:
            quiet(self.session.close)
            if isinstance(to, Home) and not isinstance(self.session, Home):
                LIVE.close()  # leaving the review is leaving the others
        self.session = to
        self.load()

    def load(self):
        self.pieces, self.address = Pieces(), 0
        self.inbox.clear()
        self.out.clear()
        LIVE.page_gone()
        self.show_page(file_url(self.session.page_file()))

    def other_level(self):
        """Another level was opened: what a review had put in the one before went with it."""
        if getattr(self.session, "in_level", False):
            self.go(self.home("Another level was opened, so the review was closed. It's kept in the list below."))

    def game_over(self):
        """The game is about to end: nothing may hold on to it."""
        if self.session and hasattr(self.session, "game_over"):
            quiet(self.session.game_over)

    def leave(self):
        """The window closes."""
        quiet(LIVE.close)
        if self.session:
            quiet(self.session.close)
            self.session = None

    def step(self):
        """One turn of the editor."""
        while self.inbox and self.session:
            m = self.inbox.popleft()
            if m["is"] == "at" and any(x["is"] == "at" for x in self.inbox):
                continue  # only where the page is now matters
            self.session.got(m)
        self.session.tick()
        LIVE.tick(self.session)
        SHELF.tick()
        if self.session.home:
            return self.go(self.home())
        if self.session.reload:
            self.session.reload = False
            return self.go(self.session.next or self.session)
        while self.out:
            self.run_script(call(self.out.popleft()))
