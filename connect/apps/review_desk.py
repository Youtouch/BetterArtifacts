"""What "send to review" and "notes back" do in any app: the versions taken so far, the page made of them, the notes that came back
on the frames they are about, and the answers. The app itself is a small object with these methods, all in the app's own frames:

    place()                        -> (folder of the saved file, its name without the extension), or a Problem in words
    frame(), go(frame, take)          the frame that shows now; show another one
    range(), fps()                 -> (first, last), frames per second
    take(folder, frames, width)    -> a line about what was taken, and extra data to keep with it; writes 0000.png, 0001.png, ... in
                                      the order of frames, no wider than width
    moments(first, last)           -> [(frame, words), ...], the timeline's own markers
    show_notes(notes), hide_notes()   put them in the scene in place of the ones from before; take them out. A line to tell, or ""

Python 3.7 or newer, no libraries. review_window.py is the window over it. engines/nuke and engines/maya use both.
"""
import json
import math
import os
import re
import shutil
import struct
import time

from .review_notes import answer_of, note_frames, notes_of, read_files, reply_docs, tokens_of
from .review_page import MOST_PICTURES, image_review, option_ids, sequence_review, slug, write_page

TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "template.html")
KEEP_PAGES = 30
PICTURE_WIDTH, CLIP_WIDTH = 1920, 960


class Problem(Exception):
    """Something the artist can act on: the words are shown as they are."""


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n" or len(head) < 24:
        raise Problem("%s is not a finished .png" % os.path.basename(path))
    return list(struct.unpack(">II", head[16:24]))


def shot_name(name):
    """shot010_v003 is shot010: the versions of one shot are what a review compares, so they share their list."""
    return re.sub(r"(?i)[\s._-]*v\d+$", "", name) or name


