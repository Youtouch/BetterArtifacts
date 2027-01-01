# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The window itself: a tab of the editor with Unreal's own web browser in it, showing the review page.

The tab is an Editor Utility Widget with nothing in it but that browser. It comes with the plugin (Content/ReviewWindow.uasset, made by
tools/unreal-real/made.py), so the project never has an unsaved asset of ours that somebody saves, submits or shares in a Multi-User
session. An Unreal that is older than the file can't read it: there it is made in the project.
"""
import unreal

from review_kit_core.desk import Desk
from review_kit_core.files import quiet
from review_kit_core.setup import Problem

from .editor import hear, later, load, subsystem

OURS = "/BetterArtifacts/ReviewWindow"
PLACE, ASSET = "/Game/ReviewKit", "BetterArtifactsReview"


def tell(text):
    unreal.log("Review: %s" % text)
    quiet(unreal.EditorDialog.show_message, "Review", text, unreal.AppMsgType.OK)


class Window(Desk):
    def __init__(self):
        super().__init__()
        self.blueprint = self.tab = self.widget = self.browser = self.handle = None
        self.wait, self.events, self.moved, self.busy = 0, [], False, False

    # ---------- the tab ----------
    def make(self):
        if not hasattr(unreal, "WebBrowser"):
            raise Problem("The review window needs Unreal's Web Browser plugin. Turn on Web Browser under Edit > Plugins, restart the editor, and open the review again.")
        if self.blueprint and quiet(unreal.SystemLibrary.is_valid, self.blueprint):
            return
        self.blueprint = quiet(load, OURS)
        if self.blueprint:
            return
        tools = unreal.AssetToolsHelpers.get_asset_tools()
        self.blueprint = quiet(unreal.find_asset, "%s/%s" % (PLACE, ASSET)) or quiet(tools.create_asset, ASSET, PLACE, unreal.EditorUtilityWidgetBlueprint, unreal.EditorUtilityWidgetBlueprintFactory())
        if not self.blueprint:
            raise Problem("Unreal could not make the review window. The Output Log says why.")
        lib = unreal.EditorUtilityLibrary
        if not quiet(lib.find_source_widget_by_name, self.blueprint, "Page"):
            if not hasattr(lib, "add_source_widget"):
                raise Problem("The review window needs Unreal 5.6 or newer.")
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
            hear(self.browser.on_console_message, self.on_line)
            hear(self.browser.on_url_changed, self.on_address)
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

    def blank(self):
        return not str(quiet(self.browser.get_title_text) or "")

    def load_again(self):
        self.widget = quiet(subsystem("EditorUtilitySubsystem").find_utility_widget_from_blueprint, self.blueprint) or self.widget
        if quiet(self.find_browser) not in (None, self.browser):  # the one in the tab is another by now
            self.join()
        super().load_again()

    # ---------- words ----------
    def on_line(self, message, *_rest):
        self.take(str(message))

    def on_address(self, text, *_rest):
        self.look_at_address(str(text))

    def show_page(self, address):
        self.browser.load_url(address)

    def run_script(self, script):
        self.browser.execute_javascript(script)

    # ---------- open, close and every tick ----------
    def open(self, start=None):
        """start(home): what to do at once, like reviewing what is selected. Without it the window shows all reviews."""
        utility = subsystem("EditorUtilitySubsystem")
        if not (self.browser and self.tab and quiet(utility.does_tab_exist, self.tab)):
            self.show()
        home = self.home()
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
                heard = quiet(hear, on, do)
                if heard:
                    self.events.append((on, heard))

    def on_game_over(self, *_):
        self.game_over()

    def on_level(self, *_):
        self.moved = True

    def close(self, tab=True):
        if self.handle:
            quiet(unreal.unregister_slate_post_tick_callback, self.handle)
            self.handle = None
        for on, do in self.events:
            quiet(on.remove_callable, do)
        self.events = []
        self.leave()
        if tab and self.tab:
            quiet(subsystem("EditorUtilitySubsystem").close_tab_by_id, self.tab)
        self.tab = self.widget = self.browser = None

    def tick(self, _seconds=0.0):
        if self.busy or not self.handle:  # closed in this very turn, or a question on screen that runs the editor's loop inside this one
            return
        self.busy = True
        try:
            if not self.turn():
                self.close()
                tell("The review window stopped, and was closed. Your reviews and notes are kept: open it again from the Review button. The Output Log says what went wrong.")
        finally:
            self.busy = False

    def step(self):
        self.wait -= 1
        if self.wait <= 0:
            self.wait = 30
            if not subsystem("EditorUtilitySubsystem").does_tab_exist(self.tab):
                return self.close(tab=False)
        if self.wait % 2 == 0 and self.browser:
            self.look_at_address(str(quiet(self.browser.get_url) or ""))
        there = self.browser and quiet(unreal.SystemLibrary.is_valid, self.browser)
        if self.moved or not there:
            self.moved = False
            if not there:
                if not self.join_again():
                    self.moved = True  # not there yet: Unreal is still busy with the level
                    return
                self.load()
            self.other_level()
        super().step()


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


def open_review(which=None):
    """Review what is selected, whatever it is. which: "actors" or "assets", where it was asked for in the level or in the Content Browser."""
    if which:
        later(which)
    _open(lambda home: home.got({"is": "selected"}))


def catch_shot():
    """The next effect that starts in the running game becomes a review."""
    _open(lambda home: home.got({"is": "catch"}))


def close_review():
    WINDOW.close()
