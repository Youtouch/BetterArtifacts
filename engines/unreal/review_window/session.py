# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""One review in the editor: what the page asks for, done one step at a time while the editor runs.

The page says where it is ("at": version, frame, camera, values) and only its latest word counts, so dragging a slider or
playing never queues up work. Pictures are taken when it rests, and a new "at" calls the ones still waiting off.
"""
import base64
import glob
import json
import os
import re
import shutil
import time

import unreal

import review_kit_bridge as rk

from review_kit_core import setup as S
from . import studio
from . import toolset
from .editor import Stage, as_text, fingerprint_of, level_cameras, quiet, subsystem, usual_cameras, viewport_view
from . import flats, screens, things
from .game import APART, Catch, apart, worlds
from .team import Handed
from .together import LIVE

LIVE_SIZE, PAGE_SIZE = (1280, 720), (960, 540)
SETTLE = 2      # editor ticks between moving the effect and taking its picture
WAIT = 8.0      # seconds for one picture before it is taken another way
KEEP_SHOTS = 400
MOST_PICTURES = 4000
MOST_PICTURE = 12 * 1024 * 1024  # a larger PNG goes into the page as a JPEG
SAME_EVERY = 3.0  # seconds between looks at whether the effect was changed or saved


def folder(*parts):
    base = unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_saved_dir())
    return os.path.join(base, "ReviewKit", "window", *parts)


def results_folder():
    return os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), "ReviewKit")


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    part = path + ".part"
    with open(part, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    os.replace(part, path)


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            out = json.load(f)
        return out if isinstance(out, dict) else None
    except (OSError, ValueError):
        return None


def file_url(path):
    from urllib.parse import quote
    path = path.replace("\\", "/")
    return "file:///" + quote(path.lstrip("/"), safe="/:")


def safe_name(name, otherwise="review.txt"):
    name = re.sub(r"[^\w.\- ]+", "-", os.path.basename(str(name))).strip(". ")
    return name[:120] or otherwise


def file_of(asset_path):
    """/Game/FX/NS_Trail(.User.Width) -> /Game/FX/NS_Trail"""
    head, _, last = asset_path.rpartition("/")
    return "%s/%s" % (head, last.split(".")[0])


def review_folder(source, asset, name):
    return folder("%s-%08x%s" % (S.slug(name), hash_of(asset), "-game" if source == "game" else ""))


class Session(Handed):
    """source: "effect", "animation", "model" or "material" (by itself in the level), "screen" (drawn far away from it), "level" (the one that is open, as it is), "sequence", or "game" (shots caught
    while someone played)."""

    def __init__(self, source, asset, name, at, turn, more=None, say=None, host=None, setup=None, remote=False, compare=None, sheet=None):
        """more: what else is known of what was selected. say(message) hands a message to the page. host: whose review this is, if it isn't yours, with the setup that came
        from there. remote: the effect plays in their Unreal only, because yours has another one."""
        self.say_to_page, self.host, self.remote = say, host, remote
        compare = (more or {}).get("compare") or compare or S.compared(setup or {})
        sheet = (more or {}).get("sheet") or sheet or (setup or {}).get("sheet") or []
        self.dir = review_folder(source, "+".join([x["asset"] for x in compare] or sheet) or asset, name) + ("-with-" + S.slug(host, 24) if host else "")
        kept = setup or read_json(os.path.join(self.dir, "setup.json"))
        self.fresh = not (kept and kept.get("v") == 1 and kept.get("asset") == asset)
        self.setup = S.new_setup(source, asset, name) if self.fresh else kept
        if host:
            self.setup["with"] = host
        self.moved = not self.fresh and not host and (self.setup.get("at"), self.setup.get("turn")) != (at, turn)
        for k in ("instead", "scale", "mesh", "sheet"):  # another one of it may be selected this time
            if more is not None:
                self.setup.pop(k, None)
        if S.compared(self.setup):  # what was found out about them the last time is still there
            more = {k: v for k, v in (more or {}).items() if k != "compare"}
        self.setup.update(more or {}, source=source, asset=asset, at=at, turn=turn)
        if self.fresh and source == "game":
            self.setup.update(frames=30, review=self.setup["review"] + "-in-game")
        self.stage = Stage(self.setup)
        self.want, self.now, self.shots, self.job, self.run, self.catcher = None, None, [], None, None, None
        self.beat, self.reload, self.home, self.n, self.new, self.plain = 0.0, False, False, 0, None, False
        self.tried = {}  # the recordings for other values, for someone who joins later
        self.recorder, self.playing, self.toplay, self.note = None, None, [], None  # a sound that is being recorded, and the ones to come
        self.next, self.mark, self.marked, self.have, self.due = None, None, 0.0, {}, {}

    @property
    def game(self):
        return self.setup["source"] == "game"

    @property
    def in_level(self):
        return not self.game and not self.remote and not self.flat

    @property
    def flat(self):
        """A sound or textures: the page has all of it, and nothing stands in the level."""
        return self.setup["source"] in S.FLAT

    # ---------- open and close ----------
    def open(self):
        s = self.setup
        if self.in_level or (self.flat and not self.remote):
            self.stage.open()
            self.settle()
        if self.flat and not self.remote:
            self.get_media()
        if self.fresh and not self.game:
            if s["source"] == "sequence":
                s["frames"], s["fps"] = self.stage.source.length()
                s["frames"] = min(600, s["frames"])
            if s["source"] == "level":
                s["frames"] = 1
            s["values"] = self.found_values(self.stage.read)
            for x in S.compared(s):  # what each of them has, and a slider for what only another one has
                self.stage.turn_to(x["id"])
                own = self.found_values(self.stage.read)
                x["values"] = {v["name"]: v["value"] for v in own}
                s["values"] += [v for v in own if v["name"] not in {y["name"] for y in s["values"]}]
                self.new = S.asset_of(s, "")["id"]  # the page opens on the first one
            self.stage.turn_to(S.asset_of(s, "")["id"])
            s["values"] += studio.more_values(s["asset"], self.stage.read, [v["name"] for v in s["values"]]) if not s.get("sheet") else []
        elif self.moved and self.in_level:  # where it stands now is another place than the last time
            usual = {c["id"]: c for c in self.usual()}
            s["cameras"] = [dict(c, view=usual[c["id"]]["view"]) if c.get("from") == things.FROM and c["id"] in usual else c for c in s["cameras"]]
        if not s["cameras"] and not self.flat:
            s["cameras"] = level_cameras() if s["source"] != "screen" else []
            if s["source"] in things.KINDS:  # the level's cameras look at the level: they wait under Set up
                s["cameras"] = self.usual() + [dict(c, on=False) for c in s["cameras"]]
            elif s["source"] == "effect" and not any(c["on"] for c in s["cameras"]):
                s["cameras"] = self.usual()
            if not s["cameras"]:
                s["cameras"] = [{"id": "view", "name": "View", "on": True, "from": "where the viewport was", "view": viewport_view()}]
        if not self.host:
            studio.dress(s)
        self.know()
        shutil.rmtree(os.path.join(self.dir, "shots"), ignore_errors=True)
        self.save()

    def usual(self):
        """The cameras that are placed for you, around where it stands."""
        s = self.setup
        return self.stage.source.cameras() if s["source"] in things.KINDS else usual_cameras(s["at"], s["turn"], (s.get("path") or {}).get("distance", 6.0))

    # ---------- a sound or textures ----------
    def media_file(self, name):
        return os.path.join(self.dir, "media", name)

    def flats(self):
        """[(version, the sound or texture it shows)]"""
        if self.setup.get("sheet"):
            out, used = [], set()
            for path in self.setup["sheet"]:
                id_ = S.slug(path.rsplit("/", 1)[-1], 40)
                while id_ in used:
                    id_ += "-2"
                used.add(id_)
                out.append((id_, flats.Picture(path, [0, 0, 0], [0, 0, 0], self.setup)))
            return out
        return list(self.stage.each.items()) or [("today", self.stage.source)]

    def get_media(self):
        """Writes out the recordings or pictures of this review. A sound that has to be played first waits in self.toplay."""
        shutil.rmtree(os.path.join(self.dir, "media"), ignore_errors=True)
        self.setup["media"], self.toplay, self.tried = {}, [], {}
        for id_, thing in self.flats():
            if self.setup.get("sheet"):
                thing.spawn()
            raw = thing.media(self.media_file(id_ + thing.ending))
            if raw is None:
                self.toplay.append({"version": id_, "values": {}})
            else:
                self.keep_media(id_, raw, thing)

    def keep_media(self, id_, raw, thing):
        """A recording or picture, in the size a page can hold, with a line on what it is."""
        if thing.ending == ".wav":
            about, (raw, less) = flats.words_of(raw), flats.lighter(raw)
            about, name, size = ", ".join(x for x in (about, less) if x), id_ + ".wav", None
        else:
            name, about, size = id_ + thing.ending, thing.about()[0], flats.png_size(raw)
        put(self.media_file(name), raw)
        if size and len(raw) > MOST_PICTURE:
            name = os.path.basename(smaller(self.media_file(name)))
        self.setup["media"][id_] = dict({"file": name, "about": about}, **({"size": list(size)} if size else {}))
        if self.setup.get("sheet"):
            self.setup["media"][id_].update(asset=thing.path, label=thing.asset.get_name())

    def media(self, inside=True):
        """{ version: address } for the page. inside: the files themselves go into it."""
        out = {}
        for id_, x in (self.setup.get("media") or {}).items():
            try:
                with open(self.media_file(x["file"]), "rb") as f:
                    raw = f.read() if inside or x["file"].endswith(".wav") else None
            except OSError:
                continue  # still on its way from the other editor
            kind = {"wav": "audio/wav", "png": "image/png", "jpg": "image/jpeg"}[x["file"].rsplit(".", 1)[-1]]
            out[id_] = "media/" + x["file"] if raw is None else "data:%s;base64,%s" % (kind, base64.b64encode(raw).decode("ascii"))
        if self.setup["source"] == "sound":  # one that is still to be played has a moment of silence until then
            nothing = "data:audio/wav;base64," + base64.b64encode(flats.wave_file(flats.array.array("h", [0] * 800), 1, 8000)).decode("ascii")
            out = {id_: out.get(id_, nothing) for id_ in S.media_names(self.setup)}
        return out

    def on_record(self, m):
        """These values of a MetaSound have no recording yet: play it with them. Only the latest ones count."""
        self.toplay = [x for x in self.toplay if "key" not in x]
        if self.remote:
            return  # it comes from their Unreal once they have these values on screen
        self.toplay.append({"version": str(m.get("of")), "values": m.get("values") or {}, "key": str(m.get("key"))})

    def play_tick(self):
        """Plays what has to be recorded, one after the other."""
        if self.recorder:
            self.recorder.tick()
            if self.recorder.done:
                r, x, self.recorder = self.recorder, self.playing, None
                self.played(x, r.sound, r.raw)
            return
        x = self.playing = self.toplay.pop(0)
        thing = dict(self.flats()).get(x["version"])
        if not thing:
            return
        values = S.values_from(self.setup, x["values"])[0] if x.get("key") else {}
        self.recorder = flats.Recorder(thing, values, self.stage.kinds, os.path.join(self.dir, "recordings"), self.setup.get("longest"))
        self.say_to_page({"is": "status", "text": "Playing %s once to record it" % thing.asset.get_name(), "kind": "on"})

    def played(self, x, thing, raw):
        if not x.get("key"):
            self.keep_media(x["version"], raw, thing)
            if not self.toplay:
                self.save()
                LIVE.changed(self)
                self.reload = True
            return
        raw = flats.lighter(raw)[0]
        self.heard(x["key"], raw)
        self.tried = dict(list(self.tried.items())[-11:], **{x["key"]: raw})
        LIVE.give_recording(x["key"], raw)

    def heard(self, key, raw):
        """A recording for other values than the project has, as a script the page can take in from the disk."""
        self.n += 1
        name = "values-%d" % self.n
        data = "data:audio/wav;base64," + base64.b64encode(raw).decode("ascii")
        write(self.media_file(name + ".js"), "window.RKHeard(%s,%s);" % (json.dumps(name), json.dumps(data)))
        self.say_to_page({"is": "heard", "key": key, "name": name, "src": "media/%s.js" % name})

    def changed_outside(self):
        """Someone brought in a new version of the sound or the texture while it is under review: show that one."""
        self.stage.close()
        self.stage.open()
        self.know()
        self.get_media()
        self.save()
        LIVE.changed(self)
        self.reload = True
        self.note = "%s was changed in the project, so this is the new one." % self.setup["name"]

    def settle(self):
        """An animation, model or material that came from the Content Browser finds its place, and says what it is."""
        s = self.setup
        if s["source"] not in things.KINDS:
            return
        thing = self.stage.source
        if self.flat:
            pass
        elif s.pop("new", None):
            s["at"] = thing.stand_before(self.stage.home or viewport_view())
        several = list(self.stage.each.values()) or [thing]
        for other in several:
            if other is not thing and not self.flat:
                other.at = list(thing.at)
                other.spawn()
                other.show(False)
        thing.size = max(x.size for x in several)  # the cameras have to see the largest
        words, more = thing.about()
        s.update(more, about=words)
        for x in S.compared(s):
            x["about"], more = self.stage.each[x["id"]].about()
            s["lods"] = max(s.get("lods", 1), more.get("lods", 1))
        if self.fresh:
            s["frames"], s["fps"] = max(x.length() for x in several)
            s["frames"] = min(600, s["frames"])

    def know(self):
        self.stage.setup = self.setup
        self.stage.kinds = {v["name"]: v["kind"] for v in self.setup["values"]}
        for thing in list(self.stage.each.values()) + [self.stage.source]:
            if isinstance(thing, things.Thing):
                thing.more = self.setup

    def close(self):
        self.stop_catch()
        if self.recorder:
            quiet(self.recorder.stop)
            self.recorder = None
        self.stage.close()

    def save(self):
        write(os.path.join(self.dir, "setup.json"), json.dumps(self.setup, indent=1))
        about = dict(self.pictures(), live=True, show=self.new, me=LIVE.me(), reviewing=self.reviewing, store=self.setup.get("team"), off=studio.settings().get("off"))
        if self.flat:
            about["media"] = self.media(inside=False)
        if self.host:
            about.update(host=self.host, remote=self.remote, store="%s-with-%s" % (self.setup["review"], S.slug(self.host, 24)))
        write(self.page_file(), S.page(self.setup, about))

    def again(self):
        """The page anew, after something about the review as a whole changed."""
        self.save()

    def page_file(self):
        return os.path.join(self.dir, "review.html")

    def pictures(self):
        shots, versions = {}, []
        for x in self.setup["shots"]:
            versions.append({"id": x["id"]})
            shots.update({key.replace("-%03d" % f, "-%s-%03d" % (x["id"], f)): "%s/%s" % (x["id"], name) for key, name in x["files"].items() for f in [int(key.rsplit("-", 1)[1])]})
        return {"shots": shots, "versions": versions}

    def page_for(self, guest, host):
        """This review for a guest in a web browser, who has only the pictures."""
        return S.page(self.setup, dict(self.pictures(), media=self.media() if self.flat else None, live=True, web=True, remote=True, host=host, me=guest, store="%s-with-%s" % (self.setup["review"], S.slug(host, 24))))

    def found_values(self, read, names=None):
        """The effect's own values, by the names in Unreal's text of it. Nobody has to type them."""
        out = []
        for name in self.stage.source.names(self.dir) if names is None else names:
            got = read(name)
            try:
                if got:
                    out.append(S.clean_value({"name": name, "kind": got[0], "value": got[1], "on": not isinstance(self.stage.source, things.Thing) or self.stage.source.ready(name, len(out))}))
            except S.Problem as p:  # a name the page can't use
                unreal.log("Review: %s" % p)
        return out

    # ---------- a shot from the running game ----------
    def adopt(self, catch, label=None, summary=None):
        """Puts a caught shot in the review as a version. The first one also says which cameras and values there are."""
        s = self.setup
        views = [{k: v[k] for k in ("id", "name", "from")} for v in catch.views]
        known = {v["name"]: v["value"] for v in s["values"]}
        if not s["shots"]:
            s["cameras"], s["frames"], s["fps"] = [dict(v, on=True) for v in views], catch.frame, catch.fps
            if not s["values"]:
                s["values"] = self.found_values(catch.read, catch.names)
        else:
            s["frames"] = max(s["frames"], catch.frame)
            s["cameras"] += [dict(v, on=True) for v in views if v["id"] not in {c["id"] for c in s["cameras"]}]
        values = {v["name"]: (catch.read(v["name"]) or (0, v["value"]))[1] if S.effect_name(v["name"]) else self.stage.now(v["name"], v["value"]) for v in s["values"]}
        n = 1 + max([int(x["id"].rsplit("-", 1)[1]) for x in s["shots"]] or [0])
        if not label and s["shots"]:  # named after what is different: "Length 9"
            first = S.values_from(s, s["shots"][0]["tokens"])[0]
            other = ["%s %s" % (S.words(S.short(k)), S.shown(v)) for k, v in values.items() if v != first.get(k, known.get(k))]
            label = ", ".join(other[:2])[:40] if other else None
        shot = {"id": "shot-%d" % n, "label": label or "Shot %d" % n, "tokens": S.tokens_with(s, values), "files": catch.files, "frames": catch.frame,
                "summary": summary or "Caught in the game%s." % (", %d players" % sum(1 for v in catch.views if v.get("player")) if len(catch.list) > 1 else "")}
        to = os.path.join(self.dir, shot["id"])
        shutil.rmtree(to, ignore_errors=True)
        os.makedirs(self.dir, exist_ok=True)
        shutil.move(catch.folder, to)
        s["shots"].append(shot)
        self.new = shot["id"]
        self.know()

    def on_catch(self, m):
        running = worlds()
        if apart():
            self.tell(APART, 12000)
        if not running:
            subsystem("LevelEditorSubsystem").editor_request_begin_play()  # with the players and server the person has set
        values, _ = S.values_from(self.setup, m.get("values") or {})
        self.on_keep(m)
        self.stage.try_properties(values)
        self.waiting = {"values": values, "label": str(m.get("label") or "")[:60] or None, "since": time.monotonic()}
        self.say_to_page({"is": "caught", "text": "Fire when you're ready: the next shot is caught", "kind": "on"})

    def catch_tick(self):
        w = getattr(self, "waiting", None)
        if w and not self.catcher:
            running = worlds()
            if running:
                self.catcher = Catch(running, self.setup["asset"], os.path.join(self.dir, "new-shot"), max(30, self.setup["frames"]), self.setup["fps"], LIVE_SIZE, w["values"], self.stage.kinds)
            elif time.monotonic() - w["since"] > 90:
                self.stop_catch()
                self.say_to_page({"is": "caught", "text": "The game did not start", "kind": "bad"})
        if not self.catcher:
            return
        if not worlds():
            self.stop_catch()
            self.say_to_page({"is": "caught", "text": "The game was stopped before a shot", "kind": "bad"})
            return
        self.catcher.tick()
        if self.catcher.state == "picture" and self.catcher.frame % 3 == 0:
            self.say_to_page({"is": "caught", "text": "Caught it. Frame %d of %d" % (self.catcher.frame + 1, self.catcher.frames), "kind": "on"})
        if self.catcher.done:
            c, self.catcher, self.waiting = self.catcher, None, None
            self.adopt(c, w["label"])
            c.forget()
            self.stage.restore_properties()
            self.save()
            LIVE.changed(self)
            self.reload = True

    def stop_catch(self):
        if self.catcher:
            self.catcher.forget()
        if getattr(self, "waiting", None):
            self.stage.restore_properties()
        self.catcher = self.waiting = None

    def game_over(self):
        """Unreal is about to end the game, for whatever reason."""
        if self.catcher:
            self.stop_catch()
            self.say_to_page({"is": "caught", "text": "The game was stopped before a shot", "kind": "bad"})

    # ---------- messages ----------
    def got(self, m):
        do = getattr(self, "on_" + m["is"], None)
        if not do:
            return
        try:
            do(m)
        except S.Problem as p:
            self.tell(str(p))
        except Exception as error:  # the editor must go on, and the person should hear what happened
            unreal.log_error(f"Review: {m['is']}: {error}")
            self.tell("Unreal could not do that: %s" % error)

    def tell(self, text, ms=7000):
        self.say_to_page({"is": "say", "text": text, "ms": ms})

    def on_hello(self, m):
        self.beat = 0.0
        text = ("From the project" if not self.remote else "From %s's project" % self.host) if self.flat else "Shots from the game" if self.game else "Drawn by Unreal" if self.setup["source"] == "screen" and not self.remote else "Pictures from %s's Unreal" % self.host if self.remote else "Live in the viewport"
        self.say_to_page({"is": "ready", "text": "%s. Nothing in your project has changed" % text})
        LIVE.page_up(self)
        self.live_people()
        self.team_up()
        unreal.log("Review: the page is up (%s)" % str(m.get("agent"))[:200])
        if self.note:
            self.tell(self.note, 9000)
            self.note = None
        if self.fresh:
            self.fresh = False
            if not self.game:
                self.new = None  # from now on the page stays where the person left it
            n = len(S.values_on(self.setup))
            self.tell(self.welcome(n), 9000)

    def welcome(self, n):
        s = self.setup
        if s["source"] == "picture":
            return "Keep, maybe or no on each. The names come back with your feedback." if s.get("sheet") else "Pinch or Ctrl+wheel to zoom in." + (" The tabs or the number keys go from one to the next." if S.compared(s) else "")
        if s["source"] == "sound" and not n > 2:
            return "Press the waveform to go there, or drag along it to loop a stretch. Volume and pitch are under Tweak."
        if S.compared(s) and not self.flat:
            return "%d side by side. The tabs or the number keys go from one to the next, on the same frame and camera." % len(S.compared(s))
        if s["source"] == "level":
            return "Look through its cameras, and leave notes on what you see. Set up adds the view you have now."
        if s["source"] == "screen":
            return "Choose a size of screen under View from. %sWhat the game fills in while it runs isn't here." % ("Its animations and texts are under Tweak. " if s.get("animations") else "Its texts and values are under Tweak. " if n else "")
        if s["source"] in ("animation", "model"):
            return "%s%s Add or move cameras under Set up." % (s["name"], ": %s." % s["about"] if s.get("about") else " is here.")
        if s["source"] == "sequence":
            return "%s is here, on its own frames. Add or move cameras under Set up." % s["name"]
        more = len(s["values"]) - n
        found = "%s has %d values you can try%s." % (s["name"], n, ", and %d more under Set up" % more if more else "") if n else "Unreal showed no values of this %s." % {"material": "material", "sound": "sound"}.get(s["source"], "effect")
        return "%s Pick what may change, and how far, under Set up." % found

    def on_home(self, m):
        self.on_keep(m)
        self.home = True

    def on_at(self, m):
        if self.remote:
            if self.due:
                self.due = {}
                LIVE.ask([])  # moved on: those pictures are not wanted any more
            return
        if self.run:
            return  # taking the pictures of a page: the viewport is busy
        self.want, self.shots = m, []

    def on_shoot(self, m):
        shots = [x for x in m.get("shots") or [] if isinstance(x, dict)][:24]
        if self.flat:
            return
        if self.remote:
            self.due = {}
            for x in shots:
                self.n += 1
                self.due[self.n] = x
            LIVE.ask([{"n": n, "of": x.get("of"), "values": x.get("values"), "camera": x.get("camera"), "frame": x.get("frame")} for n, x in self.due.items()], bool(m.get("film")))
        elif not self.run:
            self.shots = shots

    # ---------- together with others ----------
    def on_invite(self, m):
        studio.refuse("live", "Review together")
        self.on_keep(m)
        code = LIVE.invite(m.get("name"))
        self.look_again()
        self.say_to_page({"is": "invite", "code": code, "links": LIVE.links(), "me": LIVE.me()})
        self.live_people()

    def on_leave(self, m):
        LIVE.close()
        self.live_people()

    def on_live(self, m):
        LIVE.from_page(m)

    def live_people(self):
        self.say_to_page({"is": "people", "names": LIVE.people(), "open": bool(LIVE.inviting)})

    def live_over(self, why):
        """The other editor went away. What is here stays here."""
        self.tell("%s Your notes are kept." % why, 12000)
        self.live_people()

    def file_came(self, name, data):
        """A picture from the other editor, in the place this review has for it. Any other name is nothing we asked for."""
        kind, _, rest = name.partition(":")
        if kind == "heard" and self.flat and flats.wave_info(data):
            return self.heard(rest[:4000], data)
        if kind == "media" and rest in {x["file"] for x in (self.setup.get("media") or {}).values()}:
            put(self.media_file(rest), data)
            if all(os.path.exists(self.media_file(x["file"])) for x in self.setup["media"].values()):
                self.save()
                self.reload = True
            return
        if kind == "shot" and rest.isdigit() and int(rest) in self.due:
            x = self.due.pop(int(rest))
            file = os.path.join(self.dir, "shots", "%06d.jpg" % int(rest))
            put(file, data)
            self.tidy()
            self.say_to_page({"is": "shot", "option": x["option"], "vals": x["vals"], "camera": x["camera"], "frame": x["frame"], "src": "shots/" + os.path.basename(file)})
        elif kind == "game" and rest in {"%s/%s" % (s["id"], f) for s in self.setup["shots"] for f in s["files"].values()}:
            put(os.path.join(self.dir, *rest.split("/")), data)
            self.say_to_page({"is": "arrived", "src": rest})

    def sent_by(self, name, doc):
        """A guest pressed Send: their feedback is as good as one sent here."""
        if not isinstance(doc, dict):
            return
        file = "%s-r%s-%s.feedback.json" % (self.setup["review"], self.setup["round"], S.slug(name, 24))
        write(os.path.join(results_folder(), file), json.dumps(dict(doc, reviewer=name), indent=1, ensure_ascii=False))
        self.tell("%s sent feedback. It's in the project's ReviewKit folder as %s" % (name, file), 9000)

    def look_again(self):
        """Is the effect still the one the pictures were taken of? Someone may work on it while it is under review."""
        self.marked = time.monotonic()
        self.team_look()
        if self.host:  # got the latest, or changed your own: from here on it plays in your viewport, or in theirs
            if LIVE.visiting and LIVE.last and not self.game and LIVE.same(self.setup) == self.remote:
                LIVE.visit(self)
            return
        if self.flat and not self.remote:
            mark, was = quiet(fingerprint_of, self.setup), self.mark
            self.mark = mark or self.mark
            if mark and was and mark != was and not self.recorder and not self.toplay:
                self.changed_outside()
            return
        if not self.in_level:
            return
        mark = quiet(fingerprint_of, self.setup)
        if not mark:
            self.have = {}  # not saved, so it may change at any moment without a sign: guests get new pictures
        if mark != self.mark:
            self.mark, self.have = mark, {}
            self.say_to_page({"is": "forget"})
            LIVE.other_effect(self)
            if self.item:
                self.say_to_page(self.team_words())

    def key(self, x):
        """What a picture shows: the values as this review understands them, the camera and the frame."""
        return json.dumps([str(x.get("of") or ""), S.values_from(self.setup, x.get("values") or {}), str(x.get("camera")), self.frame(x)], sort_keys=True)

    def give(self, x):
        """A picture for a guest: one that is there already, or a new one. Returns whether it is on its way."""
        file = self.have.get(self.key(x))
        if not file or not os.path.exists(file):
            return False
        LIVE.give_picture(x, light(file))
        return True

    def on_settings(self, m):
        s = self.setup
        known = {c["id"] for c in s["cameras"]} | {c.get("actor") for c in s["cameras"]}
        cams = [dict(c) for c in s["cameras"]] + ([] if self.game or s["source"] == "screen" else [dict(c, on=False) for c in level_cameras() if c["actor"] not in known])
        values = [dict(v, shown=S.shown(v["value"])) for v in s["values"]]
        own = {"screen": "Texts, bars and variables come from the screen by themselves. ", "level": "", "material": "Values come from the material by themselves. ", "sound": "Volume and pitch are always here, and the inputs of a MetaSound come by themselves. ", "effect": "Values come from the effect by themselves. ", "game": "Values come from the effect by themselves. "}.get(s["source"], "")
        hint = own + "For a value in another asset, add it like /Game/Weapons/DA_Trail.Speed."
        self.say_to_page({"is": "settings", "source": s["source"], "flat": self.flat, "longest": s.get("longest") or flats.LONGEST if self.flat else None, "frames": s["frames"], "fps": s["fps"], "path": s["path"], "cameras": cams, "values": values, "hint": hint})

    def on_setup(self, m):
        for c in m.get("cameras") or []:
            if c.pop("viewport", None):
                c["view"] = viewport_view()
        flew, rule = self.setup.get("path"), screens.project_rule()
        new = S.clean_setup(self.setup, m, self.stage.read)
        for c in new["cameras"]:
            if c.get("screen"):
                c["from"] = screens.size_words(rule, *c["screen"])
        if new["path"] and not flew and all(c.get("from") == "placed for you" for c in new["cameras"]):
            new["cameras"] = usual_cameras(new["at"], new["turn"], new["path"]["distance"])  # they were placed for something standing still
        if self.flat and m.get("longest"):
            again = new.get("longest") != m["longest"]
            new["longest"] = max(0.5, min(120.0, S.number(m["longest"], flats.LONGEST)))
        self.setup = new
        self.know()
        if self.flat and m.get("longest") and again:  # a sound without an end is recorded for longer, or not as long
            self.get_media()
        if hasattr(self.stage.source, "applied"):
            self.stage.source.applied = None
        self.stage.looking = None if self.stage.looking is None else ""  # its place may be another now
        self.want, self.shots = None, []
        self.on_keep(m)
        self.save()
        self.have = {}
        LIVE.changed(self)
        self.reload = True

    def on_keep(self, m):
        if isinstance(m.get("doc"), dict):
            write(os.path.join(self.dir, "kept.feedback.json"), json.dumps(m["doc"], ensure_ascii=False))

    def on_restore(self, m):
        doc = read_json(os.path.join(self.dir, "kept.feedback.json"))
        if doc and S.number(doc.get("round"), 1) == self.setup["round"]:  # what was said about another round is in the page's history
            self.say_to_page({"is": "open", "doc": doc, "name": "the editor"})

    def on_save(self, m):
        out = os.path.join(results_folder(), safe_name(m.get("name")))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "wb") as f:
            f.write(base64.b64decode(m.get("data") or ""))
        self.tell("Saved in the project's ReviewKit folder as %s" % os.path.basename(out))

    def on_sent(self, m):
        doc = m.get("doc") or {}
        if self.reviewing and self.item:
            self.on_keep(m)
            return self.answer(doc)
        who = "-" + S.slug(doc["reviewer"], 24) if doc.get("reviewer") else ""
        name = "%s-r%s%s.feedback.json" % (self.setup["review"], self.setup["round"], who)
        write(os.path.join(results_folder(), name), json.dumps(doc, indent=1, ensure_ascii=False))
        self.on_keep(m)
        if self.host:
            to = LIVE.give_feedback(os.path.join(results_folder(), name))
            self.tell("Sent to %s, and kept in your project's ReviewKit folder as %s" % (to, name) if to else "%s isn't connected, so it's kept here: send them %s from your project's ReviewKit folder." % (self.host, name), 12000)
            return
        self.tell("Sent. It's in the project's ReviewKit folder as %s.%s" % (name, self.applies()), 9000)

    def applies(self):
        return " Apply writes its values into the project."

    # ---------- the pick, into the project ----------
    def on_apply(self, m):
        versions = m.get("versions") or []
        pick = next((v for v in versions if v.get("id") == m.get("pick")), None)
        if not pick:
            raise S.Problem("Choose a version first, then apply it.")
        values, _ = S.values_from(self.setup, pick.get("tokens") or {})
        it = S.asset_of(self.setup, pick.get("from") or pick["id"])
        self.stage.turn_to(it["id"])
        today = {v["name"]: (self.stage.now(v["name"], v["value"]) if not S.effect_name(v["name"]) else it["values"].get(v["name"], v["value"])) for v in S.values_on(self.setup)}
        changed = {n: v for n, v in values.items() if not S.same(n, v, today.get(n))}
        if not changed:
            raise S.Problem(("%s is your pick. Its values are as they are in the project, so there is nothing to write. Send tells the others." if S.compared(self.setup) else "%s has the same values as today, so there is nothing to change.") % pick.get("label"))
        lines = ["%s: %s, was %s" % (S.short(n), S.shown(v), S.shown(today[n])) for n, v in changed.items()]
        text = "Put the values of %s into the project?\n\n%s\n\nIt is one undo step. Nothing is saved until you save." % (pick.get("label"), "\n".join(lines))
        if unreal.EditorDialog.show_message("Apply", text, unreal.AppMsgType.YES_NO) != unreal.AppReturnType.YES:
            return
        self.stage.restore_properties()
        props = {n: self.stage.property_text(n, v) for n, v in changed.items() if not S.effect_name(n)}
        own = {n: v for n, v in changed.items() if S.effect_name(n)}
        thing = self.stage.source if self.setup["source"] in things.KINDS else None
        helper = None if thing else getattr(unreal, "ReviewKitLibrary", None)
        able = bool(own) and (thing.can_write() if thing else not helper and quiet(toolset.variables, it["asset"]) is not None)
        files = {file_of(n) for n in props} | ({it["asset"]} if own and (helper or able) else set())
        self.check_out(sorted(files))
        left = []
        with unreal.ScopedEditorTransaction("Apply review: %s" % self.setup["name"]):
            if props:
                old = rk.apply_values(props, save=False, transaction="Apply review: %s" % self.setup["name"])
                left += [n for n in props if n not in old]
            if able:
                left += thing.write(own, self.stage.kinds) if thing else self.set_with_toolset(it["asset"], own)
            else:
                left += [n for n, v in own.items() if not (helper and self.set_default(helper, it["asset"], n, v))]
        for v in self.setup["values"]:
            if v["name"] in changed and v["name"] not in left:
                if it["id"] and S.effect_name(v["name"]):
                    it["values"][v["name"]] = changed[v["name"]]
                if it["asset"] == self.setup["asset"] or not S.effect_name(v["name"]):
                    v["value"] = changed[v["name"]]
        if left:
            todo = "; ".join("%s = %s" % (S.short(n), S.shown(changed[n])) for n in left)
            how = " A text that is there to be translated is only changed in Unreal, or it would lose its translations." if self.setup["source"] == "screen" and any(self.stage.kinds[n] == "text" for n in left) else "" if helper or able else " Is it open in another window of Unreal?" if self.flat else " Apply can write into a material instance, not into the material itself." if thing else " Turn on Niagara Toolsets under Edit > Plugins, and Apply does it for you next time."
            where = "in" if self.flat or self.setup["source"] == "screen" else "in the parameters of" if thing else "under User Parameters in"
            self.tell("%sLeft for you: set %s %s %s.%s" % ("The rest is in. " if len(left) < len(changed) else "", todo, where, it["label"], how), 20000)
        else:
            self.tell("%s is in the project, as one undo step. Save when you're happy with it." % pick.get("label"), 9000)
        if len(left) < len(changed):
            write(os.path.join(self.dir, "setup.json"), json.dumps(self.setup, indent=1))

    def set_with_toolset(self, path, own):
        """The effect's own values, through Epic's plugin. Returns the ones that did not get in."""
        asset = unreal.EditorAssetLibrary.load_asset(path)
        quiet(asset.modify, True)  # so that undo takes them back
        try:
            return toolset.write(path, own)
        except Exception as error:
            unreal.log_error(f"Review: {error}")
            return list(own)

    def set_default(self, helper, path, name, value):
        kind = self.stage.kinds[name]
        text = ",".join(S.plain(x) for x in value) if kind == "vec3" else as_text(kind, value)
        asset = unreal.EditorAssetLibrary.load_asset(path)
        return bool(quiet(helper.set_effect_value, asset, name, kind, text))

    def check_out(self, files):
        """Source control first: stops, and says who, before anything is changed."""
        control = getattr(unreal, "SourceControl", None)
        if not files or not control or not quiet(control.is_enabled):
            return
        for f in files:
            state = quiet(control.query_file_state, f, True)
            if state and state.is_valid and state.is_checked_out_other:
                raise S.Problem("%s is checked out by %s, so nothing was changed." % (f.rsplit("/", 1)[-1], state.checked_out_other or "someone else"))
            if state and state.is_valid and state.is_source_controlled and not state.is_current:
                raise S.Problem("There is a newer %s in source control. Get the latest first; nothing was changed." % f.rsplit("/", 1)[-1])
        for f in files:
            if not control.check_out_or_add_file(f, True):
                raise S.Problem("Could not check out %s: %s. Nothing was changed." % (f.rsplit("/", 1)[-1], control.last_error_msg()))

    # ---------- a page for people without Unreal ----------
    def on_share(self, m):
        studio.refuse("web", "Saving a web page")
        cams, versions = S.cameras_on(self.setup), [v for v in m.get("versions") or [] if v.get("id")]
        if self.game:
            return self.share_shots(versions)
        if self.flat:
            return self.share_flat(versions, m.get("sounds") or {})
        rests = lambda v: self.setup["source"] == "screen" and not (v.get("tokens") or {}).get("animation")  # one picture says it all
        jobs = [(v, f, c) for v in versions for f in range(1 if rests(v) else self.setup["frames"]) for c in cams]
        if len(jobs) > MOST_PICTURES:
            raise S.Problem("That is %d pictures. Take out some cameras, versions or frames first; %d is the most." % (len(jobs), MOST_PICTURES))
        room = os.path.join(self.dir, "page")
        shutil.rmtree(room, ignore_errors=True)
        self.run = {"jobs": jobs, "at": 0, "versions": versions, "room": room, "files": {}}
        self.shots, self.want = [], None
        self.progress()

    def on_stop(self, m):
        self.run, self.job = None, None

    def progress(self, **more):
        r = self.run
        self.say_to_page(dict({"is": "capture", "text": "Picture %d of %d" % (min(r["at"] + 1, len(r["jobs"])), len(r["jobs"])), "part": r["at"] / float(len(r["jobs"]) or 1)}, **more))

    def share_shots(self, versions):
        files = {}
        for x in self.setup["shots"]:
            for key, name in x["files"].items():
                cam, f = key.rsplit("-", 1)
                files["%s-%s-%s" % (cam, x["id"], f)] = os.path.join(self.dir, x["id"], name)
        self.run = {"files": files, "versions": [v for v in versions if any(v["id"] == x["id"] for x in self.setup["shots"])], "room": None}
        self.write_page()

    def share_flat(self, versions, sounds):
        """The page as it is, with the recordings or pictures in it. sounds: { version: the recording made for its values }"""
        if self.recorder or self.toplay:
            raise S.Problem("A sound is still being recorded. Share it in a moment.")
        media, s = self.media(), self.setup
        specs, _ = S.tokens_of(s)
        options = []
        for v in versions if not s.get("sheet") else []:
            name = os.path.basename(str(sounds.get(v["id"]) or ""))
            tokens = {k: t for k, t in (v.get("tokens") or {}).items() if k in specs or k.startswith(S.WAVE)}
            made = self.media_file(name + ".js")
            if name and os.path.exists(made):
                with open(made, encoding="utf-8") as f:
                    media[name] = json.loads("[%s]" % f.read()[len("window.RKHeard("):-2])[1]
                tokens[S.WAVE + "-sound"] = name
            options.append({"id": v["id"], "from": v.get("from"), "label": v.get("label") or v["id"], "summary": v.get("summary") or "", "tokens": tokens})
        self.write_out(S.page(s, {"live": False, "media": media}, options or None))

    def write_page(self):
        r, s = self.run, self.setup
        self.run = None
        pictures, shots = {}, {}
        for key, path in r["files"].items():
            with open(path, "rb") as f:
                raw = f.read()
            name = "p%08x" % hash_of(raw)
            if name not in pictures:
                pictures[name] = "data:image/%s;base64,%s" % ("jpeg" if raw[:2] == b"\xff\xd8" else "png", base64.b64encode(raw).decode("ascii"))
            shots[key] = name
        specs, _ = S.tokens_of(s)
        pick = lambda v: v.get("base" if self.game else "tokens") or {}
        options = [{"id": v["id"], "label": v.get("label") or v["id"], "summary": v.get("summary") or "", "tokens": {k: t for k, t in pick(v).items() if k in specs}} for v in r["versions"]]
        html = S.page(s, {"live": False, "shots": shots, "pictures": pictures, "versions": [{"id": v["id"]} for v in r["versions"]]}, options)
        if r["room"]:
            shutil.rmtree(r["room"], ignore_errors=True)
        self.write_out(html)

    def write_out(self, html):
        s = self.setup
        out = os.path.join(results_folder(), "%s-r%s.html" % (s["review"], s["round"]))
        write(out, html)
        self.say_to_page({"is": "capture", "done": True, "text": "Saved %s in the project's ReviewKit folder, %.1f MB. It opens in any browser, and nothing was sent anywhere." % (os.path.basename(out), len(html) / 1048576.0)})
        quiet(unreal.SystemLibrary.launch_url, file_url(results_folder()))

    # ---------- every editor tick ----------
    def tick(self):
        now = time.monotonic()
        if now - self.beat > 2.0:
            self.beat = now
            self.say_to_page({"is": "beat"})
        if now - self.marked > SAME_EVERY:
            self.look_again()
        try:
            if self.game:
                self.catch_tick()
            elif self.flat:
                if self.recorder or self.toplay:
                    self.play_tick()
            elif self.remote:
                pass
            elif self.job:
                self.job_tick(now)
            elif self.run:
                self.run_tick(now)
            elif self.want:
                m, self.want = self.want, None
                self.now = m
                self.show(m)
            elif self.shots:
                x = self.shots.pop(0)
                self.start(x, LIVE_SIZE, now)
            elif LIVE.inviting:
                x = LIVE.next_asked()
                if x and any(c["id"] == x.get("camera") for c in S.cameras_on(self.setup)) and not self.give(x):
                    self.start(x, LIVE_SIZE, now)
        except S.Problem as p:
            self.fail(str(p))
        except Exception as error:
            unreal.log_error(f"Review: {error}")
            self.fail("Unreal stopped at this picture: %s" % error)

    def fail(self, text):
        self.job, self.shots, self.recorder, self.toplay = None, [], None, []
        LIVE.asked = {}
        self.stop_catch()
        if self.run:
            self.run = None
            self.say_to_page({"is": "capture", "done": True, "text": text})
        else:
            self.tell(text)

    def show(self, m):
        cams = [c for c in m.get("cameras") or [] if isinstance(c, str)]
        values, flight = S.values_from(self.setup, m.get("values") or {})
        self.stage.go(self.frame(m), values, flight, m.get("of"))
        if len(cams) == 1:  # all of them at once: the viewport stays where it is, the page shows the pictures
            self.stage.look(cams[0], again=bool(m.get("again")))

    def frame(self, m):
        return max(0, min(self.setup["frames"] - 1, int(S.number(m.get("frame")))))

    def start(self, x, size, now, file=None):
        values, flight = S.values_from(self.setup, x.get("values") or {})
        self.stage.go(self.frame(x), values, flight, x.get("of"))
        self.n += 1
        self.job = {"x": x, "size": size, "file": file or os.path.join(self.dir, "shots", "%06d.png" % self.n), "ticks": 0, "task": None, "since": now}

    def job_tick(self, now):
        j = self.job
        j["ticks"] += 1
        if j["ticks"] < SETTLE:
            return
        if self.plain:
            return self.take_plain(j)
        if not j["task"]:
            j["task"] = self.stage.picture(j["x"]["camera"], j["file"], j["size"])
            return
        there = os.path.exists(j["file"]) and os.path.getsize(j["file"]) > 0
        if j["task"].is_task_done() and there:
            self.job = None
            self.took(j)
        elif now - j["since"] > WAIT:  # no viewport open, or the editor is minimized
            self.plain = True
            self.take_plain(j)

    def take_plain(self, j):
        if quiet(self.stage.plain_picture, j["x"]["camera"], j["file"], j["size"]) is None and not (os.path.exists(j["file"]) and os.path.getsize(j["file"]) > 0):
            raise S.Problem("Unreal took no picture. Is a level viewport open, and is the editor not minimized?")
        self.job = None
        self.took(j)

    def took(self, j):
        x = j["x"]
        if self.run:
            self.run["files"][x["key"]] = smaller(j["file"])
            self.run["at"] += 1
            if self.run["at"] % 5 == 0:
                self.progress()
            return
        self.have[self.key(x)] = j["file"]
        if x.get("to"):
            self.give(x)
        else:
            self.say_to_page({"is": "shot", "option": x["option"], "vals": x["vals"], "camera": x["camera"], "frame": x["frame"], "src": "shots/" + os.path.basename(j["file"])})
        self.tidy()
        if not self.shots and not any(LIVE.asked.values()) and self.now:
            self.want = dict(self.now, again=True)  # taking a picture moves the viewport's camera: give the person theirs back

    def tidy(self):
        for f in sorted(glob.glob(os.path.join(self.dir, "shots", "*")))[:-KEEP_SHOTS]:
            quiet(os.remove, f)

    def run_tick(self, now):
        r = self.run
        if r["at"] >= len(r["jobs"]):
            self.write_page()
            return
        v, f, c = r["jobs"][r["at"]]
        key = "%s-%s-%03d" % (c["id"], v["id"], f)
        self.start({"of": v.get("from") or v["id"], "values": v.get("tokens"), "frame": f, "camera": c["id"], "key": key}, PAGE_SIZE, now, os.path.join(r["room"], key + ".png"))


def hash_of(data):
    import zlib
    return zlib.crc32(data if isinstance(data, bytes) else str(data).encode("utf-8")) & 0xffffffff


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".part", "wb") as f:
        f.write(data)
    os.replace(path + ".part", path)


def light(png):
    """The picture for another computer: the JPEG where Unreal can make one. The PNG stays, this page shows it."""
    return png[:-4] + ".jpg" if os.path.exists(png[:-4] + ".jpg") else smaller(png, keep=True)


def smaller(png, keep=False):
    """The picture as a JPEG beside it, a tenth of the size, or the PNG where Unreal can't."""
    jpg = png[:-4] + ".jpg"

    def make():
        world = subsystem("UnrealEditorSubsystem").get_editor_world()
        texture = unreal.RenderingLibrary.import_file_as_texture2d(world, png)
        options = unreal.ImageWriteOptions(format=unreal.DesiredImageFormat.JPG, compression_quality=82, overwrite_file=True, async_=False)
        unreal.ImageWriteBlueprintLibrary.export_to_disk(texture, jpg, options)
    quiet(make)
    if os.path.exists(jpg) and os.path.getsize(jpg) > 0:
        if not keep:
            quiet(os.remove, png)
        return jpg
    return png
