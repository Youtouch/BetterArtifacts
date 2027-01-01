# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Runs inside the real editor (UnrealEditor … -ExecCmds="py <this file>"): "Check this Unreal", without anybody at the screen.

    RK_OUT   the folder for what comes out: steps.txt while it goes on, so that a crash says where, and check.txt at the end
    RK_LOOK  kinds of review to take pictures of and measure (look.py), in place of the check
    RK_DRAW  1 where this Unreal can draw. Without it, what needs a picture is left out of the count of what's wrong

Nothing comes out but our own words: the check names no asset and no file, and Unreal's own log stays where it is.
"""
import os
import sys
import time
import traceback

import unreal

OUT, DRAWS = os.environ["RK_OUT"], os.environ.get("RK_DRAW") == "1"
MOST = float(os.environ.get("RK_MOST") or 1500)  # seconds
# Words of the check's lines that need a graphics card, or a page in Unreal's browser. "NO" there says nothing without one.
DRAWN = ("picture", "looks the same", "color", "brightness", "drawn", "transparen", "seen", "screen", "bright", "dark")


def say(text):
    with open(os.path.join(OUT, "steps.txt"), "a", encoding="utf-8") as f:
        f.write("%6.1f %s\n" % (time.monotonic() - BEGAN, text))


def quiet(f):
    try:
        return f()
    except Exception as error:
        return "%s: %s" % (type(error).__name__, str(error)[:160])


BEGAN = time.monotonic()


class Run:
    def __init__(self):
        self.go, self.handle, self.busy, self.hears = self.steps(), None, False, None

    def tick(self, _seconds=0.0):
        if self.busy:  # Unreal runs its own loop inside some calls: saving, another level, a question
            return
        self.busy = True
        try:
            next(self.go)
            if time.monotonic() - BEGAN > MOST:
                raise TimeoutError("it took too long")
        except StopIteration:
            self.end()
        except Exception:
            say("stopped: " + traceback.format_exc().strip().splitlines()[-1][:300])
            self.end()
        finally:
            self.busy = False

    def end(self):
        unreal.unregister_slate_post_tick_callback(self.handle)
        if self.hears:
            say("what it went through: %s" % (quiet(lambda: self.hears.tell(os.path.join(OUT, "heard.txt"))) or "written"))
        say("the end")
        unreal.SystemLibrary.quit_editor()

    def rest(self, seconds):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            yield

    def steps(self):
        say("Unreal runs Python %s" % sys.version.split()[0])
        registry = unreal.AssetRegistryHelpers.get_asset_registry()
        while registry.is_loading_assets():
            yield
        yield from self.rest(3)
        say("the project is open")
        for name in ("review_kit_bridge", "review_kit_panel", "review_window"):
            say("%s: %s" % (name, "loaded with the editor" if name in sys.modules else "NOT loaded by the plugin"))
        plugins = quiet(lambda: [str(n) for n in unreal.PluginBlueprintLibrary.get_enabled_plugin_names()]) or []
        ours = ("WebBrowserWidget", "EditorScriptingUtilities", "Niagara", "SequencerScripting", "NiagaraToolsets", "DataValidation")
        say("%d plugins are on. Of the ones we ask for, on: %s; not: %s" % (len(plugins), ", ".join(p for p in ours if p in plugins), ", ".join(p for p in ours if p not in plugins)))
        import review_window  # noqa: F401
        from review_kit_core.engine import ENGINE as E
        from review_kit_core.files import folder
        sys.path.insert(0, os.path.dirname(OUT))
        if "speed" not in os.environ.get("RK_LOOK", ""):  # listening takes time of its own
            try:
                import heard
                heard.begin()
                self.hears = heard
            except ImportError as error:
                say("nobody listens: %s" % error)
        if os.environ.get("RK_LOOK"):
            import bench
            import look
            if "late" in os.environ["RK_LOOK"].replace("+", ",").split(","):  # the check first, as the whole of it goes: what is made after that is new to Unreal
                check = E.check(folder("check"), os.path.join(OUT, "check.txt"), "", say)
                while not check.done:
                    check.tick()
                    yield
            if os.environ["RK_LOOK"] == "made":
                import made
                yield from made.steps(say)
                return say("the check is done")
            if os.environ["RK_LOOK"] == "colleague":  # in the other one's project, so nothing is made here
                import concert
                yield from concert.kim(say)
                return say("the check is done")
            if os.environ["RK_LOOK"] == "lost" and os.path.exists(os.path.join(OUT, "lost.json")):
                import lost
                yield from lost.after(say, E.it)
                return say("the check is done")
            samples = bench.Bench(os.path.join(OUT, "contract"), say)
            for only in os.environ["RK_LOOK"].split("+"):  # several after one another
                say("--- " + only)
                try:
                    yield from look.look(samples, os.path.join(OUT, "contract"), say, only.split(","))
                except Exception:
                    say("stopped: " + traceback.format_exc().strip().splitlines()[-1][:300])
            return say("the check is done")
        report = os.path.join(OUT, "check.txt")
        check = E.check(folder("check"), report, "", say)
        while not check.done:
            check.tick()
            yield
        with open(report, encoding="utf-8") as f:
            lines = f.read().splitlines()
        wrong = [x for x in lines if x.startswith("NO")]
        left = [x for x in wrong if not DRAWS and any(w in x.lower() for w in DRAWN)]
        with open(report, "a", encoding="utf-8") as f:
            f.write("\n%d ok, %d wrong%s\n" % (sum(x.startswith("ok") for x in lines), len(wrong) - len(left), ", and %d that can't be told where nothing is drawn" % len(left) if left else ""))
        say("the check is done")
        yield from self.contract(E)
        yield from self.window(review_window)

    def contract(self, engine):
        """Everything the review process asks of an engine, on a small project of our own (bench.py)."""
        from review_kit_core import conform
        try:
            import bench
        except ImportError as error:
            return say("no small project to try it on: %s" % error)
        if DRAWS:
            conform.PATIENCE = 120  # a frame drawn in software takes seconds
        count = {True: 0, False: 0, None: 0}

        def add(ok, what, more=""):
            count[ok] += 1
            with open(os.path.join(OUT, "contract.txt"), "a", encoding="utf-8") as f:
                f.write(conform.line(ok, what, str(more).replace("\n", " ")[:300]) + "\n")
        try:
            yield from conform.steps(engine.it, bench.Bench(os.path.join(OUT, "contract"), say), add)
        except Exception as error:
            add(False, "the rest", "it stopped: %s" % str(error)[:300])
        say("the contract is done: %d ok, %d wrong, %d skipped" % (count[True], count[False], count[None]))

    def window(self, review_window):
        """The window itself, with Unreal's own browser in it: does the page answer?"""
        window = sys.modules["review_window.window"].WINDOW
        try:
            window.open()
        except Exception as error:
            return say("the window did not open: %s" % str(error)[:200])
        say("the window is open")
        end = time.monotonic() + 60
        while not getattr(window.session, "agent", "") and time.monotonic() < end:
            yield
        agent = getattr(window.session, "agent", "")
        say("the page in it answers, in %s" % (agent.split("Chrome/")[-1].split(" ")[0] if "Chrome/" in agent else "a browser") if agent else "the page in it didn't answer in a minute")
        review_window.close_review()
        yield


run = Run()
run.handle = unreal.register_slate_post_tick_callback(run.tick)
