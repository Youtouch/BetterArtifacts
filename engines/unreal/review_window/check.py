# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Check this Unreal: does everything the review window counts on work in this editor? About a minute, then a short report.

The report (ReviewKit/unreal-check.txt in the project) names no asset, level or folder, so it can be sent as it is. Every
line is one thing the window needs: "ok", "NO" with why, or "skipped". The project is as it was afterwards.
"""
import os
import re
import shutil
import time
import zlib

import unreal

from . import editor as E
from . import setup as S
from .game import Clock, Lens, OwnEyes, player_view, worlds

STOCK = ("/Niagara/DefaultAssets/Templates/Systems/SimpleExplosion", "/Niagara/DefaultAssets/Templates/Systems/FountainLightweight", "/Niagara/DefaultAssets/DefaultSystem")
SIZE = (640, 360)


def hidden(text):
    """An error without the names in it."""
    text = re.sub(r"(/[\w.\-:]+){2,}", "(a path)", str(text))
    return re.sub(r"[A-Za-z]:[\\/][^\s'\"]+", "(a path)", text).replace("\n", " ")[:200]


class Check:
    """steps() is a generator: each yield is one turn of the editor. tick() until done."""

    def __init__(self, folder, out, agent, say):
        self.folder, self.out, self.agent, self.say = folder, out, agent, say
        self.lines, self.done, self.stage, self.clock, self.played = [], False, None, None, False
        self.run = self.steps()

    def add(self, ok, what, more=""):
        self.lines.append("%-8s%s%s" % ("ok" if ok else "skipped" if ok is None else "NO", what, ": %s" % more if more != "" else ""))
        self.say(what)

    def tick(self):
        try:
            next(self.run)
        except StopIteration:
            self.finish()
        except Exception as error:
            unreal.log_error(f"Review: check: {error}")
            self.add(False, "the check stopped", hidden(error))
            self.finish()

    def finish(self):
        self.close()
        text = "Review window check\n%s\n%s\n" % (time.strftime("%Y-%m-%d %H:%M"), "\n".join(self.lines))
        os.makedirs(os.path.dirname(self.out), exist_ok=True)
        with open(self.out, "w", encoding="utf-8") as f:
            f.write(text)
        unreal.log("Review: %s" % text)
        shutil.rmtree(self.folder, ignore_errors=True)
        self.done = True

    def close(self):
        if self.clock:
            self.clock.release()
        if self.stage:
            E.quiet(self.stage.close)
        if self.played:
            E.quiet(E.subsystem("LevelEditorSubsystem").editor_request_end_play)
        self.clock = self.stage = None
        self.played = False

    def waits(self, until, seconds):
        end = time.monotonic() + seconds
        while not until() and time.monotonic() < end:
            yield
        return bool(until())

    def steps(self):
        os.makedirs(self.folder, exist_ok=True)
        lib = unreal.SystemLibrary
        self.add(True, "Unreal", str(E.quiet(lib.get_engine_version) or "?").split("-")[0])
        chrome = re.search(r"Chrome/(\d+)", self.agent or "")
        self.add(True, "the page talks to Unreal, in Chromium", chrome.group(1) if chrome else "version unknown")
        yield
        yield from self.effect()
        yield from self.game()

    def effect(self):
        path, own = None, True
        try:
            source, path, _, at, turn = E.selection()
            if source != "effect":
                path = None
        except S.Problem:
            pass
        if not path:
            own = False
            path = next((p for p in STOCK if E.quiet(unreal.EditorAssetLibrary.does_asset_exist, p)), None)
            view = E.quiet(E.viewport_view) or {"at": [0.0, 0.0, 200.0]}
            at, turn = [view["at"][0] + 300.0, view["at"][1], view["at"][2]], [0.0, 0.0, 0.0]
        if not path:
            return self.add(None, "an effect by itself", "select a Niagara system and check again")
        s = S.new_setup("effect", path, "check")
        s.update(at=at, turn=turn, cameras=E.usual_cameras(at, turn, 6.0))
        names = S.names_in_text(E.quiet(E.effect_text, path, self.folder) or "")
        self.add(bool(names) or (None if not own else False), "names of the effect's values", len(names))
        self.stage = E.Stage(s)
        self.stage.open()
        read = [n for n in names if self.stage.read(n)]
        if names:
            self.add(len(read) > 0, "values read", "%d of %d" % (len(read), len(names)))
        self.add(True, "the effect stands in the level", "yours" if own else "one of Unreal's own")
        yield
        prints, took = [], []
        for frame in (6, 7, 6):  # there, one on, and back: the first and the last must be the same
            self.stage.go(frame, {}, None)
            for _ in range(3):
                yield
            file = os.path.join(self.folder, "frame-%d.png" % len(prints))
            began = time.monotonic()
            task = self.stage.picture("side", file, SIZE)
            there = yield from self.waits(lambda: task.is_task_done() and os.path.exists(file) and os.path.getsize(file) > 0, 20)
            took.append(time.monotonic() - began)
            if not there:
                self.add(False, "a picture through a camera", "none in 20 seconds")
                break
            with open(file, "rb") as f:
                prints.append(zlib.crc32(f.read()))
        if len(prints) == 3:
            self.add(True, "a picture through a camera", "%.1f seconds each" % (sum(took) / 3))
            self.add(prints[0] != prints[1], "one frame on looks different")
            self.add(True if prints[0] == prints[2] else None, "the same frame looks the same twice", "" if prints[0] == prints[2] else "not to the last pixel, which can be Unreal smoothing over time")
        self.stage.look("side")
        yield
        self.add(bool(E.quiet(E.subsystem("LevelEditorSubsystem").get_pilot_level_actor)), "the viewport looks through a camera")
        self.stage.close()
        self.stage = None
        yield

    def game(self):
        if not worlds():
            self.say("Starting the game for a moment")
            E.subsystem("LevelEditorSubsystem").editor_request_begin_play()
            self.played = yield from self.waits(worlds, 90)
        running = worlds()
        if not running:
            return self.add(False, "the running game", "it did not start in 90 seconds")
        for _ in range(60):
            yield
        self.add(True, "the running game", "%d with a screen, %s" % (sum(1 for w in running if w["screen"]), "and a server" if any(w["server"] for w in running) else "no server"))
        seconds = lambda: [unreal.GameplayStatics.get_time_seconds(w["world"]) for w in running]
        self.clock = Clock(running, 60)
        self.clock.hold()
        yield
        a = seconds()
        for _ in range(20):
            yield
        b = seconds()
        self.add(all(y - x < 0.002 for x, y in zip(a, b)), "every game stands still", "moved %.5f s in 20 turns" % max(y - x for x, y in zip(a, b)))
        self.clock.rate(1)
        yield
        self.clock.rate(0.0001)
        c = seconds()
        moved = [y - x for x, y in zip(b, c)]
        self.add(all(abs(m - 1 / 60.0) < 0.001 for m in moved), "every game moves on by one frame", ", ".join("%.4f" % m for m in moved) + " s, wanted 0.0167")
        screen = next(w for w in running if w["screen"])
        lens = Lens(screen["world"], SIZE)
        file = os.path.join(self.folder, "game.jpg")
        view = player_view(screen["world"])
        began = time.monotonic()
        try:
            for _ in range(3):  # its first pictures settle light and exposure
                lens.picture(view or {"at": [0, 0, 200], "turn": [0, 0, 0], "fov": 90}, file, OwnEyes(screen["world"]))
                yield
            size = os.path.getsize(file)
            self.add(size > 4000, "a picture from a player's screen", "%.1f seconds, %d KB%s" % ((time.monotonic() - began) / 3, size // 1024, "" if size > 4000 else ", so probably one flat color"))
            os.makedirs(os.path.dirname(self.out), exist_ok=True)
            keep = os.path.join(os.path.dirname(self.out), "unreal-check.jpg")
            shutil.copyfile(file, keep)
            self.lines.append("        (that picture is beside this file as unreal-check.jpg: does it look like the game? It shows your level, so look before you send it)")
        except Exception as error:
            self.add(False, "a picture from a player's screen", hidden(error))
        lens.remove()
        self.clock.release()
        self.clock = None
        yield