class Desk:
    def __init__(self, app):
        self.app = app
        self.path, self.state, self.notes = None, {}, []

    # ---------- what is kept, beside the artist's file ----------

    def open(self):
        """Reads the list that belongs to the file that is open now. Call it before anything else: the artist opens other files."""
        folder, name = self.app.place()
        name = shot_name(name)
        path = os.path.join(folder, "review", slug(name) + ".desk.json")
        if path == self.path:
            return self
        state = {}
        if os.path.exists(path):
            try:
                with open(path, encoding="utf-8") as f:
                    state = json.load(f)
            except (ValueError, OSError):
                raise Problem("%s can't be read. Rename or remove it to start a new list" % path)
        self.path, self.state = path, state if isinstance(state, dict) else {}
        for k, v in (("title", name.replace("_", " ")), ("question", ""), ("round", 1), ("kind", "pictures"), ("pictures", []), ("clips", []),
                     ("pages", []), ("docs", []), ("show", "*"), ("answers", {})):
            self.state.setdefault(k, v)
        self.notes = self._read_notes()
        return self

    @property
    def folder(self):
        return os.path.dirname(self.path)

    @property
    def versions(self):
        return self.state[self.state["kind"]]

    def save(self):
        self._folder()
        try:
            with open(self.path + ".new", "w", encoding="utf-8", newline="\n") as f:
                json.dump(self.state, f, ensure_ascii=False, indent=1)
            os.replace(self.path + ".new", self.path)
        except OSError as e:
            raise Problem("%s can't be saved: %s" % (self.path, e.strerror or e))

    def _folder(self, *below):
        path = os.path.join(self.folder, *below)
        try:
            os.makedirs(path, exist_ok=True)
        except OSError as e:
            raise Problem("The folder %s can't be made: %s" % (path, e.strerror or e))
        return path

    # ---------- versions ----------

    def take_picture(self):
        frame = self.app.frame()
        return self._take("pictures", [frame], PICTURE_WIDTH, "frame %d" % frame, {"frame": frame})

    def take_clip(self, first, last):
        first, last = int(first), int(last)
        if last < first:
            raise Problem("The last frame comes before the first one")
        step = -(-(last - first + 1) // MOST_PICTURES)  # a page takes 300 pictures of one clip: a longer one gives every 2nd, 3rd... frame
        frames, fps = list(range(first, last + 1, step)), self.app.fps()
        detail = "frames %d-%d%s, %.1f s" % (first, last, " (one of every %d)" % step if step > 1 else "", len(frames) * step / fps)
        moments = [[f, " ".join(str(label).split())] for f, label in self.app.moments(first, last) if str(label).strip()]
        return self._take("clips", frames, CLIP_WIDTH, detail, {"start": first, "step": step, "fps": fps / step, "moments": moments})

    def _take(self, kind, frames, width, detail, data):
        base, n = "%s-%s" % (slug(self.state["title"])[:40], time.strftime("%Y%m%d-%H%M%S")), 2
        path = os.path.join(self.folder, "versions", base)
        while os.path.exists(path):
            path, n = os.path.join(self.folder, "versions", "%s-%d" % (base, n)), n + 1
        self._folder("versions", os.path.basename(path))
        try:
            of, extra = self.app.take(path, frames, width)
            made = [os.path.join(path, "%04d.png" % i) for i in range(len(frames))]
            missing = sum(1 for p in made if not os.path.isfile(p))
            if missing:
                raise Problem("%d of %d pictures were not written. Nothing was added" % (missing, len(made)))
            data.update(extra, size=png_size(made[0]), count=len(made))
        except BaseException:
            shutil.rmtree(path, ignore_errors=True)  # only the folder made above
            raise
        items = self.state[kind]
        used, n = {v["name"] for v in items}, len(items) + 1
        while "Version %d" % n in used:
            n += 1
        # relative, so the project can move
        version = {"name": "Version %d" % n if items else "Today", "path": os.path.relpath(path, self.folder).replace(os.sep, "/"),
                   "detail": ", ".join(x for x in (of, detail) if x), "data": data}
        items.append(version)
        self.state["kind"] = kind
        self.save()
        return version

    def pictures_of(self, version):
        folder = os.path.join(self.folder, *version["path"].split("/"))
        return [os.path.join(folder, "%04d.png" % i) for i in range(version["data"]["count"])]

    # ---------- the page ----------

    def make_page(self):
        """Writes the page. Returns its path."""
        s, versions = self.state, self.versions
        if not versions:
            raise Problem("There is nothing to send yet. Add a frame or a range first")
        for v in versions:
            gone = [p for p in self.pictures_of(v) if not os.path.isfile(p)]
            if gone:
                raise Problem("Pictures of \"%s\" are gone (%s). Take it off the list and add it again" % (v["name"], gone[0]))
        title = s["title"].strip() or "Review"
        size = max((v["data"]["size"] for v in versions), key=lambda x: x[0] * x[1])
        if s["kind"] == "clips":
            shots = [{"label": v["name"], "pictures": self.pictures_of(v), "fps": v["data"]["fps"], "summary": v["detail"],
                      "moments": [((f - v["data"]["start"]) / v["data"]["step"] / v["data"]["fps"], label) for f, label in v["data"]["moments"]]} for v in versions]
            spec, files = sequence_review(slug(title), title, shots, size, s["question"].strip(), s["round"])
        else:
            spec, files = image_review(slug(title), title, [(v["name"], self.pictures_of(v)[0]) for v in versions], s["question"].strip(),
                                       size=size, round=s["round"], fill=True)
            for option, v in zip(spec["options"], versions):
                option["summary"] = v["detail"]
        self._folder()
        out = os.path.join(self.folder, "%s-r%d.html" % (slug(title), s["round"]))
        try:
            write_page(TEMPLATE, out, spec, files)
        except OSError as e:
            raise Problem("The page can't be saved: %s" % (e.strerror or e))
        s["pages"].append({"review": spec["review"], "round": s["round"], "stage": list(size),
                           "options": [[oid, dict(v)] for oid, v in zip(option_ids(len(versions)), versions)]})
        del s["pages"][:-KEEP_PAGES]
        self.save()
        return out

    # ---------- the notes ----------

    def _page_for(self, docs):
        """What was kept when the page was made. The newest one with these versions, since a page can be made again."""
        want = {(oid, f.get("label")) for d in docs for oid, f in d["options"].items() if isinstance(f, dict) and not f.get("from")}
        pages = [p for p in reversed(self.state["pages"]) if p["review"] == docs[0]["review"] and p["round"] == docs[0].get("round", 1)]
        for p in pages:
            if want <= {(oid, v["name"]) for oid, v in p["options"]}:
                return p
        return pages[0] if pages else None

    def _read_notes(self):
        """The notes of the kept feedback, each with frames: [[first, last], ...] and take: the version it is about, or None."""
        docs = self.state["docs"]
        if not docs:
            return []
        page = self._page_for(docs)
        takes = {oid: v for oid, v in page["options"]} if page else {}
        out = []
        for n in notes_of(docs):
            # their own version of an option shows that option's pictures
            f = docs[n["doc"]]["options"].get(n["option"])
            v = takes.get((f.get("from") if isinstance(f, dict) else None) or n["option"])
            data = v["data"] if v else {}
            n["take"] = v
            n["frames"] = note_frames(n, data, self.app.range()[0], self.app.fps(), tokens_of(docs, n)) if "frame" not in data else [[data["frame"]] * 2]
            n["key"] = "%d %s" % (n["doc"], n["ref"])
            out.append(n)
        return sorted(out, key=lambda n: n["frames"][0][0] if n["frames"] else math.inf)

    def bring_notes(self, paths):
        """Reads feedback files and puts their notes in the scene. Returns a line that says what came."""
        docs = read_files(paths)
        if not notes_of(docs):
            raise Problem("There are no notes in %s" % ("this file" if len(docs) == 1 else "these files"))
        s = self.state
        s["docs"], s["answers"] = docs, {}
        self.notes = self._read_notes()
        labels = dict(self.options())
        picks = {d.get("pick") for d in docs if d.get("pick")}
        pick = next(iter(picks)) if len(picks) == 1 else None
        s["show"] = pick if pick in labels else next(iter(labels)) if len(labels) == 1 else "*"
        page = self._page_for(docs)
        if page and s["round"] == docs[0].get("round", 1):
            s["round"] += 1  # the next page is the next round
        who = sorted({n["who"] for n in self.notes if n["who"]})
        words = "%d note%s%s." % (len(self.notes), "" if len(self.notes) == 1 else "s", " from " + ", ".join(who) if who else "")
        if not page:
            words += " This list didn't make that page, so times count from the first frame."
        return (words + " " + self.put_notes()).strip()

    def options(self):
        """[(id, label), ...] of the versions with notes, Today first."""
        labels = {}
        for n in self.notes:
            if n["option"]:
                labels.setdefault(n["option"], n["label"])
        return sorted(labels.items(), key=lambda x: (x[0] != "today", len(x[0]), x[0]))

    def shown(self):
        """The notes of the version chosen in the list, and the ones about the whole review."""
        show = self.state["show"]
        return [n for n in self.notes if show == "*" or not n["option"] or show == n["option"] or show in n["also"]]

    def put_notes(self):
        """The open notes that are shown, in the scene in place of the ones from before."""
        said = self.app.show_notes([n for n in self.shown() if not self.done(n)]) or ""
        self.save()
        return said

    def remove_notes(self):
        self.app.hide_notes()
        self.state.update(docs=[], answers={}, show="*")
        self.notes = []
        self.save()

    def done(self, note):
        return bool(self.state["answers"].get(note["key"], {}).get("done", note["resolved"]))

    def answer(self, note, done=None, text=None):
        a = self.state["answers"].setdefault(note["key"], {"done": note["resolved"], "text": ""})
        if done is not None:
            a["done"] = bool(done)
        if text is not None:
            a["text"] = text
        self.save()

    def write_replies(self):
        """One reply file for each reviewer who got an answer. Returns their paths."""
        answers = {}
        for n in self.notes:
            a = self.state["answers"].get(n["key"])
            said = answer_of(a["done"], a["text"]) if a else None
            if said:
                answers[(n["doc"], n["ref"])] = said
        out = reply_docs(self.state["docs"], answers)
        if not out:
            raise Problem("Tick Done or write an answer on a note first")
        folder, paths = self._folder("replies"), []
        for name, doc in out:
            paths.append(os.path.join(folder, name))
            try:
                with open(paths[-1], "w", encoding="utf-8", newline="\n") as f:
                    json.dump(doc, f, ensure_ascii=False, indent=2)
            except OSError as e:
                raise Problem("%s can't be saved: %s" % (paths[-1], e.strerror or e))
        return paths


def line_of(note, limit=0):
    """Sam: too slow (b#2)"""
    text = note["title"]
    if limit and len(text) > limit:
        text = text[:limit - 1].rstrip() + "…"
    return "%s%s (%s)" % (note["who"] + ": " if note["who"] else "", text, note["ref"])
