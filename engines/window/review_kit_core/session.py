# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""One review in the editor: what the page asks for, done one step at a time while the editor runs.

The page says where it is ("at": version, frame, camera, values) and only its latest word counts, so dragging a slider or
playing never queues up work. Pictures are taken when it rests, and a new "at" calls the ones still waiting off.
"""
import array
import base64
import glob
import json
import os
import re
import shutil
import time

from . import setup as S
from . import extend, studio, waves
from .cost import Cost
from .engine import ENGINE as E
from .files import file_url, folder, free_name, hash_of, put, quiet, read_json, results_folder, safe_name, write
from .graphs import Graphs
from .layout import Layout
from .kept import DIFFERS, EARLIER, MOST_PICTURES, Kept, looks
from .moment import Moment
from .speak import into
from .team import Handed
from .together import LIVE, mark_here

LIVE_SIZE, PAGE_SIZE = (1280, 720), (960, 540)
SETTLE = 2      # editor ticks between moving the effect and taking its picture
WAIT = 8.0      # seconds for one picture before it is taken another way
RETURNS = 4     # times that a late picture of the viewport brings it back
KEEP_SHOTS = 400
MOST_PICTURE = 12 * 1024 * 1024  # a larger PNG goes into the page as a JPEG
PASSING = ("shots", "new-shot", "page", "keeping")  # pictures that are only good while a review is open
SAME_EVERY = 3.0  # seconds between looks at whether the effect was changed or saved


def review_folder(source, asset, name):
    return folder("%s-%08x%s" % (S.slug(name), hash_of(asset), "-" + source if source in ("game", "data") else ""))


class Session(Handed, Kept, Cost, Graphs, Layout):
    """source: "effect", "animation", "model" or "material" (by itself in the level), "screen" (drawn far away from it), "level" (the one that is open, as it is), "sequence", or "game" (shots caught
    while someone played)."""

    def __init__(self, source, asset, name, at, turn, more=None, say=None, host=None, setup=None, remote=False, compare=None, sheet=None, group=None, type_=None):
        """more: what else is known of what was selected. say(message) hands a message to the page. host: whose review this is, if it isn't yours, with the setup that came
        from there. remote: the effect plays in their editor only, because yours has another one."""
        self.say_to_page, self.host, self.remote = say, host, remote
        compare = (more or {}).get("compare") or compare or S.compared(setup or {})
        sheet = (more or {}).get("sheet") or sheet or (setup or {}).get("sheet") or []
        group = (more or {}).get("group") or (setup or {}).get("group") or group or []
        type_ = (more or {}).get("type") or (setup or {}).get("type") or type_ or {}  # the studio's own kind
        self.dir = review_folder(source, (type_["asset"] + "=" if type_ else "") + "+".join([x["asset"] for x in compare] or sheet or [asset] * bool(group) + group) or asset, name) + ("-with-" + S.slug(host, 24) if host else "")
        kept = setup or read_json(os.path.join(self.dir, "setup.json"))
        self.fresh = not (kept and kept.get("v") == 1 and kept.get("asset") == asset)
        self.setup = S.new_setup(source, asset, name) if self.fresh else kept
        if host:
            self.setup["with"] = host
        self.moved = not self.fresh and not host and (self.setup.get("at"), self.setup.get("turn")) != (at, turn)
        for k in ("instead", "scale", "mesh", "sheet", "group", "moment", "type"):  # another one of it may be selected this time
            if more is not None:
                self.setup.pop(k, None)
        if S.compared(self.setup):  # what was found out about them the last time is still there
            more = {k: v for k, v in (more or {}).items() if k != "compare"}
        self.setup.update(more or {}, source=source, asset=asset, at=at, turn=turn)
        if self.fresh and source == "game":
            self.setup.update(frames=30, review=self.setup["review"] + "-in-game")
        if self.fresh and source == "data":  # the same Blueprint can have a review of how it looks
            self.setup["review"] += "-values"
        self.stage, self.pieces = extend.stage(self.setup), []
        self.want, self.now, self.shots, self.job, self.run, self.catcher = None, None, [], None, None, None
        self.back = False  # whether the view goes to its camera, wherever the person is
        self.pin = False  # whether the page opens with Note in hand
        self.beat, self.reload, self.home, self.n, self.new = 0.0, False, False, 0, None
        self.at_camera = None  # the one that says where it stands
        self.plain, self.late, self.returns = False, None, 0  # a camera of our own takes the pictures; the one that the viewport still owes; how often it came to that
        self.tried = {}  # the recordings for other values, for someone who joins later
        self.recorder, self.playing, self.toplay, self.note = None, None, [], None  # a sound that is being recorded, and the ones to come
        self.ended = 0.0  # when the last game ended
        self.why = ""  # why what was asked for isn't there yet
        self.heard_to = None  # the frame up to which its sounds were heard, while it plays
        self.put_on = 0.0  # when go() was called again
        self.next, self.mark, self.marked, self.have, self.due = None, None, 0.0, {}, {}
        self.saw = {}  # { (version, camera, frame): the last picture of it that the page got }
        self.watched = 0.0  # when it was looked whether a tried value was saved
        self.bases = {}  # { id: (what it is, its graphs) }: the earlier ones that the graphs are compared with
        self.looking = 0.0  # seconds that the last look for changes took

    dirty = False      # it has changes that nobody saved
    seen_once = False  # there was a look at the asset before

    @property
    def game(self):
        """Nothing of it stands in the level: there are only shots, from the game or of an asset that isn't here."""
        return self.setup["source"] == "game" or self.absent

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
        here = not self.remote and not self.absent
        if self.in_level or (self.flat and here):
            self.stage.open()
            self.settle()
        if self.flat and here:
            self.get_media()
        if self.fresh and not self.game:
            s["values"] = self.found_values(self.stage.values(None, self.dir))
            for x in S.compared(s):  # what each of them has, and a slider for what only another one has
                own = self.found_values(self.stage.values(x["id"], self.dir))
                x["values"] = {v["name"]: v["value"] for v in own}
                s["values"] += [v for v in own if v["name"] not in {y["name"] for y in s["values"]}]
                self.new = S.asset_of(s, "")["id"]  # the page opens on the first one
            self.stage.turn_to(S.asset_of(s, "")["id"])
            s["values"] += studio.more_values(s["asset"], self.stage.read, [v["name"] for v in s["values"]]) if not s.get("sheet") else []
            s["values"] += extend.more_values(s, self.stage.read, [v["name"] for v in s["values"]], self.dir)
        elif (self.in_level or self.flat) and here and not self.reviewing and s["source"] not in ("level", "sequence"):  # somebody may have worked on it since
            self.as_the_project_has_them()
        if self.moved and self.in_level and not self.fresh:  # where it stands now is another place than the last time
            usual = {c["id"]: c for c in self.stage.usual()}
            s["cameras"] = [dict(c, view=usual[c["id"]]["view"]) if c.get("from") == S.PLACED and c["id"] in usual else c for c in s["cameras"]]
        if not s["cameras"] and not self.flat:
            s["cameras"] = self.stage.cameras() or [{"id": "view", "name": "View", "on": True, "from": "where the viewport was", "view": E.view()}]
        self.take_spots()
        if (self.in_level or self.flat) and here:
            self.note = " ".join(x for x in (self.note, extend.away(s, self.stage)) if x) or None
        if not self.host:
            studio.dress(s)
        self.know()
        shutil.rmtree(os.path.join(self.dir, "shots"), ignore_errors=True)
        quiet(self.read_graphs)
        quiet(self.read_layout)
        self.save()

    # ---------- a sound or textures ----------
    def media_file(self, name):
        return os.path.join(self.dir, "media", name)

    def get_media(self):
        """Writes out the recordings or pictures of this review. A sound that has to be played first waits in self.toplay."""
        shutil.rmtree(os.path.join(self.dir, "media"), ignore_errors=True)
        self.setup["media"], self.toplay, self.tried, self.pieces = {}, [], {}, self.stage.pieces()
        for p in self.pieces:
            got = self.stage.media(p["id"], self.media_file(p["id"]))
            if got is None:
                self.toplay.append({"version": p["id"], "values": {}})
            else:
                self.keep_media(p, got["raw"], got["ending"], got.get("about") or "")

    def keep_media(self, piece, raw, ending, about=""):
        """A recording or picture, in the size a page can hold, with a line on what it is."""
        name, size = piece["id"] + ending, None
        if ending == ".wav":
            about, (raw, less) = waves.words_of(raw), waves.lighter(raw)
            about = ", ".join(x for x in (about, less) if x)
        else:
            size = waves.picture_size(raw)
        put(self.media_file(name), raw)
        if size and len(raw) > MOST_PICTURE:
            name = os.path.basename(E.smaller(self.media_file(name)))
        self.setup["media"][piece["id"]] = dict({"file": name, "about": about}, **({"size": list(size)} if size else {}))
        if self.setup.get("sheet"):
            self.setup["media"][piece["id"]].update(asset=piece["asset"], label=piece["label"])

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
            nothing = "data:audio/wav;base64," + base64.b64encode(waves.wave_file(array.array("h", [0] * 800), 1, 8000)).decode("ascii")
            out = {id_: out.get(id_, nothing) for id_ in S.media_names(self.setup)}
        for id_, path, whole, address in self.kept_media(inside):
            out[id_] = address if not whole else data_of(path)
        return out

    def on_record(self, m):
        """These values of a MetaSound have no recording yet: play it with them. Only the latest ones count."""
        self.toplay = [x for x in self.toplay if "key" not in x]
        if self.remote:
            return  # it comes from their editor once they have these values on screen
        self.toplay.append({"version": str(m.get("of")), "values": m.get("values") or {}, "key": str(m.get("key"))})

    def play_tick(self):
        """Plays what has to be recorded, one after the other."""
        if self.recorder:
            self.recorder.tick()
            if self.recorder.done:
                r, x, self.recorder = self.recorder, self.playing, None
                self.played(x, r.raw)
            return
        x = self.playing = self.toplay.pop(0)
        piece = next((p for p in self.pieces if p["id"] == x["version"]), None)
        if not piece:
            return
        values = S.values_from(self.setup, x["values"])[0] if x.get("key") else {}
        self.recorder = self.stage.record(piece["id"], values, os.path.join(self.dir, "recordings"), self.setup.get("longest") or waves.LONGEST)
        self.say_to_page({"is": "status", "text": "Playing %s once to record it" % piece["label"], "kind": "on"})

    def played(self, x, raw):
        if not x.get("key"):
            self.keep_media(next(p for p in self.pieces if p["id"] == x["version"]), raw, ".wav")
            if not self.toplay:
                self.save()
                LIVE.changed(self)
                self.reload = True
            return
        raw = waves.lighter(raw)[0]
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
        """What came from outside the level finds its place, and says what it is."""
        s, got = self.setup, self.stage.settle(self.fresh)
        s.pop("new", None)
        for id_, x in got.pop("compare", {}).items():
            S.asset_of(s, id_).update(x)
        s.update(got)
        if s.get("type"):  # the studio's own word for it comes first
            s["about"] = ". ".join(x.rstrip(".") for x in (s["type"].get("about") or s["type"]["name"], got.get("about")) if x)[:200]

    def know(self):
        if not self.absent:
            self.stage.know(self.setup)

    def close(self):
        self.stop_catch()
        if self.recorder:
            quiet(self.recorder.stop)
            self.recorder = None
        quiet(self.guard, True)
        self.stage.close()
        for name in PASSING:  # they are drawn again the next time, and a studio has hundreds of reviews
            for file in glob.glob(os.path.join(glob.escape(os.path.join(self.dir, name)), "**", "*"), recursive=True):
                if os.path.isfile(file):  # the folders stay: the engine may still be writing its last picture into one
                    quiet(os.remove, file)

    def guard(self, last=False):
        """Values that are being tried may never slip into the project with somebody's save."""
        for x in self.stage.guard(last):
            name, asset = x["asset"].rsplit("/", 1)[-1], x["asset"]
            lines = ["%s: %s, was %s" % (S.short(n), S.shown(now), S.shown(was)) for n, (was, now) in x["values"].items()]
            if x["is"] == "open":
                self.tell("%s has changes that nobody saved. If you save it now, what you are trying goes into it too (%s). You will be asked about that." % (name, "; ".join(lines[:3])), 15000)
            else:
                E.ask("Review", "%s was saved while this review tries values in it, so these are in its file now:\n\n%s\n\nPut back what was there and save it again? Your review keeps the values." % (name, "\n".join(lines[:12])), lambda yes, a=asset, n=name: self.guarded(a, n, yes))

    def guarded(self, asset, name, yes):
        if not yes:
            self.stage.leave_in(asset)
            return self.tell("They stay in %s." % name)
        if self.stage.take_out(asset):
            self.tell("%s is as it was, and saved." % name)
        else:
            self.tell("%s is as it was, but it could not be saved now: save it yourself." % name, 15000)

    def save(self):
        write(os.path.join(self.dir, "setup.json"), json.dumps(self.setup, indent=1))
        about = dict(self.pictures(), live=True, absent=self.absent, show=self.new or self.stays(), place=self.place(), me=LIVE.me(), reviewing=self.reviewing, store=self.setup.get("team"), off=studio.settings().get("off"), pin=self.pin, ways=(quiet(self.stage.ways) or []) if self.in_level and not self.remote else [], way=self.way, stands=self.setup["source"] in self.stage.STANDS and not self.remote, even=self.setup["source"] in self.stage.STANDS and bool(self.stage.even) and not self.remote, fps=self.setup["fps"], textures=E.textures, earlier=self.setup["source"] in EARLIER and bool(quiet(E.control)),
                     opens=E.opens and self.setup["source"] == "data" and not self.absent, differs=E.compares and self.setup["source"] in DIFFERS and not self.absent and not self.setup.get("sheet") and bool(quiet(E.control)))
        if self.flat:
            about["media"] = self.media(inside=False)
        logic = self.graphs_for_page()
        if logic:
            about["graphs"] = logic
        if self.laid:
            about["layout"] = self.laid
        if self.host:
            about.update(host=self.host, remote=self.remote, store="%s-with-%s" % (self.setup["review"], S.slug(self.host, 24)))
        write(self.page_file(), into(S.page(self.setup, about)))

    def place(self):
        """The camera and the frame that the person is on, for a page that is made again while they look."""
        m = self.now
        if self.on_graph:
            return {"screen": self.on_graph}
        if not m or not self.in_level:
            return None
        cams = m.get("cameras") or []
        return dict({"screen": cams[0] if len(cams) == 1 else "all"}, **({} if m.get("playing") or self.setup["frames"] < 2 else {"t": (self.frame(m) + 0.5) / self.setup["fps"]}))

    def stays(self):
        """With kept looks beside it, the page opens on the one of now: the kit itself would open on the second one there is."""
        if self.absent or self.game or not looks(self.setup):
            return None
        return (self.now or {}).get("option") or S.asset_of(self.setup, "")["id"] or "today"

    def again(self):
        """The page anew, after something about the review as a whole changed."""
        self.save()

    def page_file(self):
        return os.path.join(self.dir, "review.html")

    def pictures(self):
        shots, versions = {}, []
        for x in self.setup["shots"]:
            versions.append(dict({"id": x["id"]}, **({"kept": True, "of": x.get("of") or "", "frames": x["frames"]} if x.get("kept") else {}), **({"reference": True} if x.get("reference") else {})))
            shots.update({key.replace("-%03d" % f, "-%s-%03d" % (x["id"], f)): "%s/%s" % (x["id"], name) for key, name in x["files"].items() for f in [int(key.rsplit("-", 1)[1])]})
        return {"shots": shots, "versions": versions}

    def page_for(self, guest, host):
        """This review for a guest in a web browser, who has only the pictures."""
        return S.page(self.setup, dict(self.pictures(), media=self.media() if self.flat else None, graphs=self.graphs_for_page(False), layout=self.laid, live=True, web=True, remote=True, host=host, me=guest, store="%s-with-%s" % (self.setup["review"], S.slug(host, 24))))

    @staticmethod
    def found_values(found):
        """The values that the engine found, without the ones a page can't use."""
        out = []
        for v in found:
            try:
                out.append(S.clean_value(v))
            except S.Problem as p:
                E.log(str(p))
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
                s["values"] = self.found_values(catch.values())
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
                "summary": summary or "Caught in the game%s." % (", %d players" % catch.players if catch.players else "")}
        to = os.path.join(self.dir, shot["id"])
        shutil.rmtree(to, ignore_errors=True)
        os.makedirs(self.dir, exist_ok=True)
        shutil.move(catch.folder, to)
        s["shots"].append(shot)
        self.new = shot["id"]
        self.know()

    def on_catch(self, m):
        game, w = E.game(), getattr(self, "waiting", None)
        if w and w.get("moment"):
            return w["moment"].go()
        if game["warn"]:
            self.tell(game["warn"], 12000)
        if not game["running"]:
            E.start_game()  # with the players and server the person has set
        values, _ = S.values_from(self.setup, m.get("values") or {})
        self.on_keep(m)
        self.stage.try_values(values)
        self.waiting = {"values": values, "label": str(m.get("label") or "")[:60] or None, "since": time.monotonic()}
        if self.setup.get("moment"):
            self.waiting["moment"] = Moment(self.setup["moment"], bool(game["running"]), self.say_to_page)
            return
        self.say_to_page({"is": "caught", "text": "Fire when you're ready: the next shot is caught", "kind": "on"})

    def catch_tick(self):
        w = getattr(self, "waiting", None)
        if w and not self.catcher:
            soon = w.get("moment")
            if E.game()["running"] and (not soon or soon.due()):
                self.catcher = E.catch(self.setup["asset"], os.path.join(self.dir, "new-shot"), soon.frames if soon else max(30, self.setup["frames"]), self.setup["fps"], LIVE_SIZE, w["values"], {v["name"]: v["kind"] for v in self.setup["values"]}, bool(soon))
            elif E.game()["running"]:
                w["since"] = time.monotonic()
            elif time.monotonic() - w["since"] > 90:
                self.stop_catch()
                self.say_to_page({"is": "caught", "text": "The game did not start", "kind": "bad"})
        if not self.catcher:
            return
        if not E.game()["running"]:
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
            self.stage.restore()
            self.save()
            LIVE.changed(self)
            self.reload = True

    def stop_catch(self):
        if self.catcher:
            self.catcher.forget()
        if getattr(self, "waiting", None):
            self.stage.restore()
        self.catcher = self.waiting = None

    def game_over(self):
        """The game is about to end, for whatever reason."""
        if self.catcher:
            self.stop_catch()
            self.say_to_page({"is": "caught", "text": "The game was stopped before a shot", "kind": "bad"})
        if self.setup["source"] == "data":
            self.ended = time.monotonic()

    # ---------- messages ----------
    def got(self, m):
        do = getattr(self, "on_" + m["is"], None)
        if not do:
            return
        self.careful(m["is"], do, m)

    def careful(self, what, do, *args):
        try:
            do(*args)
        except S.Problem as p:
            self.tell(str(p))
        except Exception as error:  # the editor must go on, and the person should hear what happened
            E.log(f"{what}: {error}", True)
            self.tell("%s could not do that: %s" % (E.name, error))

    def ask(self, text, then):
        """Before something goes into the project. then(): what a yes does."""
        E.ask("Apply", text, lambda yes: yes and self.careful("apply", then))

    def tell(self, text, ms=7000):
        self.say_to_page({"is": "say", "text": text, "ms": ms})

    def on_hello(self, m):
        self.beat, self.pin = 0.0, False
        text = ("From the project" if not self.remote else "From %s's project" % self.host) if self.flat else "Shots from the game" if self.game else "Drawn by %s" % E.name if self.setup["source"] == "screen" and not self.remote else "Pictures from %s's %s" % (self.host, E.name) if self.remote else "The game has these values at once" if self.setup["source"] == "data" else "Live in the viewport"
        self.say_to_page({"is": "ready", "text": "%s. Nothing in your project has changed" % text})
        self.say_dirty(self.dirty, True)
        LIVE.page_up(self)
        self.live_people()
        self.team_up()
        E.log("the page is up (%s)" % str(m.get("agent"))[:200])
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
        if s["source"] == "data":
            more = len(s["values"]) - n
            return "%s Play while you change them: the game has them at once.%s" % ("%s has %d values here." % (s["name"], n) if n else "Unreal showed no values of it. Add them under Set up.".replace("Unreal", E.name), " %d more are under Set up." % more if more else "")
        if s["source"] == "level":
            return "Look through its cameras, and leave notes on what you see. Set up adds the view you have now."
        if s["source"] == "screen":
            return "Choose a size of screen under View from. %sWhat the game fills in while it runs isn't here." % ("Its animations and texts are under Tweak. " if s.get("animations") else "Its texts and values are under Tweak. " if n else "")
        if s["source"] in ("animation", "model"):
            return "%s%s Add or move cameras under Set up." % (s["name"], ": %s." % s["about"] if s.get("about") else " is here.")
        if s["source"] == "sequence":
            return "%s is here, on its own frames. Add or move cameras under Set up." % s["name"]
        more = len(s["values"]) - n
        found = "%s has %d values you can try%s." % (s["name"], n, ", and %d more under Set up" % more if more else "") if n else "%s showed no values of this %s." % (E.name, {"material": "material", "sound": "sound"}.get(s["source"], "effect"))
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
        if self.run:  # taking the pictures of a page: the viewport is busy
            self.now = m
            return
        self.want, self.shots = m, []

    def on_back(self, m):
        """A camera was pressed: whoever flew away from it in the viewport is back there, also where it is the same one."""
        if self.in_level and not self.remote and self.now:
            self.back = True
            self.want = self.want or self.now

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
        if kind == "heard" and self.flat and waves.wave_info(data):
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
            if self.flat:  # a sound or a texture is in the page itself
                self.save()
                self.reload = True
            self.say_to_page({"is": "arrived", "src": rest})

    def sent_by(self, name, doc):
        """A guest pressed Send: their feedback is as good as one sent here."""
        if not isinstance(doc, dict):
            return
        file = "%s-r%s-%s.feedback.json" % (self.setup["review"], self.setup["round"], S.slug(name, 24))
        to = free_name(os.path.join(results_folder(), file))
        write(to, json.dumps(dict(doc, reviewer=name), indent=1, ensure_ascii=False))
        self.tell("%s sent feedback. It's in the project's ReviewKit folder as %s" % (name, os.path.basename(to)), 9000)

    def look_again(self):
        """Is the effect still the one the pictures were taken of? Someone may work on it while it is under review."""
        self.marked = time.monotonic()
        self.team_look()
        if self.host:  # got the latest, or changed your own: from here on it plays in your viewport, or in theirs
            if LIVE.visiting and LIVE.last and not self.game and LIVE.same(self.setup) == self.remote:
                LIVE.visit(self)
            return
        if self.flat and not self.remote and not self.absent:
            mark, was = quiet(mark_here, self.setup), self.mark
            self.mark = mark or self.mark
            if mark and was and mark != was and not self.recorder and not self.toplay:
                self.changed_outside()
            return
        if not self.in_level:
            return
        mark = quiet(mark_here, self.setup)
        if not mark:
            self.have = {}  # not saved, so it may change at any moment without a sign: guests get new pictures
        if mark != self.mark:
            was, first, self.mark, self.have, self.seen_once = self.mark, not self.seen_once, mark, {}, True
            if was and not mark and self.setup["source"] != "data":
                self.tell("%s has changes that nobody saved. New picture shows them." % self.setup["name"])
            if not first and self.values_again():
                return
            self.say_to_page({"is": "forget"})
            LIVE.other_effect(self)
            if self.item:
                self.say_to_page(self.team_words())
        self.seen_once = True
        self.say_dirty(not mark)

    def say_dirty(self, on, again=False):
        """With changes that nobody saved there is no telling when it is another one: New picture is there for that."""
        if again or on != self.dirty:
            self.dirty = on
            self.say_to_page({"is": "dirty", "on": on})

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
        cams = [dict(c) for c in s["cameras"]] + ([] if self.game or s["source"] == "screen" else [dict(c, on=False) for c in E.cameras() if c["actor"] not in known])
        values = [dict(v, shown=S.shown(v["value"])) for v in s["values"]]
        hint = E.hint(s["source"]) + "For a value in another asset, add it like %s." % E.example
        self.say_to_page({"is": "settings", "source": s["source"], "flat": self.flat, "longest": s.get("longest") or waves.LONGEST if self.flat else None, "frames": s["frames"], "fps": s["fps"], "path": s["path"], "cameras": cams, "values": values, "hint": hint, "kept": [{"id": x["id"], "label": x["label"], "summary": x["summary"], "pictures": len(x["files"])} for x in looks(s)]})

    def on_setup(self, m):
        for c in m.get("cameras") or []:
            if c.pop("viewport", None):
                c["view"] = E.view()
        flew = self.setup.get("path")
        new = S.clean_setup(self.setup, m, self.stage.read)
        for c in new["cameras"]:
            if c.get("screen"):
                c["from"] = self.stage.size_words(*c["screen"])
        if new["path"] and not flew and all(c.get("from") == S.PLACED for c in new["cameras"]):
            self.stage.know(new)
            new["cameras"] = self.stage.usual()  # they were placed for something standing still
        if self.flat and m.get("longest"):
            again = new.get("longest") != m["longest"]
            new["longest"] = max(0.5, min(120.0, S.number(m["longest"], waves.LONGEST)))
        self.setup = new
        if isinstance(m.get("kept"), list):
            self.let_go(m["kept"])
        self.know()
        if self.flat and m.get("longest") and again:  # a sound without an end is recorded for longer, or not as long
            self.get_media()
        self.want, self.shots = None, []
        self.on_keep(m)
        self.save()
        self.have = {}
        LIVE.changed(self)
        self.reload = True

    # ---------- notes that know their spot in the level ----------
    PLACES = ("level", "sequence", "effect")

    def on_spot(self, m):
        """Note from here: where the person stands in the viewport becomes one more camera, with its picture to note on."""
        if self.remote or not self.in_level or self.setup["source"] not in self.PLACES:
            return
        if E.game()["running"]:
            raise S.Problem("Stop the game first")
        view, s = E.view(), self.setup
        close = lambda c: c.get("view") and not c.get("actor") and all(abs(a - b) < 0.5 for k in ("at", "turn") for a, b in zip(c["view"][k], view[k]))
        cam = next((c for c in S.cameras_on(s) if close(c)), None)
        if not cam:
            if len(S.cameras_on(s)) >= S.MOST_CAMERAS:
                raise S.Problem("There are %d places in this review already. Hand over what you have first." % S.MOST_CAMERAS)
            name, n = LIVE.me()[:18], 1
            letters = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "place-%02x" % (sum(map(ord, name)) % 256)  # the page calls it by its id, which has plain letters only
            while any(c["id"] == "%s-%d" % (letters, n) for c in s["cameras"]):
                n += 1
            cam = {"id": "%s-%d" % (letters, n), "name": "%s %d" % (name, n), "from": "where %s stood" % LIVE.me()[:40], "on": True, "view": view, "spot": True}
            if self.standing(self.at_camera):
                cam["stand"] = self.standing(self.at_camera)
            s["cameras"].append(cam)
        self.on_keep(m)
        self.know()
        self.want, self.shots = None, []
        self.now = dict(self.now or {"values": {}, "frame": 0}, cameras=[cam["id"]], playing=False)
        self.pin, self.reload = True, True
        LIVE.changed(self)
        self.save()

    MOST_PLACES = 5

    def on_place(self, m):
        """See it here too: the same thing where the person is, in the light there, from the same side and distance as the camera they had."""
        s = self.setup
        if self.remote or not self.in_level or s["source"] not in self.stage.STANDS:
            return
        if E.game()["running"]:
            raise S.Problem("Stop the game first")
        cam = next((c for c in S.cameras_on(s) if c["id"] == m.get("camera")), S.cameras_on(s)[0])
        was = cam.get("stand") or {"at": s["at"], "turn": s["turn"]}
        view = self.stage.view_of(cam["id"]) or cam["view"]
        far = sum((a - b) ** 2 for a, b in zip(view["at"], was["at"])) ** 0.5
        got = E.bring_here(dict(s, at=was["at"], turn=was["turn"], far=far, cameras=[dict(cam, view=view)]))
        others = [c["stand"] for c in S.cameras_on(s) if c.get("stand")]
        if len({str(x) for x in others}) >= self.MOST_PLACES or len(S.cameras_on(s)) >= S.MOST_CAMERAS:
            raise S.Problem("It stands in %d places already. Take one out under Set up first." % (self.MOST_PLACES + 1))
        base, n = re.sub(r"-place-\d+$", "", cam["id"]), 2
        while any(c["id"] == "%s-place-%d" % (base[:48], n) for c in s["cameras"]):
            n += 1
        new = {"id": "%s-place-%d" % (base[:48], n), "name": "%s place %d" % (re.sub(r" place \d+$", "", cam["name"])[:14], n), "from": "where %s put it" % LIVE.me()[:40], "on": True,
               "view": got["cameras"][0]["view"], "stand": {"at": got["at"], "turn": got["turn"]}, "spot": True}
        s["cameras"].append(new)
        self.on_keep(m)
        self.know()
        self.want, self.shots = None, []
        self.now = dict(self.now or {"values": {}, "frame": 0}, cameras=[new["id"]], playing=False)
        self.reload = True
        LIVE.changed(self)
        self.save()

    def on_even(self, m):
        """In even light: the same thing under a few skies that are alike on every computer, each one more camera."""
        s = self.setup
        if self.remote or not self.in_level or s["source"] not in self.stage.STANDS or not self.stage.even:
            return
        if E.game()["running"]:
            raise S.Problem("Stop the game first")
        new = [c for c in S.cameras_on(s) if (c.get("stand") or {}).get("light")]
        if not new:
            plain = [c for c in S.cameras_on(s) if not (c.get("stand") or {}).get("light")]
            cam = next((c for c in plain if c["id"] == m.get("camera")), plain[0])
            new = self.stage.even(self.stage.view_of(cam["id"]) or cam["view"], cam.get("stand") or {"at": s["at"], "turn": s["turn"]})
            if len(S.cameras_on(s)) + len(new) > S.MOST_CAMERAS:
                raise S.Problem("There are %d cameras in this review already. Take some out under Set up first." % len(S.cameras_on(s)))
            s["cameras"] = [c for c in s["cameras"] if not (c.get("stand") or {}).get("light")]  # ones that somebody took out
            taken = {c["id"] for c in s["cameras"]}
            new = [dict(c, id=next(x for x in [c["id"]] + ["%s-%d" % (c["id"], n) for n in range(2, 99)] if x not in taken)) for c in new]
            s["cameras"] += [dict(c, **{"from": "even light", "on": True, "spot": True}) for c in new]
        self.on_keep(m)
        self.know()
        self.want, self.shots = None, []
        self.now = dict(self.now or {"values": {}, "frame": 0}, cameras=[new[0]["id"]], playing=False)
        self.reload = True
        LIVE.changed(self)
        self.save()

    def on_under(self, m):
        """Show it in the level: the viewport goes to where the note was made, and what is under it is selected."""
        view = self.stage.view_of(str(m.get("camera"))) if self.in_level and not self.remote else None
        spot = m.get("at") if isinstance(m.get("at"), list) and len(m["at"]) == 2 else None
        if not view or not spot:
            raise S.Problem("This note is on no single place of the level: it was made with all cameras in sight" if m.get("camera") == "all" else "The place of this note isn't in this review any more")
        if E.game()["running"]:
            raise S.Problem("Stop the game first")
        got = quiet(E.under, view, S.number(spot[0], 0.5), S.number(spot[1], 0.5), LIVE_SIZE[0] / float(LIVE_SIZE[1]))
        self.stage.look(None)  # the person can walk on from there
        E.go_to(got["id"] if got else None, view)
        self.tell("%s is selected, and you stand where the note was made" % got["name"] if got else "You stand where the note was made. Nothing solid is under it")

    def on_keep(self, m):
        if isinstance(m.get("doc"), dict):
            write(os.path.join(self.dir, "kept.feedback.json"), json.dumps(m["doc"], ensure_ascii=False))

    def on_restore(self, m):
        doc = read_json(os.path.join(self.dir, "kept.feedback.json"))
        if doc and S.number(doc.get("round"), 1) == self.setup["round"]:  # what was said about another round is in the page's history
            self.say_to_page({"is": "open", "doc": doc, "name": "the editor"})

    def on_save(self, m):
        out = free_name(os.path.join(results_folder(), safe_name(m.get("name"))))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "wb") as f:
            f.write(base64.b64decode(m.get("data") or ""))
        self.tell("Saved in the project's ReviewKit folder as %s" % os.path.basename(out))

    def on_sent(self, m):
        doc = m.get("doc") or {}
        if self.reviewing and self.item:
            self.on_keep(m)
            return self.answer(doc, bool(m.get("all")))
        who = "-" + S.slug(doc["reviewer"], 24) if doc.get("reviewer") else ""
        name = os.path.basename(free_name(os.path.join(results_folder(), "%s-r%s%s.feedback.json" % (self.setup["review"], self.setup["round"], who))))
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
        it, kept = S.asset_of(self.setup, self.version_of(pick.get("from") or pick["id"])), next((x for x in looks(self.setup) if x["id"] == pick["id"]), None)
        self.stage.turn_to(it["id"])
        today = {v["name"]: (self.stage.now(v["name"], v["value"]) if not S.effect_name(v["name"]) else it["values"].get(v["name"], v["value"])) for v in S.values_on(self.setup)}
        changed = {n: v for n, v in values.items() if not S.same(n, v, today.get(n))}
        if not changed:
            raise S.Problem(("%s is a picture of how it was, and its values are the same as today. To get that look back, take the earlier file from your source control." if kept else "%s is your pick. Its values are as they are in the project, so there is nothing to write. Send tells the others." if S.compared(self.setup) else "%s has the same values as today, so there is nothing to change.") % pick.get("label"))
        lines = ["%s: %s, was %s" % (S.short(n), S.shown(v), S.shown(today[n])) for n, v in changed.items()]
        text = "Put the values of %s into the project?\n\n%s\n\nIt is one undo step. Nothing is saved until you save.%s" % (pick.get("label"), "\n".join(lines), " Only its values: anything else that changed since stays as it is now." if kept else "")
        self.ask(text, lambda: self.put_in(pick, it, changed))

    def put_in(self, pick, it, changed):
        got = self.stage.write(it["id"] or None, changed, "Apply review: %s" % self.setup["name"])
        left = got["left"]
        for v in self.setup["values"]:
            if v["name"] in changed and v["name"] not in left:
                if it["id"] and S.effect_name(v["name"]):
                    it["values"][v["name"]] = changed[v["name"]]
                if it["asset"] == self.setup["asset"] or not S.effect_name(v["name"]):
                    v["value"] = changed[v["name"]]
        if left:
            todo = "; ".join("%s = %s" % (S.short(n), S.shown(changed[n])) for n in left)
            self.tell("%sLeft for you: set %s %s %s.%s" % ("The rest is in. " if len(left) < len(changed) else "", todo, got["where"], it["label"], got["how"]), 20000)
        else:
            self.tell("%s is in the project, as one undo step. Save when you're happy with it." % pick.get("label"), 9000)
        if len(left) < len(changed):
            if it.get("moments") or self.setup.get("moments"):  # its marks on the timeline are somewhere else now
                quiet(self.settle)
                self.save()
                LIVE.changed(self)
                self.reload, self.note = True, "%s is in the project, as one undo step. Save when you're happy with it." % pick.get("label")
            write(os.path.join(self.dir, "setup.json"), json.dumps(self.setup, indent=1))

    # ---------- a page for people without the engine ----------
    def on_share(self, m):
        studio.refuse("web", "Saving a web page")
        versions = [v for v in m.get("versions") or [] if v.get("id")]
        if self.game:
            return self.share_shots(versions)
        if self.flat:
            return self.share_flat(versions, m.get("sounds") or {})
        kept = {x["id"] for x in looks(self.setup)}
        jobs = self.jobs_for([dict(v, **{"from": self.version_of(v.get("from") or v["id"])}) for v in versions if v["id"] not in kept])
        if len(jobs) > MOST_PICTURES:
            raise S.Problem("That is %d pictures. Take out some cameras, versions or frames first; %d is the most." % (len(jobs), MOST_PICTURES))
        room = os.path.join(self.dir, "page")
        shutil.rmtree(room, ignore_errors=True)
        if self.way:
            self.show_as(None)
        self.run = {"jobs": jobs, "at": 0, "versions": versions, "room": room, "files": {}, "size": PAGE_SIZE, "end": lambda r: self.write_page(self.kept_files(versions))}
        self.shots, self.want = [], None
        self.progress()

    def on_stop(self, m):
        self.run, self.job = None, None

    def progress(self, **more):
        r = self.run
        self.say_to_page(dict({"is": "capture", "text": "Picture %d of %d" % (min(r["at"] + 1, len(r["jobs"])), len(r["jobs"])), "part": r["at"] / float(len(r["jobs"]) or 1)}, **more))

    def share_shots(self, versions):
        self.run = {"files": self.kept_files(self.setup["shots"]), "versions": [v for v in versions if any(v["id"] == x["id"] for x in self.setup["shots"])], "room": None}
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

    def write_page(self, more=None):
        """more: pictures that were there already, by their place in the page."""
        r, s = self.run, self.setup
        self.run = None
        pictures, shots = {}, {}
        for key, path in dict(r["files"], **(more or {})).items():
            with open(path, "rb") as f:
                raw = f.read()
            name = "p%08x" % hash_of(raw)
            if name not in pictures:
                pictures[name] = "data:image/%s;base64,%s" % ("jpeg" if raw[:2] == b"\xff\xd8" else "png", base64.b64encode(raw).decode("ascii"))
            shots[key] = name
        specs, _ = S.tokens_of(s)
        pick = lambda v: v.get("base" if self.game else "tokens") or {}
        options = [{"id": v["id"], "label": v.get("label") or v["id"], "summary": v.get("summary") or "", "tokens": {k: t for k, t in pick(v).items() if k in specs}} for v in r["versions"]]
        html = S.page(s, {"live": False, "graphs": self.graphs_for_page(False), "layout": self.laid, "shots": shots, "pictures": pictures, "versions": [x for x in self.pictures()["versions"] if any(x["id"] == v["id"] for v in r["versions"])] + [{"id": v["id"]} for v in r["versions"] if v["id"] not in {x["id"] for x in s["shots"]}]}, options)
        if r["room"]:
            shutil.rmtree(r["room"], ignore_errors=True)
        self.write_out(html)

    def write_out(self, html):
        s = self.setup
        out = free_name(os.path.join(results_folder(), "%s-r%s.html" % (s["review"], s["round"])))
        write(out, html)
        self.say_to_page({"is": "capture", "done": True, "text": "Saved %s in the project's ReviewKit folder, %.1f MB. It opens in any browser, and nothing was sent anywhere." % (os.path.basename(out), len(html) / 1048576.0)})
        quiet(E.show, file_url(results_folder()))

    # ---------- every editor tick ----------
    def tick(self):
        now = time.monotonic()
        if now - self.beat > 2.0:
            self.beat = now
            self.say_to_page({"is": "beat"})
        if now - self.watched > 0.5:
            self.watched = now
            quiet(self.guard)
        if now - self.marked > max(SAME_EVERY, 50 * self.looking):
            self.look_again()
            self.looking = time.monotonic() - now  # what uses hundreds of other assets takes a while, so it's asked less often
        try:
            self.asked_earlier()
            if self.game:
                self.catch_tick()
            elif self.flat:
                if self.want:  # the page plays the sound or shows the texture itself, and this is what goes with it
                    m, self.want = self.want, None
                    self.stage.try_values(S.values_from(self.setup, m.get("values") or {})[0])
                    self.waiting_for()
                elif self.recorder or self.toplay:
                    self.play_tick()
            elif self.remote:
                pass
            elif self.job:
                self.job_tick(now)
            elif self.late and not self.run and self.viewport_again():
                pass
            elif self.run:
                self.run_tick(now)
            elif self.want is None and self.ended and self.now and now - self.ended > 1.0 and not E.game()["running"]:  # what had to wait for the game to end
                self.ended, self.want = 0.0, self.now
            elif self.want:
                m, self.want = self.want, None
                self.now = m
                self.show(m)
            elif self.now and now - self.put_on > (0.05 if self.stage.soon else 1.0) and self.stage.again():
                self.put_on, self.want = now, self.now
            elif self.counting:
                self.count_tick()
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
            E.log(str(error), True)
            self.fail("%s stopped at this picture: %s" % (E.name, error))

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
        self.put(m, cams[0] if len(cams) == 1 else self.at_camera)
        self.hear(m)
        self.waiting_for()
        self.tell_counts(m)
        if len(cams) == 1:  # all of them at once: the viewport stays where it is, the page shows the pictures
            if self.back:
                self.back = False
                self.stage.look(None)
            self.stage.look(cams[0], again=bool(m.get("again")))

    def hear(self, m):
        """While it plays with its sound on, what sounds between the last frame and this one is heard."""
        frame, was = self.frame(m), self.heard_to
        self.heard_to = frame if m.get("playing") and m.get("sound") and self.setup.get("sounds") else None
        if self.heard_to is not None:
            before = frame - 1 if was is None or frame - was > 30 else -1 if frame < was else was  # it starts here, or jumped; or it begins again
            quiet(self.stage.passes, before, frame, S.values_from(self.setup, m.get("values") or {})[0])

    def put(self, x, camera=None):
        values, flight = S.values_from(self.setup, x.get("values") or {})
        if self.setup["source"] in self.stage.STANDS:  # some cameras look at it in another place of the level
            self.at_camera = x.get("camera") or camera
            self.stage.stand(self.standing(self.at_camera))
        self.stage.go(self.frame(x), values, flight, x.get("of"))

    def standing(self, camera_id):
        return next((c.get("stand") for c in self.setup["cameras"] if c["id"] == camera_id), None)

    def waiting_for(self):
        why = self.stage.waits()
        if why != self.why:
            self.why = why
            self.say_to_page({"is": "status", "text": why or ("The game has these values" if self.setup["source"] == "data" else ""), "kind": "" if why else "on"})

    def frame(self, m):
        return max(0, min(self.setup["frames"] - 1, int(S.number(m.get("frame")))))

    def start(self, x, size, now, file=None):
        self.put(x)
        self.n += 1
        self.job = {"x": x, "size": size, "file": file or os.path.join(self.dir, "shots", "%06d.png" % self.n), "ticks": 0, "asked": False, "since": now}

    def job_tick(self, now):
        j = self.job
        if self.stage.again():
            if now - self.put_on > (0.05 if self.stage.soon else 1.0):
                self.put_on = now
                self.put(j["x"])
                self.waiting_for()
                j.update(ticks=0, since=now)
            return
        j["ticks"] += 1
        if j["ticks"] < SETTLE:
            return
        if self.plain:
            return self.take_plain(j)
        if not j["asked"]:
            j["asked"] = True
            self.stage.picture(j["x"]["camera"], j["file"], j["size"])
            return
        there = os.path.exists(j["file"]) and os.path.getsize(j["file"]) > 0
        if self.stage.drawn() and there:
            self.job = None
            self.took(j)
        elif now - j["since"] > WAIT:  # no viewport open, the editor is minimized, or the engine still makes what it draws with
            self.plain, self.late = True, j["file"]
            self.take_plain(j)

    def viewport_again(self):
        """The picture that the viewport owed is there: it takes them again. One that is always late is left alone after a few times."""
        if not (self.stage.drawn() and os.path.exists(self.late) and os.path.getsize(self.late) > 0):
            return False
        quiet(os.remove, self.late)
        self.late, self.returns = None, self.returns + 1
        if self.returns < RETURNS:
            self.plain, self.have = False, {}  # two kinds of camera are never beside each other
            self.say_to_page({"is": "forget"})
        self.want = dict(self.want or self.now, again=True) if self.want or self.now else None  # it moved the viewport's camera
        return True

    def take_plain(self, j):
        j["file"] = j["file"][:-4] + "-own.png"  # the viewport may still write its own, whenever it comes to it
        if quiet(self.stage.plain_picture, j["x"]["camera"], j["file"], j["size"]) is None and not (os.path.exists(j["file"]) and os.path.getsize(j["file"]) > 0):
            raise S.Problem("%s took no picture. Is a level viewport open, and is the editor not minimized?" % E.name)
        self.job = None
        self.took(j)

    def took(self, j):
        x = j["x"]
        if self.run and "key" in x:  # without one it was on its way for the page when the run began
            self.run["files"][x["key"]] = E.smaller(j["file"])
            self.run["at"] += 1
            if self.run["at"] % 5 == 0:
                self.progress()
            return
        self.have[self.key(x)] = j["file"]
        if x.get("option"):
            self.saw[(str(x["option"]), str(x.get("camera")), self.frame(x))] = j["file"]
        if x.get("to"):
            self.give(x)
        else:
            self.say_to_page({"is": "shot", "option": x["option"], "vals": x["vals"], "camera": x["camera"], "frame": x["frame"], "src": "shots/" + os.path.basename(j["file"])})
        self.tidy()
        if not self.shots and not any(LIVE.asked.values()) and (self.want or self.now):  # they may have moved on while it was taken
            self.want = dict(self.want or self.now, again=True)  # taking a picture moves the viewport's camera: give the person theirs back

    def tidy(self):
        for f in sorted(glob.glob(os.path.join(self.dir, "shots", "*")))[:-KEEP_SHOTS]:
            quiet(os.remove, f)

    def run_tick(self, now):
        r = self.run
        if r["at"] >= len(r["jobs"]):
            r["end"](r)
            self.run = None
            return
        v, f, c = r["jobs"][r["at"]]
        key = "%s-%s-%03d" % (c["id"], v["id"], f)
        r.setdefault("keys", []).append(key)
        self.start({"of": v.get("from") or v["id"], "values": v.get("tokens"), "frame": f, "camera": c["id"], "key": key}, r["size"], now, os.path.join(r["room"], key + ".png"))


def data_of(path):
    with open(path, "rb") as f:
        return "data:%s;base64,%s" % ({"wav": "audio/wav", "png": "image/png", "jpg": "image/jpeg"}[path.rsplit(".", 1)[-1]], base64.b64encode(f.read()).decode("ascii"))


def light(png):
    """The picture for another computer: the JPEG where the engine can make one. The PNG stays, this page shows it."""
    return png[:-4] + ".jpg" if os.path.exists(png[:-4] + ".jpg") else E.smaller(png, keep=True)
