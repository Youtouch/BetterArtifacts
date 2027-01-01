# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""How something looks now, kept as pictures: a version that stays as it is while the work goes on. For before and after, and for
a colleague who doesn't have the asset yet, or not like this. It needs nothing of the engine but the pictures it takes anyway.

A kept look is one of the review's shots, like a shot from the game: { id: "kept-1", kept: True, label, summary, tokens, files,
frames, of, round }. of: which asset it was, with more than one in the review. round: it was sent along with that one."""
import base64
import json
import os
import shutil
import time

from . import earlier, setup as S
from .engine import ENGINE as E
from .files import put, quiet

MOST_KEPT = 24
EARLIER = ("effect", "animation", "model", "material", "screen", "sound", "picture")  # an asset with a file of its own
DIFFERS = EARLIER + ("data", "sequence")  # what the engine may have a window for, with the differences between two of them
MOST_PICTURES = 4000
MOST_BYTES = 12 << 20  # of one picture of a reference
KEPT_SIZE, SENT_SIZE = (1280, 720), (960, 540)


def looks(setup):
    return [x for x in setup["shots"] if x.get("kept")]


class Kept:
    """Part of Session."""

    @property
    def absent(self):
        """The asset isn't in this project: there are only the pictures that came with the review."""
        return bool(self.setup.get("absent"))

    def version_of(self, id_):
        """Which asset a version shows, also one that is kept, or was made from it."""
        x = next((x for x in looks(self.setup) if x["id"] == id_), None)
        return x.get("of") if x else id_

    def still(self, v):
        """A screen with no animation on: one picture says it all."""
        return self.setup["source"] == "screen" and not (v.get("tokens") or {}).get("animation")

    def jobs_for(self, versions):
        return [(v, f, c) for v in versions for f in range(1 if self.still(v) else self.setup["frames"]) for c in S.cameras_on(self.setup)]

    def on_look(self, m):
        """Keep this look. versions: the one on screen, with the values it has there."""
        versions = [v for v in m.get("versions") or [] if isinstance(v, dict) and v.get("id") and v["id"] not in {x["id"] for x in looks(self.setup)}]
        if not versions:
            raise S.Problem("This one is kept already. Choose another version to keep.")
        self.on_keep(m)
        self.keep_looks(versions, "Kept %s" % time.strftime("%H:%M"), m.get("sounds") or {}, KEPT_SIZE, lambda new: self.said_kept(new))

    # ---------- the one that source control has ----------
    then_ask = None             # what somebody wants to know from source control as soon as it has answered
    guest, asking = None, None  # an earlier file that stands where today's did, and what source control was asked

    def on_openit(self, m):
        E.open_it(self.setup["asset"])

    def on_earlier(self, m):
        """Earlier ones: what source control has of the asset on screen. With one of its ids: that one, as a kept look."""
        differ, id_ = bool(m.get("differ")), str(m.get("id") or "")
        if (not differ and id_ or not E.compares) and (self.flat and self.toplay or self.setup["source"] not in EARLIER or not self.can_keep()):
            self.free_to_keep()
            raise S.Problem("Nothing can be kept of this one now.")
        if self.setup["source"] not in DIFFERS or self.absent:
            raise S.Problem("There is no earlier one of this.")
        if self.asking and "aside" in self.asking.more:  # a question that the window asked by itself: this one is next
            self.then_ask = m
            return
        if self.asking:
            raise S.Problem("Your source control is still busy with the last question.")
        version = str(m.get("version") or "")
        it, of = E.control(), self.version_of(version)
        asset = S.asset_of(self.setup, of)["asset"]
        file, folder = quiet(E.file_of, self.carried.get(asset, asset)), E.project()["folder"]
        if not it:
            raise S.Problem("This project has no source control connected in %s." % E.name)
        if not file or not os.path.exists(file):
            raise S.Problem("%s was never saved, so there is no earlier one." % self.setup["name"])
        reach = quiet(it.reach) or []
        if not id_:
            self.asking = earlier.Asked(lambda: earlier.history(file, folder, it.name, reach), {"then": lambda got: self.say_earlier(got, version, it.name)})
            return self.tell("Asking %s" % it.name, 3000)
        there = E.earlier(*earlier.place(self.carried.get(asset, asset), id_))
        if not there:
            raise S.Problem("%s can't open an earlier one of these beside today's." % E.name)
        if differ:
            was = {k: str(m.get(k) or "")[:80] for k in ("name", "by", "when", "words")}
            self.asking = earlier.Asked(lambda: "" if os.path.exists(there[0]) else earlier.fetch(file, id_, there[0], folder, it.name, reach),
                                        {"then": lambda got: self.show_differences(got, there[1], asset, was, it.name)})
            return self.tell("Getting it from %s" % it.name, 6000)
        self.on_keep(m)
        label, words = str(m.get("label") or earlier.place("", id_)[1])[:60], str(m.get("words") or "")[:200]
        self.asking = earlier.Asked(lambda: "" if os.path.exists(there[0]) else earlier.fetch(file, id_, there[0], folder, it.name, reach),
                                    {"then": lambda got: self.keep_earlier(got, there[1], version, of, label, words, it.name)})
        self.tell("Getting it from %s" % it.name, 6000)

    def can_keep(self):
        return not (self.game or self.remote or self.run or self.setup.get("sheet"))

    def free_to_keep(self):
        if self.run:
            raise S.Problem("Pictures are still being taken. Wait for them, or press Stop.")
        if not self.can_keep():
            raise S.Problem("Nothing can be kept of this one now.")

    def asked_earlier(self):
        """Every tick: whether source control has answered, and whether an earlier file has been seen."""
        if self.asking and self.asking.done:
            it, self.asking = self.asking, None
            it.more["then"](it.answer)
            if self.then_ask and not self.asking:
                m, self.then_ask = self.then_ask, None
                self.on_earlier(m)
        if self.guest and not self.run:
            self.guest_leaves()

    def say_earlier(self, got, version, name):
        if got is None:
            raise S.Problem("%s didn't answer. Is it signed in?" % name)
        if not got:
            raise S.Problem("%s has no earlier one of this. It was never submitted." % name)
        self.say_to_page({"is": "earlier", "list": got, "version": version, "with": name})

    def show_differences(self, wrong, old, asset, was, name):
        if wrong or wrong is None:
            raise S.Problem("%s has it, but it didn't come: %s." % (name, wrong or "no answer"))
        quiet(self.graphs_since, old, was)
        E.differences(old, asset, was)
        self.tell("%s shows what is different, in a window of its own." % E.name, 5000)

    def keep_earlier(self, wrong, asset, version, of, label, words, name):
        if wrong or wrong is None:
            raise S.Problem("%s has it, but it didn't come: %s." % (name, wrong or "no answer"))
        self.free_to_keep()
        s = self.setup
        it = E.stage(dict({k: v for k, v in s.items() if k != "compare"}, asset=asset))
        if not self.flat:
            self.stage.close()
        self.guest, self.stage, self.job = self.stage, it, None
        try:
            it.open()
            if not self.flat:
                it.settle(False)
            values = {v["name"]: v["value"] for v in self.found_values(it.values(None, self.dir))}
            it.know(dict(s, asset=asset))
            shown = {"id": version, "from": of, "label": label, "tokens": S.tokens_with(s, values)}
            media = [it.media(p["id"], os.path.join(self.dir, "keeping", p["id"])) for p in it.pieces()][:1] if self.flat else None
            if media is not None and (not media or not media[0]):
                raise S.Problem("It has to be played to be recorded, and that works for today's only.")
            self.keep_looks([shown], label, {}, KEPT_SIZE, lambda new: self.said_earlier(new), media=media and media[0], words=words)
        except Exception:
            self.run = None
            self.guest_leaves()
            raise

    def said_earlier(self, new):
        self.note = "%s is beside today's now, on the same frame and camera." % new[0]["label"]

    def guest_leaves(self):
        """Today's stands there again."""
        guest, self.stage, self.guest = self.stage, self.guest, None
        quiet(guest.close)
        if not self.flat:
            self.stage.open()
            self.settle()
        self.know()
        self.want = self.now

    def said_kept(self, new):
        self.note = "%s stays as it is. Go on working: when you save, the others show how it is now." % new[0]["label"]

    def keep_looks(self, versions, label, sounds, size, then, round_=0, media=None, words=""):
        """Takes every picture of these versions, one at a time, and then puts them in the review. then(the new ones)"""
        self.free_to_keep()
        if len(looks(self.setup)) + len(versions) > MOST_KEPT:
            raise S.Problem("%d looks are kept already. Take some out under Set up first." % len(looks(self.setup)))
        n = 1 + self.setup.get("looks", 0)  # a number is never used twice: colleagues may still have the pictures of one that is gone
        specs, _ = S.tokens_of(self.setup)
        new = []
        for i, v in enumerate(versions):
            name = str(v.get("label") or v["id"])[:40]
            of = self.version_of(str(v.get("from") or v["id"]))
            alone = bool(words) or len(versions) == 1 and not S.compared(self.setup) and not v.get("from")
            new.append(dict({"id": "kept-%d" % (n + i), "kept": True, "label": (label if alone else "%s · %s" % (label, name))[:60], "summary": words or "How it was on %s." % time.strftime("%d %B %Y at %H:%M").lstrip("0"),
                             "tokens": {k: t for k, t in (v.get("tokens") or {}).items() if k in specs and k not in ("shot", S.WAVE)}, "files": {}, "frames": 1}, **dict({"of": of} if S.compared(self.setup) else {}, **({"round": round_} if round_ else {}))))
        if self.flat:
            for x, v in zip(new, versions):
                self.keep_file(x, v, sounds.get(v["id"]), media)
            return self.put_kept(new, versions[0]["id"], then)
        jobs = self.jobs_for([dict(v, kept=x["id"]) for x, v in zip(new, versions)])
        if len(jobs) > MOST_PICTURES:
            raise S.Problem("That is %d pictures. Take out some cameras or frames under Set up first; %d is the most." % (len(jobs), MOST_PICTURES))
        room = os.path.join(self.dir, "keeping")
        shutil.rmtree(room, ignore_errors=True)
        if self.way:
            self.show_as(None)
        self.run = {"jobs": jobs, "at": 0, "room": room, "files": {}, "size": size, "end": lambda r: self.kept_all(r, new, versions[0]["id"], then)}
        self.shots, self.want = [], None
        self.progress()

    # ---------- a reference ----------
    bringing = None  # { what the page said about it, its pictures so far }

    def on_reference(self, m):
        """A picture or a clip from elsewhere, as one more version: the page sends its frames one after the other. selected: the texture that is selected."""
        if not self.can_keep() or self.flat:
            return
        if m.get("selected"):
            raws = [self.texture_selected()]
        else:
            at, of = int(S.number(m.get("at"))), max(1, min(self.setup["frames"], int(S.number(m.get("of"), 1))))
            try:
                raw = base64.b64decode(str(m.get("data")).split(",", 1)[1], validate=True)
            except (IndexError, ValueError):
                raise S.Problem("That is no picture.") from None
            if raw[:3] != b"\xff\xd8\xff" or len(raw) > MOST_BYTES:
                raise S.Problem("That is no picture.")
            self.bringing = [] if at == 0 else self.bringing
            if self.bringing is None or len(self.bringing) != at:
                self.bringing = None  # one of them got lost
                raise S.Problem("The reference didn't come whole. Try it again.")
            self.bringing.append(raw)
            if len(self.bringing) < of:
                return
            raws, self.bringing = self.bringing, None
        self.free_to_keep()
        if len(looks(self.setup)) >= MOST_KEPT:
            raise S.Problem("%d looks are kept already. Take some out under Set up first." % len(looks(self.setup)))
        self.on_keep(m)
        specs, _ = S.tokens_of(self.setup)
        stay, of = str(m.get("version") or "today"), self.version_of(str(m.get("version") or ""))
        x = {"id": "kept-%d" % (1 + self.setup.get("looks", 0)), "kept": True, "reference": True, "label": " ".join(str(m.get("label") or "").split())[:60] or "Reference", "summary": "A reference, and not from %s." % E.name,
             "tokens": {k: t for k, t in (m.get("tokens") if isinstance(m.get("tokens"), dict) else {}).items() if k in specs and k not in ("shot", S.WAVE)}, "files": {}, "frames": len(raws)}
        if S.compared(self.setup) and of:
            x["of"] = of
        for i, raw in enumerate(raws):
            name = "reference-%03d%s" % (i, ".jpg" if raw[:2] == b"\xff\xd8" else ".png")
            put(os.path.join(self.dir, x["id"], name), raw)
            x["files"]["reference-%03d" % i] = name
        self.put_kept([x], stay, lambda new: setattr(self, "note", "%s is beside it now. Press S for side by side, W to wipe across, or L to lay one over the other." % new[0]["label"]))

    def texture_selected(self):
        got = quiet(E.chosen, "picture")
        if not got or got.get("source") != "picture" or (got.get("more") or {}).get("sheet"):
            raise S.Problem("Select one texture in the Content Browser first.")
        stage = E.stage(dict(S.new_setup("picture", got["asset"], got.get("name") or "Reference"), at=[0.0, 0.0, 0.0], turn=[0.0, 0.0, 0.0]))
        try:
            stage.open()
            piece = stage.pieces()[0]
            raw = (stage.media(piece["id"], os.path.join(self.dir, "keeping-reference")) or {}).get("raw")
        finally:
            quiet(stage.close)
        if not raw:
            raise S.Problem("That texture has no picture to show.")
        return raw

    def keep_file(self, x, v, made, got=None):
        """A sound or a texture is one file: the recording made for these values, or the one from the project."""
        from . import waves
        src = self.media_file(os.path.basename(str(made or "")) + ".js")
        if got:
            raw, ending = got["raw"], got["ending"]
            if ending == ".wav":
                raw, _ = waves.lighter(raw)
            elif waves.picture_size(raw):
                x["size"] = list(waves.picture_size(raw))
        elif made and os.path.exists(src):
            with open(src, encoding="utf-8") as f:
                raw, ending = base64.b64decode(json.loads("[%s]" % f.read()[len("window.RKHeard("):-2])[1].split(",", 1)[1]), ".wav"
        else:
            media = self.setup.get("media") or {}
            got = media.get(self.version_of(str(v.get("from") or v["id"]))) or next(iter(media.values()), None)
            if not got or not os.path.exists(self.media_file(got["file"])):
                raise S.Problem("It is still being recorded. Keep it in a moment.")
            with open(self.media_file(got["file"]), "rb") as f:
                raw, ending = f.read(), os.path.splitext(got["file"])[1]
            if got.get("size"):
                x["size"] = got["size"]
        if waves.wave_info(raw) if ending == ".wav" else True:
            x["files"] = {"media-000": "media-000" + ending}
            put(os.path.join(self.dir, x["id"], "media-000" + ending), raw)

    def kept_all(self, r, new, stay, then):
        """Every picture is there."""
        self.run = None
        for (v, f, c), path in zip(r["jobs"], [r["files"].get(k) for k in r["keys"]]):
            x = next(x for x in new if x["id"] == v["kept"])
            name = "%s-%03d%s" % (c["id"], f, os.path.splitext(path)[1])
            to = os.path.join(self.dir, x["id"], name)
            os.makedirs(os.path.dirname(to), exist_ok=True)
            shutil.move(path, to)
            x["files"]["%s-%03d" % (c["id"], f)], x["frames"] = name, max(x["frames"], f + 1)
        shutil.rmtree(r["room"], ignore_errors=True)
        self.say_to_page({"is": "capture", "done": True})
        self.put_kept(new, stay, then)

    def put_kept(self, new, stay, then):
        """stay: the version that the person was on, and is on again."""
        from .together import LIVE
        again = {x.get("round") for x in new} - {None}  # the same round sent again: the pictures from before it are of no use
        old = [x for x in looks(self.setup) if x.get("round") in again]
        for x in old:
            shutil.rmtree(os.path.join(self.dir, x["id"]), ignore_errors=True)
        self.setup["looks"] = max(int(x["id"].rsplit("-", 1)[1]) for x in new)
        self.setup["shots"] = [x for x in self.setup["shots"] if x not in old] + new
        self.know()
        self.new = stay
        self.save()
        self.reload = True
        LIVE.changed(self)
        then(new)
        self.new = None

    def kept_files(self, versions):
        """{ camera-version-frame: path } of the kept ones among these, for a saved page."""
        ids = {v["id"] for v in versions}
        return {"%s-%s-%s" % (key.rsplit("-", 1)[0], x["id"], key.rsplit("-", 1)[1]): os.path.join(self.dir, x["id"], name) for x in self.setup["shots"] if x["id"] in ids for key, name in x["files"].items()}

    def kept_media(self, inside):
        """[(id, address)] of the sounds or textures that were kept."""
        for x in looks(self.setup):
            name = x["files"].get("media-000")
            path = os.path.join(self.dir, x["id"], name or "-")
            if name and os.path.exists(path):
                yield x["id"], path, inside or name.endswith(".wav"), "%s/%s" % (x["id"], name)

    def let_go(self, kept):
        """Set up: other names for the kept ones, and the ones that were taken out."""
        names = {str(x.get("id")): str(x.get("label") or "").strip()[:60] for x in kept if isinstance(x, dict)}
        for x in looks(self.setup):
            if x["id"] in names:
                x["label"] = names[x["id"]] or x["label"]
            else:
                shutil.rmtree(os.path.join(self.dir, x["id"]), ignore_errors=True)
        self.setup["shots"] = [x for x in self.setup["shots"] if not x.get("kept") or x["id"] in names]

    # ---------- the one that isn't kept goes on changing ----------
    def on_fresh(self, m):
        """New picture: of how it is now, also with changes that nobody saved."""
        self.on_keep(m)
        self.have = {}
        if not self.remote and not self.values_again():
            self.say_to_page({"is": "forget"})

    def values_again(self):
        """Somebody changed the asset while it is under review. It comes in anew, because what stands in the level still has the
        values that were tried in it. Returns whether its values are others now: then the page is made again."""
        from .together import LIVE
        s = self.setup
        if not self.in_level or s["source"] in ("data", "level", "sequence"):
            return False
        self.stage.close()
        self.stage.open()
        if self.way:
            self.stage.see(self.way)
        self.settle()
        self.know()
        self.want = self.now
        changed = self.as_the_project_has_them()
        if changed:
            self.know()
            self.save()
            LIVE.changed(self)
            self.reload = True
        return bool(changed)

    def as_the_project_has_them(self):
        """Puts the project's values of now into the set up, and says which ones are others."""
        s, changed = self.setup, []
        for it in S.compared(s) or [None]:
            if it:
                self.stage.turn_to(it["id"])
            for v in s["values"]:
                was = it["values"].get(v["name"]) if it else v["value"]
                own = S.effect_name(v["name"])
                got = quiet(self.stage.read, v["name"]) if was is not None or not own else None
                was = was if own else v["value"]
                if not got or got[0] != v["kind"] or same_value(got[1], was):
                    continue
                changed.append("%s is %s now" % (S.words(S.short(v["name"])), S.shown(got[1])))
                if it and own:
                    it["values"][v["name"]] = got[1]
                if not it or not own or it is S.compared(s)[0]:
                    v["value"] = got[1]
                if v["kind"] in ("float", "int", "vec3"):
                    each = got[1] if v["kind"] == "vec3" else [got[1]]
                    v["min"], v["max"] = min([v["min"]] + each), max([v["max"]] + each)
        if changed:
            self.note = "%s was changed in the project: %s." % (s["name"], ", ".join(changed[:3]) + (" and %d more" % (len(changed) - 3) if len(changed) > 3 else ""))
            E.log(self.note)
        return changed


def same_value(a, b):
    if isinstance(a, (list, tuple)):
        return isinstance(b, (list, tuple)) and len(a) == len(b) and all(same_value(x, y) for x, y in zip(a, b))
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        return abs(a - b) <= 1e-5 * max(1.0, abs(a), abs(b))
    return a == b
