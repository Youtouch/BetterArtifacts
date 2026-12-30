# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Reviews that have no asset of their own: a review page that an agent made for this project, and a text to read and mark.

A page is shown as it is, with the window's bar on top. It stands beside the original for as long as it is open, because its
pictures and sounds can be in files next to it. A text becomes a page of its own. Send puts the feedback in the project,
Apply writes the pick's values into the assets and the edits into the text, each after a look at what changes.
"""
import base64
import glob
import json
import os
import re
import time

import unreal

import review_kit_bridge as rk

from review_kit_core import setup as S
from . import studio
from .editor import quiet
from .session import SAME_EVERY, Session, file_of, folder, hash_of, put, read_json, results_folder, safe_name, write
from .team import SHELF
from .together import LIVE

TEXT = (".md", ".markdown", ".mdown", ".mkd", ".mdx", ".mdc", ".txt", ".text", ".rst", ".adoc", ".org")
MOST_TEXT = 2 * 1024 * 1024
MOST_PAGE = 60 * 1024 * 1024
MOST_PICTURE, MOST_PICTURES = 3 * 1024 * 1024, 8 * 1024 * 1024
PICTURES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp", "avif": "image/avif", "svg": "image/svg+xml"}
CONFIG = re.compile(r'<script type="application/json" id="rk-config">(.*?)</script>', re.S)
OPEN = ".in-unreal.html"  # how the open copy of a page is called
PLACES = ("ReviewKit/*.html", "ReviewKit/*/index.html", "ReviewKit/pages/*/index.html", "reviews/*.html", "reviews/*/index.html")  # where agents and the tools put pages
SKIP = {"saved", "intermediate", "binaries", "deriveddatacache", "node_modules", "content", "reviewkit", "build", "__pycache__", "thirdparty", "source"}
MOST_LISTED = 400
_known = {}  # page -> (its time and size, its name or None)


def project():
    return os.path.normpath(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()))


def in_project(path):
    """The path as the project says it (Docs/dash.md), or None for a file outside of it."""
    try:
        short = os.path.relpath(os.path.realpath(path), os.path.realpath(project()))
    except ValueError:  # another drive
        return None
    return None if short.startswith("..") or os.path.isabs(short) else short.replace("\\", "/")


# ---------- what there is ----------

def config_in(html):
    found = CONFIG.search(html)
    try:
        out = json.loads(found.group(1)) if found else None
    except ValueError:
        return None
    return out if isinstance(out, dict) and out.get("review") else None


def with_extra(html, config, extra):
    """The page with where it was handed over in it: the rounds before. What it says itself stays."""
    if not extra:
        return html
    a, b = CONFIG.search(html).span(1)
    return html[:a] + S._script(dict(extra, **config)) + html[b:]


def pages():
    """[{ path, name }] of the review pages in the project, the newest first. Not the ones this window wrote for others."""
    there, out = {}, []
    for place in PLACES:
        for path in glob.glob(os.path.join(glob.escape(project()), *place.split("/"))):
            if path.endswith(OPEN):  # left behind when Unreal ended with a page open
                quiet(os.remove, path)
            else:
                there[path] = os.stat(path)
    for path, about in sorted(there.items(), key=lambda x: -x[1].st_mtime)[:30]:
        mark = (about.st_mtime_ns, about.st_size)
        if _known.get(path, (None,))[0] != mark:
            name = None
            if about.st_size < MOST_PAGE:
                html = read(path)
                config = config_in(html) if "window.RK_UNREAL=" not in html else None
                name = str(config.get("title") or config["review"])[:80] if config else None
            _known[path] = (mark, name)
        if _known[path][1]:
            out.append({"path": in_project(path) or path, "name": _known[path][1], "at": int(about.st_mtime)})
    return out[:20]


def texts():
    """Finds the text files of the project, a few folders at a turn: yields until it is done, then returns their paths."""
    out, turns = [], 0
    for at, folders, files in os.walk(project()):
        folders[:] = sorted(f for f in folders if f.lower() not in SKIP and not f.startswith("."))
        for name in sorted(files):
            if name.lower().endswith(TEXT):
                out.append(in_project(os.path.join(at, name)) or name)
        turns += 1
        if len(out) >= MOST_LISTED or turns > 20000:
            break
        if turns % 40 == 0:
            yield
    return sorted(out[:MOST_LISTED], key=lambda p: (p.count("/"), p.lower()))


def read(path):
    with open(path, "rb") as f:
        return f.read().decode("utf-8", "replace")


def text_of(path):
    """(the text as the page reads it, how its lines end, whether it has a mark in front). Raises Problem."""
    with open(path, "rb") as f:
        raw = f.read(MOST_TEXT + 1)
    if len(raw) > MOST_TEXT:
        raise S.Problem("%s is too long to read here" % os.path.basename(path))
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise S.Problem("%s is not saved as UTF-8, so it can't be read here" % os.path.basename(path))
    marked, text = text.startswith("\ufeff"), text.lstrip("\ufeff")
    return text.replace("\r\n", "\n").replace("\r", "\n"), "\r\n" if text.count("\r\n") * 2 > text.count("\n") else "\n", marked


def write_text(path, text, ends, marked):
    """Puts a text back with the line ends and the mark in front that it had."""
    put(path, (("\ufeff" if marked else "") + text.replace("\n", ends)).encode("utf-8"))


def pictures_of(text, path):
    """{ as the text names it: the picture itself } for the ones beside the text."""
    out, room = {}, MOST_PICTURES
    home = project() if in_project(path) else os.path.dirname(path)
    for name in re.findall(r"!\[[^\]]*\]\(\s*<?([^)\s>]+)", text):
        end = re.split(r"[?#]", name)[0]
        kind = PICTURES.get(end.rsplit(".", 1)[-1].lower())
        if not kind or name in out or re.match(r"[a-z][\w+.-]*:|//", name, re.I):
            continue
        from urllib.parse import unquote
        file = os.path.realpath(os.path.join(os.path.dirname(path), unquote(end)))
        if not file.startswith(os.path.realpath(home) + os.sep) or not os.path.isfile(file) or os.path.getsize(file) > min(MOST_PICTURE, room):
            continue
        with open(file, "rb") as f:
            raw = f.read()
        room -= len(raw)
        out[name] = "data:%s;base64,%s" % (kind, base64.b64encode(raw).decode("ascii"))
    return out


# ---------- open one ----------

def open_path(typed, say):
    """The review for what somebody typed or picked: a review page, or a text."""
    path = str(typed or "").strip().strip('"')
    if not path:
        raise S.Problem("Write which file, like Docs/dash.md")
    path = os.path.normpath(os.path.join(project(), os.path.expanduser(path)))
    if not os.path.isfile(path):
        raise S.Problem("There is no file %s in this project" % (in_project(path) or path))
    if path.lower().endswith((".html", ".htm")):
        return Page(path, say)
    if path.lower().endswith(TEXT):
        return Text(path, say)
    raise S.Problem("This opens review pages (.html) and texts: .md, .txt, .rst, .adoc or .org")


def open_given(raw, bodies, item, say):
    """A page or text that a colleague handed over. bodies: a text as it was in each round, the last one is what to read."""
    path = os.path.normpath(os.path.join(project(), str(raw.get("asset"))))
    if not path.startswith(os.path.normpath(project()) + os.sep) or not path.lower().endswith(TEXT if raw["source"] == "text" else (".html", ".htm")):
        raise S.Problem("The review that came is not one this window can show.")
    if raw["source"] == "text":
        given = [b for b in bodies if b is not None]
        if not given:
            raise S.Problem("This review is not complete here yet. Get the project's latest, then open it again.")
        s = Text(path, say)
        s.given = given
        return s
    if not os.path.isfile(path):
        raise S.Problem("%s isn't in your project yet. Get the project's latest, then open the review again." % in_project(path))
    return Page(path, say)


def open_kept(kept, say):
    return {"page": Page, "text": Text}[kept["source"]](kept["asset"], say)


class Page(Session):
    """A review page somebody made, in the window."""

    source = "page"

    def __init__(self, path, say):
        self.path, self.say_to_page = path, say
        self.short = in_project(path) or path
        self.dir = folder("%s-%08x" % (S.slug(self.short.replace("/", "-"), 60), hash_of(path)))
        self.kept = read_json(os.path.join(self.dir, "setup.json")) or {}
        self.host, self.remote, self.fresh, self.note = None, False, not self.kept, None
        self.stage = self.mark = self.next = self.new = self.recorder = self.catcher = None
        self.beat, self.marked, self.reload, self.home, self.tried = 0.0, 0.0, False, False, {}
        self.setup = {"v": 1, "source": self.source, "asset": path, **{k: self.kept[k] for k in ("team", "extra", "part") if self.kept.get(k)}, "name": os.path.basename(path), "round": 1, "shots": [], "values": [], "cameras": []}

    in_level = game = False
    given = None  # the text as it was handed over, round by round

    @property
    def flat(self):
        return True

    def open(self):
        html = read(self.path)
        config = config_in(html)
        if not config:
            raise S.Problem("%s is not a review page" % self.short)
        self.setup.update(review=safe_name(config["review"], "review"), round=max(1, int(S.number(config.get("round"), 1))), name=str(config.get("title") or config["review"])[:80])
        self.plain = with_extra(html, config, self.setup.get("extra"))
        self.values = any(isinstance(t, str) and re.search(r"(^|\s)~/", t) or isinstance(t, dict) and str(t.get("src", "")).startswith("/") for t in (config.get("tokens") or {}).values())
        self.save()

    def info(self, **more):
        return dict({"source": self.source, "flat": True, "name": self.setup["name"], "frames": 1, "fps": 60, "cameras": [], "live": True, "me": LIVE.me(), "writes": self.writes(), "reviewing": self.reviewing, "store": self.setup.get("team"), "off": studio.settings().get("off")}, **more)

    def writes(self):
        return self.values

    def save(self):
        write(os.path.join(self.dir, "setup.json"), json.dumps(self.setup, indent=1))
        self.opened = re.sub(r"\.html?$", "", self.path, flags=re.I) + OPEN
        try:
            write(self.opened, S.dress(self.plain, self.info()))
        except OSError:
            self.opened = None
            raise S.Problem("The folder of %s can't be written to, and its pictures have to be beside it" % self.short)

    def page_file(self):
        return self.opened

    def page_for(self, guest, host):
        return S.dress(self.plain, self.info(web=True, remote=True, host=host, me=guest, writes=False, store="%s-with-%s" % (self.setup["review"], S.slug(host, 24))))

    def close(self):
        if getattr(self, "opened", None) and self.opened.endswith(OPEN):
            quiet(os.remove, self.opened)

    def game_over(self):
        pass

    def again(self):
        self.open()

    def look_again(self):
        self.marked = time.monotonic()
        self.team_look()

    def to_give(self):
        return {"setup": {"source": self.source, "asset": self.short, "name": self.setup["name"]}}

    def tick(self):
        now = time.monotonic()
        if now - self.beat > 2.0:
            self.beat = now
            self.say_to_page({"is": "beat"})
        if now - self.marked > SAME_EVERY:
            self.look_again()

    def welcome(self, n):
        return "Your notes are kept here, and Send puts them in the project's ReviewKit folder.%s" % self.applies()

    def applies(self):
        return " Apply writes your edits into the file." if self.source == "text" else " Apply writes the values of your pick into the project." if self.writes() else ""

    def nothing(self, m):
        pass
    on_at = on_shoot = on_record = on_settings = on_setup = on_catch = on_share = on_stop = nothing

    # ---------- into the project ----------
    def on_apply(self, m):
        _, option, values, loose = rk._feedback_values(m.get("doc") or {})
        if not values:
            raise S.Problem("Choose a version whose values are in the project first, then apply it.")
        lines = ["%s: %s" % (k.rsplit("/", 1)[-1], v) for k, v in values.items()]
        if not self.sure("Put the values of %s into the project?\n\n%s\n\nIt is one undo step. Nothing is saved until you save." % (option, some(lines))):
            return
        self.check_out(sorted({file_of(n) for n in values}))
        old = rk.apply_values(values, save=False, transaction="Apply review: %s" % self.setup["name"])
        left = [n for n in values if n not in old] + list(loose)
        self.tell("%s is in the project, as one undo step. Save when you're happy with it." % option if not left else "%sLeft for you: %s" % ("The rest is in. " if old else "", "; ".join(x.rsplit("/", 1)[-1] for x in left)), 12000)

    @staticmethod
    def sure(text):
        return unreal.EditorDialog.show_message("Apply", text, unreal.AppMsgType.YES_NO) == unreal.AppReturnType.YES


class Text(Page):
    """A Markdown or text file to read and mark. Its edits go back into the file, letter for letter."""

    source = "text"

    def open(self):
        body = self.given[-1] if self.given else text_of(self.path)[0]
        id_ = re.sub(r"[^\w.-]+", "-", os.path.splitext(os.path.basename(self.path))[0]).strip("-") or "text"
        head = re.search(r"^#\s+(.{1,79})$", body, re.M)
        review = S.slug(self.short.rsplit(".", 1)[0].replace("/", "-"), 60)
        round_ = max(1, int(S.number(self.kept.get("round"), 1)))
        was = self.copy_of(round_) if not self.given else None
        if self.given:
            round_ = self.item["round"]
        elif self.item:
            round_, was = self.item["round"], None
        if was is not None and was != body and glob.glob(os.path.join(results_folder(), "%s-r%d*.feedback.json" % (glob.escape(review), round_))):
            round_ += 1  # it was sent, and has changed since: another round, with what is new marked
        before = self.copy_of(round_ - 1) if not self.given else None
        texts = self.given or (self.handed() if self.item else [])
        if texts:  # what is new since the last time it was handed over
            before = next((t for t in reversed(texts) if t != body), None)
        self.setup.update(review=review, round=round_, name=os.path.basename(self.path))
        self.body = body
        if not self.given:
            put(self.copy(round_), body.encode("utf-8"))
        one = {"file": self.short if in_project(self.path) else os.path.basename(self.path), "id": id_, "body": body}
        if before is not None:
            one["was"] = before
        images = pictures_of(body, self.path)
        if images:
            one["images"] = images
        config = {
            "format": S.FORMAT, "review": review, "round": round_, "title": head.group(1).strip() if head else self.setup["name"], "question": "Is this right? Mark what should change.",
            "theme": {"accent": "#58a6ff"}, "text": {"files": [one]}}
        self.bare = S.empty_page(config["title"], config)
        self.plain = S.empty_page(config["title"], dict(config, **(self.setup.get("extra") or {})))
        self.save()

    def copy(self, round_):
        return os.path.join(self.dir, "text.r%d%s" % (round_, os.path.splitext(self.path)[1].lower()))

    def copy_of(self, round_):
        try:
            with open(self.copy(round_), "rb") as f:
                return f.read().decode("utf-8")
        except (OSError, UnicodeDecodeError):
            return None

    def handed(self):
        return [t for t in (SHELF.beside(self.item["id"], e, ".text.txt") for e in self.item["all"]) if t is not None]

    def writes(self):
        return True

    def to_give(self):
        return dict(super().to_give(), **{".text.txt": text_of(self.path)[0]})

    def save(self):
        write(os.path.join(self.dir, "setup.json"), json.dumps(self.setup, indent=1))
        self.opened = os.path.join(self.dir, "review.html")
        write(self.opened, S.dress(self.plain, self.info(share=True)))

    def welcome(self, n):
        return "Select some words to comment on, strike or replace them. Apply puts your edits into the file."

    def on_share(self, m):
        """The text as a page for people without Unreal."""
        studio.refuse("web", "Saving a web page")
        self.write_out(self.bare)

    def on_apply(self, m):
        """Only into the file this review is about, and only when it is still what was read."""
        mine = next((t for t in m.get("texts") or [] if isinstance(t, dict)), None) or {}
        new, count, left = mine.get("now"), int(S.number(mine.get("edits"))), int(S.number(mine.get("left")))
        if not count or not isinstance(new, str):
            raise S.Problem("There is no edit to write yet. Strike, replace or add something first; comments go with Send.")
        body, ends, marked = text_of(self.path)
        if body == new:
            raise S.Problem("Your edits are in %s already." % self.setup["name"])
        if body != self.body:
            raise S.Problem("%s has changed since you opened it. Go back to Reviews and open it again: your notes are kept." % self.setup["name"])
        many = "%d edit%s" % (count, "" if count == 1 else "s")
        if not self.sure("Write your %s into %s?\n\nNothing else in it changes." % (many, self.short)):
            return
        self.check_out([self.path.replace("\\", "/")])
        if not os.access(self.path, os.W_OK):
            raise S.Problem("%s is read-only. Check it out first; nothing was changed." % self.setup["name"])
        write_text(self.path, new, ends, marked)
        self.tell("Your %s %s in %s.%s" % (many, "is" if count == 1 else "are", self.setup["name"], " %d could not be placed: see your notes." % left if left else " Send tells the others."), 12000)


def some(lines, most=14):
    return "\n".join(lines[:most]) + ("\nand %d more" % (len(lines) - most) if len(lines) > most else "")
