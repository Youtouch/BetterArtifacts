# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The window itself: a tab of the editor with Unreal's own web browser in it, showing the review page.

The tab is an Editor Utility Widget made here, so there is no file to add to the project and nothing to compile.
"""
import collections

import unreal

from .editor import quiet, subsystem
from .home import Home
from review_kit_core.link import Pieces, call, in_address
from .session import file_url
from review_kit_core.setup import Problem
from .team import SHELF
from .together import LIVE

PLACES = ("/Temp/ReviewKit", "/Game/ReviewKit")  # /Temp is the editor's own scratch folder: never saved with the project
ASSET = "BetterArtifactsReview"


def tell(text):
    unreal.log("Review: %s" % text)
    quiet(unreal.EditorDialog.show_message, "Review", text, unreal.AppMsgType.OK)


class Window:
    def __init__(self):
        self.blueprint = self.tab = self.widget = self.browser = self.session = self.handle = None
        self.pieces, self.inbox, self.out, self.address, self.busy = Pieces(), collections.deque(), collections.deque(), 0, False
        self.wait, self.events, self.other_level = 0, [], False

    # ---------- the tab ----------
    def make(self):
        if not hasattr(unreal, "WebBrowser"):
            raise Problem("The review window needs Unreal's Web Browser plugin. Turn on Web Browser under Edit > Plugins, restart the editor, and open the review again.")
        if self.blueprint and quiet(unreal.SystemLibrary.is_valid, self.blueprint):
            return
        tools = unreal.AssetToolsHelpers.get_asset_tools()
        for place in PLACES:
            path = "%s/%s" % (place, ASSET)
            self.blueprint = quiet(unreal.find_asset, path) or quiet(tools.create_asset, ASSET, place, unreal.EditorUtilityWidgetBlueprint, unreal.EditorUtilityWidgetBlueprintFactory())
            if self.blueprint:
                break
        if not self.blueprint:
            raise Problem("Unreal could not make the review window. The Output Log says why.")
        lib = unreal.EditorUtilityLibrary
        if not quiet(lib.find_source_widget_by_name, self.blueprint, "Page"):
            if not hasattr(lib, "add_source_widget"):
                raise Problem("The review window needs Unreal 5.3 or newer.")
            lib.add_source_widget(self.blueprint, unreal.WebBrowser, "Page", "None")
            unreal.BlueprintEditorLibrary.compile_blueprint(self.blueprint)

    def show(self):
        self.make()
        utility = subsystem("EditorUtilitySubsystem")
        self.widget, self.tab = utility.spawn_and_register_tab_and_get_id(self.blueprint)
        if not self.join():
            raise Problem("The review window opened without its page. Close it and try again.")

    def join(self):
        """Takes hold of the browser in the tab, and hears what it says."""
        self.browser = self.find_browser()
        if self.browser:
            self.browser.on_console_message.add_callable(self.on_line)
            self.browser.on_url_changed.add_callable(self.on_address)
        return self.browser

    def join_again(self):
        """Unreal makes everything inside such a tab anew when another level opens: the page starts over in the new browser."""
        self.browser = None
        self.widget = quiet(subsystem("EditorUtilitySubsystem").find_utility_widget_from_blueprint, self.blueprint)
        return self.widget and self.join()

    def find_browser(self):
        """The browser inside the tab that is open now, not the one in the Blueprint it was made from."""
        inside = self.widget.get_path_name()
        found = [b for b in unreal.ObjectIterator(unreal.WebBrowser) if b.get_path_name().startswith(inside)]
        return found[-1] if found else None

    # ---------- words ----------
    def on_line(self, message, *_rest):
        self.take(str(message))

    def on_address(self, text, *_rest):
        self.look_at_address(str(text))

    def look_at_address(self, url):
        got = in_address(url)
        if got and got[0] != self.address:
            self.address = got[0]
            self.take(got[1])
            self.say({"is": "ack", "n": got[0]})

    def take(self, line):
        m = self.pieces.take(line)
        if m:
            self.inbox.append(m)  # done in the next tick: Unreal is in the middle of the browser's own work now

    def say(self, message):
        self.out.append(message)

    # ---------- open, close and every tick ----------
    def open(self, start=None):
        """start(home): what to do at once, like reviewing what is selected. Without it the window shows all reviews."""
        utility = subsystem("EditorUtilitySubsystem")
        if not (self.browser and self.tab and quiet(utility.does_tab_exist, self.tab)):
            self.show()
        home = Home(self.say)
        self.go(home)
        if not self.handle:
            self.handle = unreal.register_slate_post_tick_callback(self.tick)
            self.listen()
        if start:
            start(home)

    def listen(self):
        """What must be heard the moment it happens: a game that ends, and another level."""
        for owner, event, do in (("EditorUtilitySubsystem", "on_end_pie", self.on_game_over), ("LevelEditorSubsystem", "on_map_opened", self.on_level)):
            on = getattr(quiet(subsystem, owner), event, None)  # not in every version
            if on is not None:
                quiet(on.add_callable, do)
                self.events.append((on, do))

    def on_game_over(self, *_):
        if self.session and hasattr(self.session, "game_over"):
            quiet(self.session.game_over)

    def on_level(self, *_):
        self.other_level = True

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
        self.browser.load_url(file_url(self.session.page_file()))

    def close(self, tab=True):
        if self.handle:
            quiet(unreal.unregister_slate_post_tick_callback, self.handle)
            self.handle = None
        for on, do in self.events:
            quiet(on.remove_callable, do)
        self.events = []
        quiet(LIVE.close)
        if self.session:
            quiet(self.session.close)
            self.session = None
        if tab and self.tab:
            quiet(subsystem("EditorUtilitySubsystem").close_tab_by_id, self.tab)
        self.tab = self.widget = self.browser = None

    def tick(self, _seconds=0.0):
        if self.busy:  # a question on screen runs the editor's loop inside this one
            return
        self.busy = True
        try:
            self.step()
        except Exception as error:  # never let the editor pay for a mistake here, and never keep repeating it
            unreal.log_error(f"Review: the window stopped: {error}")
            self.close(tab=False)
        finally:
            self.busy = False

    def step(self):
        self.wait -= 1
        if self.wait <= 0:
            self.wait = 30
            if not subsystem("EditorUtilitySubsystem").does_tab_exist(self.tab):
                return self.close(tab=False)
        if self.wait % 2 == 0:
            self.look_at_address(str(quiet(self.browser.get_url) or ""))
        if self.other_level or not quiet(unreal.SystemLibrary.is_valid, self.browser):
            self.other_level = False
            if not quiet(unreal.SystemLibrary.is_valid, self.browser):
                if not self.join_again():
                    self.other_level = True  # not there yet: Unreal is still busy with the level
                    return
                self.load()
            if getattr(self.session, "in_level", False):  # its effect and cameras went with the level it was in
                self.go(Home(self.say, note="Another level was opened, so the review was closed. It's kept in the list below."))
        while self.inbox and self.session:
            m = self.inbox.popleft()
            if m["is"] == "at" and any(x["is"] == "at" for x in self.inbox):
                continue  # only where the page is now matters
            self.session.got(m)
        self.session.tick()
        LIVE.tick(self.session)
        SHELF.tick()
        if self.session.home:
            return self.go(Home(self.say))
        if self.session.reload:
            self.session.reload = False
            return self.go(self.session.next or self.session)
        while self.out:
            self.browser.execute_javascript(call(self.out.popleft()))


WINDOW = Window()


def _open(start=None):
    try:
        WINDOW.open(start)
    except Problem as p:
        tell(str(p))
    except Exception as error:
        unreal.log_error(f"Review: {error}")
        tell("The review could not open: %s\n\nThe Output Log has the rest." % error)


def open_window():
    """All reviews, what is selected, and catching a shot from the running game."""
    _open()


def open_review():
    """Review what is selected: an effect, animation, model, material or level sequence."""
    _open(lambda home: home.got({"is": "selected"}))


def catch_shot():
    """The next effect that starts in the running game becomes a review."""
    _open(lambda home: home.got({"is": "catch"}))


def close_review():
    WINDOW.close()
