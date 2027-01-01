# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Where the window's own tab can be made so that nobody is asked to save it: which ways Unreal allows, and what is unsaved after each."""
import unreal

NAME = "BetterArtifactsReview"


def steps(say):
    tools, factory = unreal.AssetToolsHelpers.get_asset_tools(), unreal.EditorUtilityWidgetBlueprintFactory
    dirty = lambda: [str(p.get_path_name()) for p in unreal.EditorLoadingAndSavingUtils.get_dirty_content_packages()]
    utility = unreal.get_editor_subsystem(unreal.EditorUtilitySubsystem)
    say("  unsaved at first: %s" % dirty())

    def use(it, words):
        """Does it open, with the browser in it?"""
        if not it:
            return say("  %s: none" % words)
        lib = unreal.EditorUtilityLibrary
        if not lib.find_source_widget_by_name(it, "Page"):
            lib.add_source_widget(it, unreal.WebBrowser, "Page", "None")
            unreal.BlueprintEditorLibrary.compile_blueprint(it)
        widget, tab = utility.spawn_and_register_tab_and_get_id(it)
        inside = [b.get_path_name() for b in unreal.ObjectIterator(unreal.WebBrowser) if widget and b.get_path_name().startswith(widget.get_path_name())]
        say("  %s: it is %s; its tab %s, the browser %s; unsaved: %s" % (words, it.get_path_name(), tab, bool(inside), dirty()))
        utility.close_tab_by_id(tab)

    def attempt(words, f):
        try:
            use(f(), words)
        except Exception as error:
            say("  %s: NO %s: %s" % (words, type(error).__name__, " ".join(str(error).split())[:260]))
    make = lambda place, name=NAME: tools.create_asset(name, place, unreal.EditorUtilityWidgetBlueprint, factory())
    attempt("made in /Temp/ReviewKit", lambda: make("/Temp/ReviewKit"))
    attempt("made in /Temp", lambda: make("/Temp", NAME + "1"))
    attempt("made in /Engine/Transient", lambda: make("/Engine/Transient", NAME + "2"))
    attempt("made in /Engine/ReviewKit", lambda: make("/Engine/ReviewKit", NAME + "3"))
    yield
    at = {}
    attempt("made in /Game/ReviewKit", lambda: at.setdefault("it", make("/Game/ReviewKit")))
    yield
    attempt("a copy in /Temp/ReviewKit", lambda: tools.duplicate_asset(NAME, "/Temp/ReviewKit", at["it"]))
    attempt("a copy in the package of what passes", lambda: unreal.duplicate_object(at["it"], unreal.get_transient_package(), NAME + "4") if hasattr(unreal, "duplicate_object") else None)

    def moved():
        at["it"].rename(NAME + "5", unreal.get_transient_package())
        return at["it"]
    attempt("moved to the package of what passes", moved)
    yield
    attempt("new, in the package of what passes", lambda: unreal.new_object(unreal.EditorUtilityWidgetBlueprint, unreal.get_transient_package(), NAME + "6"))
    say("  asked for a class: %s" % [n for n in dir(utility) if "tab" in n or "class" in n])
    say("  unsaved at the end: %s" % dirty())
    yield
