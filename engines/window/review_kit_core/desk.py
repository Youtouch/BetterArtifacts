# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The review window behind its page: takes what the page says, gives the review its turn, and goes from one page to the next.

An add-on makes one of these with a way to show a page and to run a line of script in it. Where its editor can show web pages
that is a tab; where it can't, a web browser beside the editor. It calls turn() at every turn of the editor, and take() with
each line the page writes to its console.
"""
import collections
import time
import traceback

from .engine import ENGINE as E
from .files import file_url, quiet
from .home import Home, tidy
from .link import MARK, Pieces, call, in_address
from .team import SHELF, keep_lists
from .together import LIVE


PATIENCE = 2.0  # seconds that a page has to come up
LOST = 60  # so often the same page is given to a browser that loses it: a big project can take minutes to start
TRIES = 6  # so many mistakes in a short time, and what is open is closed


class Desk:
    def __init__(self):
        self.session, self.pieces, self.inbox, self.out, self.address = None, Pieces(), collections.deque(), collections.deque(), 0
        self.tidied = self.console = False  # console: whether a line of the page came that way
        self.shown, self.again = 0.0, 0  # when the browser was last given a page or looked at, and how often that page was lost
        self.wrong, self.rest = [], 0.0  # when something went wrong lately, and until when nothing is tried

    # ---------- what the add-on does ----------
    def show_page(self, address):
        """Shows this page: a file:// address."""
        raise NotImplementedError

    def run_script(self, script):
        """Runs a line of JavaScript in the page that is shown."""
        raise NotImplementedError

    def blank(self):
        """Whether the browser has no page, where an add-on can tell: it wasn't ready yet for the one it was given, or it began anew."""
        return False

    # ---------- words ----------
    def take(self, line, console=True):
        """A line of the page's console."""
        if console and not self.console and line.startswith(MARK):
            self.console = True
            self.say({"is": "console"})
        m = self.pieces.take(line)
        if m:
            self.again = 0
            self.inbox.append(m)  # done in the next step: the editor may be in the middle of the browser's own work now

    def look_at_address(self, url):
        """The other way the page can say something: the end of its own address."""
        got = in_address(url)
        if got and got[0] != self.address:
            self.address = got[0]
            self.take(got[1], False)
            self.say({"is": "ack", "n": got[0]})

    def say(self, message):
        self.out.append(message)

    # ---------- from page to page ----------
    def home(self, note=None):
        if not self.tidied:
            self.tidied = True
            quiet(tidy)
        return Home(self.say, note)

    def go(self, to):
        """Shows the home page or a review: either has page_file(), got(), tick() and close()."""
        if self.session and self.session is not to:
            quiet(self.session.close)
            if isinstance(to, Home) and not isinstance(self.session, Home):
                LIVE.close()  # leaving the review is leaving the others
        self.session = to
        self.load()

    def go_on(self, then=None):
        """Back to the first page. then: what it does at once, like opening the next of several: no page is shown in between."""
        home = self.home()
        if not then:
            return self.go(home)
        quiet(self.session.close)
        self.session = home
        home.got(then)
        if home.reload:
            home.reload = False
            return self.go(home.next)
        home.note = next((m["text"] for m in reversed(self.out) if m["is"] == "say"), None)  # it did not work out: the first page says why
        self.load()

    def load(self):
        self.pieces, self.address, self.console = Pieces(), 0, False
        self.inbox.clear()
        self.out.clear()
        LIVE.page_gone()
        self.shown, self.again = time.monotonic(), 0
        self.show_page(file_url(self.session.page_file()))

    def load_again(self):
        """The same page once more, for a browser that lost it."""
        again = self.again + 1
        self.load()
        self.again = again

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

    def turn(self):
        """What the add-on calls at every turn of the editor. False when the window can't go on and should be closed."""
        now = time.monotonic()
        if now < self.rest:
            return True
        try:
            self.step()
        except Exception as error:  # never let the editor pay for a mistake here, and never leave the person with a dead page
            return self.failed(error, now)
        return True

    def failed(self, error, now):
        """It carries on. When the same place keeps failing it closes the review, and only then gives up."""
        E.log("the window: %s" % "".join(traceback.format_exception(type(error), error, error.__traceback__)), True)
        self.wrong = [t for t in self.wrong if now - t < 20] + [now]
        self.rest = now + 0.2 * len(self.wrong)
        if len(self.wrong) == 1:
            self.say({"is": "say", "text": "Something went wrong here: %s. The review goes on and your notes are kept. %s's log has the rest." % (error, E.name)})
        if len(self.wrong) < TRIES:
            return True
        self.wrong = []
        if isinstance(self.session, Home):
            return False
        try:
            self.go(self.home("The review was closed because this kept going wrong: %s. It's kept in the list below, with your notes." % error))
        except Exception as again:
            E.log("the window: %s" % again, True)
            return False
        return True

    def step(self):
        """One turn of the editor."""
        if self.session and time.monotonic() - self.shown > PATIENCE:
            self.shown = time.monotonic()
            if self.again < LOST and self.blank():
                self.load_again()
        while self.inbox and self.session:
            m = self.inbox.popleft()
            if m["is"] == "at" and any(x["is"] == "at" for x in self.inbox):
                continue  # only where the page is now matters
            self.session.got(m)
        self.session.tick()
        LIVE.tick(self.session)
        SHELF.tick()
        quiet(keep_lists)
        if self.session.home:
            return self.go_on(getattr(self.session, "then", None))
        if self.session.reload:
            self.session.reload = False
            return self.go(self.session.next or self.session)
        while self.out:
            self.run_script(call(self.out.popleft()))
