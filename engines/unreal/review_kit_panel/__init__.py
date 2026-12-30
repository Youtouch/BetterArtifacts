# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""BetterArtifacts review kit: Tools > Feedback and Pages in Unreal, for people without an agent.

  Feedback        open the .feedback.json files reviewers sent, from ReviewKit/ or your Downloads folder
  Notes           every note under the version it's on: show what it's about, mark it done, answer it, write the reply files
  Apply           the picked option's values into the assets, after a list of what would change (review_kit_bridge does it)
  Send to review  pictures of the viewport as versions, made into one web page

A menu and not a window: it needs no Widget Blueprint and no compiled code, so the same files work in every Unreal 5.
Needs the Python Editor Script Plugin, review_kit_bridge.py beside this folder, and in this folder review_notes.py and
review_page.py (connect/apps) and template.html (the empty page), which the downloads and `review.mjs doctor --fix` put there.
Start it with:  import review_kit_panel; review_kit_panel.start()
Written from Epic's Python API reference and tested against a stand-in for the unreal module, not inside Unreal.
"""
import json
import os
import re
import time

import unreal

import review_kit_bridge as rk

from .review_notes import WORDS, answer_of, notes_of, one_line, read_files, reply_docs, time_words
from .review_page import image_review, option_ids, slug, write_page

HERE = os.path.dirname(os.path.abspath(__file__))
GUIDE = "https://github.com/Youtouch/BetterArtifacts/blob/main/docs/connect/engines.md"
BAR, MENU, GROUP = "LevelEditor.MainMenu.Tools", "BetterArtifactsFeedback", "BetterArtifacts"
SECTIONS = ("Feedback", "Notes", "Send", "Help")
FEEDBACK_END = ".feedback.json"
LOOK_EVERY = 3.0
SHOT_FRAMES = 600  # how long to wait for a screenshot
KEEP_PAGES = 30


class Problem(Exception):
    """A sentence for the person who chose the menu entry."""


# ---------- Unreal ----------

def tell(text):
    unreal.log("Review Kit: %s" % text)
    try:
        unreal.EditorDialog.show_message("Review", text, unreal.AppMsgType.OK)
    except Exception:  # no dialog, as on the command line: the log has it
        pass


def ask(title, text):
    return unreal.EditorDialog.show_message(title, text, unreal.AppMsgType.YES_NO) == unreal.AppReturnType.YES


_FORMS = {}


def form(title, fields):
    """Asks for text in a window of Unreal's own: fields is [(name, label, text now)]. Returns {name: text}, or None for Cancel."""
    names = tuple(f[0] for f in fields)
    if names not in _FORMS:
        body = {name: unreal.uproperty(str, meta={"DisplayName": label, "Category": "Review"}) for name, label, _ in fields}
        _FORMS[names] = unreal.uclass()(type("ReviewKitForm%d" % len(_FORMS), (unreal.Object,), body))
    thing = unreal.new_object(_FORMS[names])
    for name, _, now in fields:
        thing.set_editor_property(name, now)
    options = unreal.EditorDialogLibraryObjectDetailsViewOptions(show_object_name=False, allow_search=False, allow_resizing=True,
                                                                 min_width=520, min_height=140, value_column_width_ratio=0.75)
    if not unreal.EditorDialog.show_object_details_view(title, thing, options):
        return None
    return {name: one_line(thing.get_editor_property(name)) for name in names}


def level_path():
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    return world.get_path_name().split(".")[0] if world else ""


def is_level(path):
    """Levels are files like any other, but the asset functions don't take them."""
    return path.startswith("/Game/") and os.path.isfile(os.path.join(rk._root(), "Content", path[len("/Game/"):] + ".umap"))


def show(place):
    """Selects what a note is about: an asset (/Game/UI/WBP_HUD.HealthBar), or an actor of a level (/Game/Maps/Town#BP_Door,
    /Game/Maps/Town.Town:PersistentLevel.BP_Door_2). Raises a Problem that says why it couldn't."""
    text = place.replace("%20", " ").replace("%25", "%")
    path, _, inside = text.partition("#")
    if not path.startswith("/"):
        raise Problem('The page says "%s", which is not something in this project.' % text)
    in_level = re.match(r"^([^.:]+)(?:\.[^:]*)?:PersistentLevel\.([^.]+)", path)
    if in_level:
        path, inside = in_level.groups()
    asset = rk._split_src(path)[0]
    if is_level(asset):
        if level_path() != asset:
            # load_level drops unsaved changes, so they are offered for saving first
            if not ask("Review", "This note is about %s. Open that level?" % asset) or not unreal.EditorLoadingAndSavingUtils.save_dirty_packages_with_dialog(True, True):
                return
            if not unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).load_level(asset):
                raise Problem("%s didn't open. Open it yourself and choose the note again." % asset)
        if not inside:
            return
        actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
        want = inside.split("/")[-1].split(".")[0]
        found = [a for a in actors.get_all_level_actors() if want in (a.get_actor_label(), a.get_name())]
        if not found:
            raise Problem("%s is open, but it has no %s any more." % (asset, want))
        actors.set_selected_level_actors(found[:1])
        return
    if not unreal.EditorAssetLibrary.does_asset_exist(asset):
        raise Problem("%s isn't in this project." % asset)
    unreal.EditorAssetLibrary.sync_browser_to_objects([asset])


def preview(values):
    """What applying these values would do, without doing it: [(place, now, becomes, or None and why)]."""
    out = []
    for src, text in values.items():
        path, fields = rk._split_src(src)
        try:
            value = unreal.EditorAssetLibrary.load_asset(path)
            if not value or not fields:
                raise ValueError("isn't in this project")
            for f in fields:
                value = value.get_editor_property(f)
            out.append((src, rk._text(value), rk._text(rk._convert(str(text), value)), None))
        except Exception as e:  # Unreal raises its own kinds for a property that isn't there
            out.append((src, None, None, one_line(e)[:120] or "can't be set"))
    return out


# ---------- the menu ----------

class Panel:
    """The state behind the menu. Every entry calls press(n): Unreal menus run a line of Python, not a function."""

    def __init__(self):
        self.actions, self.fresh_names, self.looked, self.waiting, self.handle = [], 0, 0.0, None, None
        self.docs, self.notes, self.found = [], [], []
        self.state = {"files": [], "answers": {}, "versions": [], "title": "", "question": "", "round": 1, "pages": {}}
        self.added, self.read_already = False, {}

    # ----- kept in ReviewKit/notes.json, the same file as the Godot and Unity add-ons'

    def home(self, *more):
        return os.path.join(rk._root(), "ReviewKit", *more)

    def read(self):
        try:
            with open(self.home("notes.json"), encoding="utf-8") as f:
                kept = json.load(f)
        except (OSError, ValueError):
            return
        for k, v in self.state.items():
            if isinstance(kept, dict) and isinstance(kept.get(k), type(v)):
                self.state[k] = kept[k]
        self.state["versions"] = [v for v in self.state["versions"] if isinstance(v, dict) and os.path.isfile(str(v.get("file")))]
        files = [f for f in self.state["files"] if os.path.isfile(str(f))]
        try:
            if files:
                self.take(read_files(files))
        except ValueError:
            pass

    def keep(self):
        self.save("notes.json", json.dumps(self.state, ensure_ascii=False, indent=1))

    def save(self, name, text):
        path = self.home(*name.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        return path

    # ----- filling the menu

    def press(self, n):
        try:
            self.actions[n]()
        except (Problem, ValueError) as e:
            text = str(e)
            tell(text if text.endswith((".", "?")) else text + ".")
        except OSError as e:
            tell("%s can't be used: %s." % (e.filename or "A file", e.strerror or e))
        self.fill()

    def entry(self, menu, section, label, tip, action):
        self.actions.append(action)
        n = len(self.actions) - 1
        e = unreal.ToolMenuEntry(name="BetterArtifacts%d" % n, type=unreal.MultiBlockType.MENU_ENTRY)
        e.set_label(label)
        e.set_tool_tip(tip)
        e.set_string_command(unreal.ToolMenuStringCommandType.PYTHON, "", "import review_kit_panel; review_kit_panel.panel.press(%d)" % n)
        menu.add_menu_entry(section, e)

    def sub(self, menu, section, label, tip=""):
        self.fresh_names += 1  # a name used before would bring back what was in it
        return menu.add_sub_menu(MENU, section, "Sub%d" % self.fresh_names, label, tip)

    def fill(self):
        menus = unreal.ToolMenus.get()
        name = "%s.%s" % (BAR, MENU)
        if not self.added:
            bar = menus.extend_menu(BAR)
            bar.add_section(GROUP, "Review")  # beside the review window's own entry
            bar.add_sub_menu(MENU, GROUP, MENU, "Feedback and Pages", "Notes that came back from a review page, and pages to send")
            self.added = True
        menu = menus.extend_menu(name)
        for s in SECTIONS:
            menus.remove_section(name, s)
        self.actions = []
        self.fill_feedback(menu)
        if self.docs:
            self.fill_notes(menu)
        self.fill_send(menu)
        menu.add_section("Help", "")
        if rk._allowed():
            self.entry(menu, "Help", "Stop programs from using this editor", "An AI agent can ask this editor for values and pictures now. This ends it, for this project on this computer", lambda: self.programs(False))
        else:
            self.entry(menu, "Help", "Let programs use this editor", "So that an AI agent can ask it for values and pictures, for this project on this computer. It still asks you before anything is written", lambda: self.programs(True))
        self.entry(menu, "Help", "Open the guide", "Opens the guide in your web browser", lambda: unreal.SystemLibrary.launch_url(GUIDE))
        menus.refresh_all_widgets()

    def programs(self, yes):
        rk.start_inbox() if yes else rk.allow(False)
        self.fill()

    def fill_feedback(self, menu):
        menu.add_section("Feedback", "Feedback")
        sub = self.sub(menu, "Feedback", "Open feedback", "The feedback files reviewers sent you")
        sub.add_section("Found", "" if self.found else "Nothing found yet")
        for key, title, who, paths in self.found:
            self.entry(sub, "Found", title + (": " + ", ".join(who) if who else ""), "\n".join(paths), lambda paths=paths: self.open(paths))
        sub.add_section("Look", "")
        self.entry(sub, "Look", "Look in my Downloads folder", "Lists the feedback files a browser saved there", self.look_in_downloads)
        self.entry(sub, "Look", "Show the ReviewKit folder", "Feedback files you put there show up in this menu", self.show_folder)

    def fill_notes(self, menu):
        d = self.docs[0]
        who = sorted({n for x in self.docs for n in map(one_line, x["reviewers"] if isinstance(x.get("reviewers"), list) else [x.get("reviewer")]) if n})
        menu.add_section("Notes", "%s, round %s%s" % (one_line(d.get("title")) or d["review"], d.get("round", 1), ", from " + ", ".join(who) if who else ""))
        groups = {}
        for i, n in enumerate(self.notes):
            groups.setdefault(n["option"], []).append(i)
        for option, members in groups.items():
            left = sum(1 for i in members if not self.done(self.notes[i]))
            label = "On %s" % self.notes[members[0]]["label"] if option else "On the whole round"
            sub = self.sub(menu, "Notes", "%s (%s)" % (label, "%d to do" % left if left else "all done"))
            sub.add_section("Notes", "")
            for i in members:
                self.fill_note(sub, i)
        self.entry(menu, "Notes", "Write replies", "Saves a reply file for each reviewer. They open it on their page to see your answers", self.write_replies)
        for i, d in enumerate(self.docs):
            block = d.get("apply")
            if d.get("pick") and isinstance(block, dict) and block.get("set"):
                f = d["options"].get(str(d["pick"]))
                label = one_line(f.get("label")) if isinstance(f, dict) else ""
                name = one_line(d.get("reviewer"))
                self.entry(menu, "Notes", "Apply %s: %s..." % ("%s's pick" % name if name else "the pick", label or d["pick"]),
                           "Shows what would change in the assets, then writes it", lambda i=i, label=label: self.apply(i, label or str(self.docs[i]["pick"])))

    def fill_note(self, menu, i):
        n = self.notes[i]
        title = n["title"]
        line = "%s%s%s%s" % ("✓ " if self.done(n) else "", n["who"] + ": " if n["who"] else "", title, " (%s priority)" % n["priority"] if n["priority"] else "")
        whole = "\n".join([title, self.facts(n)] + ["%s: %s" % (who or "Reply", text) for who, text in n["replies"]])
        kept = self.state["answers"].get(n["key"], {}).get("text", "")
        sub = self.sub(menu, "Notes", line if len(line) <= 70 else line[:69].rstrip() + "…", whole)
        sub.add_section("Note", self.facts(n))
        if n["place"]:
            self.entry(sub, "Note", "Show it", "Selects %s" % n["place"], lambda: show(n["place"]))
        self.entry(sub, "Note", "Read it", "The whole note, with what people said under it", lambda: tell(whole + ("\n\nYour answer: " + kept if kept else "")))
        self.entry(sub, "Note", "Not done yet" if self.done(n) else "Mark as done", "", lambda: self.answer(n, not self.done(n), kept))
        self.entry(sub, "Note", "Change your answer..." if kept else "Answer...", kept or "Write something back to the reviewer", lambda: self.write_answer(n, title, kept))

    def facts(self, n):
        out = [WORDS[n["meaning"]]] + (["%s priority" % n["priority"]] if n["priority"] else []) + n["tags"]
        if n["times"]:
            out.append("at " + time_words(n["times"]))
        if n["also"]:
            options = self.docs[n["doc"]]["options"]
            out.append("also on " + ", ".join(one_line((options.get(o) or {}).get("label")) or o for o in n["also"]))
        return ", ".join(out) + (". From %s." % n["who"] if n["who"] else ".")

    def fill_send(self, menu):
        s = self.state
        menu.add_section("Send", "Send to review")
        self.entry(menu, "Send", "Take a picture of the viewport", "Adds what the level viewport shows as a version. The first one is Today, the others are what you propose", self.picture)
        if not s["versions"]:
            return
        sub = self.sub(menu, "Send", "Versions (%d)" % len(s["versions"]))
        for i, v in enumerate(s["versions"]):
            one = self.sub(sub, "Versions", v["name"] or "Untitled", v["file"])
            self.entry(one, "Version", "Rename...", "", lambda v=v: self.rename(v))
            if i:
                self.entry(one, "Version", "Move up", "The first one is Today", lambda i=i: self.move_up(i))
            self.entry(one, "Version", "Take it off the list", "The picture stays in ReviewKit/versions", lambda i=i: (s["versions"].pop(i), self.keep()))
        self.entry(menu, "Send", "Title and question...", s["title"] or "What the page is called, and what you want to know", self.name_page)
        self.entry(menu, "Send", "Make the page", "One HTML file with these versions. It opens in your browser; send it to anyone", self.make_page)

    # ----- feedback

    def look(self, folder=None, deep=True):
        """The feedback files in a folder, by round, the newest round first: [(key, title, [who], [path])]."""
        rounds = {}
        for at, folders, names in os.walk(folder or self.home()):
            in_db = at.replace("\\", "/").endswith("/db/feedback")  # what tools/serve.mjs saves has shorter names
            for name in sorted(names):
                if not (name.endswith(FEEDBACK_END) or (in_db and name.endswith(".json"))):
                    continue
                path = os.path.join(at, name)
                about = self.about(path)
                if not about:
                    continue
                key, title, who, when = about
                r = rounds.setdefault(key, {"title": title, "who": [], "paths": [], "when": 0})
                r["paths"].append(path)
                r["when"] = max(r["when"], when)
                if who and who not in r["who"]:
                    r["who"].append(who)
            if not deep:
                break
        newest = sorted(rounds.items(), key=lambda x: -x[1]["when"])[:12]
        return [(k, "%s, round %s" % (r["title"], k[1]), r["who"], r["paths"]) for k, r in newest]

    def about(self, path):
        """((review, round), title, who, when) of a sent feedback file, or None. Read once: they can be big, and this runs often."""
        try:
            when = os.path.getmtime(path)
            if self.read_already.get(path, (None,))[0] != when:
                self.read_already[path] = (when, None)
                d = read_files([path])[0]
                if d.get("status") != "draft":
                    self.read_already[path] = (when, ((str(d["review"]), d.get("round", 1)), one_line(d.get("title")) or str(d["review"]), one_line(d.get("reviewer")), when))
        except (ValueError, OSError):
            return None
        return self.read_already[path][1]

    def look_in_downloads(self):
        folder = os.path.join(os.path.expanduser("~"), "Downloads")
        there = self.look(folder, deep=False)
        if not there:
            raise Problem("There is no .feedback.json file in %s. You can also put the files in the ReviewKit folder of this project." % folder)
        self.found = there + [f for f in self.look() if f[0] not in [t[0] for t in there]]
        tell("%d review%s with feedback. Choose one in Review > Open feedback." % (len(there), "" if len(there) == 1 else "s"))

    def show_folder(self):
        os.makedirs(self.home(), exist_ok=True)
        unreal.SystemLibrary.launch_url(as_url(self.home()))

    def open(self, paths):
        read = read_files(paths)
        if self.docs and (self.docs[0]["review"], self.docs[0].get("round", 1)) == (read[0]["review"], read[0].get("round", 1)):
            both = [p for p in self.state["files"] if p not in paths and os.path.isfile(p)] + list(paths)  # another reviewer of the same round
            try:
                read = read_files(both)
                paths = both
            except ValueError:  # a merged file and one it doesn't have: what you opened now takes the place of the rest
                pass
        self.take(read)
        self.state["files"] = list(paths)
        # the next page you make is the round after the one these notes are about
        if slug(self.state["title"]) == read[0]["review"] and self.state["round"] == read[0].get("round", 1):
            self.state["round"] += 1
        self.keep()
        tell("%d note%s. They are in the Review menu, under the version they are on." % (len(self.notes), "" if len(self.notes) == 1 else "s"))

    def take(self, docs):
        self.docs, self.notes = docs, notes_of(docs)
        page = self.state["pages"].get("%s r%s" % (docs[0]["review"], docs[0].get("round", 1))) or {}
        for n in self.notes:
            d = docs[n["doc"]]
            f = d["options"].get(n["option"]) or {}
            n["key"] = "%s r%s %s %s" % (d["review"], d.get("round", 1), n["who"] if n["id"] else one_line(d.get("reviewer")), "%s/%s" % (n["option"], n["id"]) if n["id"] else n["ref"])
            if not n["place"] and n["option"]:  # a picture this menu took: it kept its level
                shot = (page.get("options") or {}).get(str(f.get("from") or n["option"])) or {}
                n["place"] = shot.get("scene", "")

    def done(self, n):
        return self.state["answers"].get(n["key"], {}).get("done", n["resolved"])

    def answer(self, n, done, text):
        self.state["answers"][n["key"]] = {"done": bool(done), "text": text}
        self.keep()

    def write_answer(self, n, title, kept):
        got = form("Answer: %s" % title[:80], [("answer", "Your answer", kept)])
        if got is not None:
            self.answer(n, self.done(n), got["answer"])

    def write_replies(self):
        answers = {}
        for n in self.notes:
            a = self.state["answers"].get(n["key"])
            if a and answer_of(a.get("done"), a.get("text")):
                answers[(n["doc"], n["ref"])] = answer_of(a.get("done"), a.get("text"))
        replies = reply_docs(self.docs, answers)
        if not replies:
            raise Problem("Mark a note as done or answer one first.")
        for name, doc in replies:
            self.save("replies/" + name, json.dumps(doc, ensure_ascii=False, indent=1))
        unreal.SystemLibrary.launch_url(as_url(self.home("replies")))
        tell("%s in ReviewKit/replies. Send %s: they drop it on their review page (or use its ··· menu, Open a feedback file) and see your answers." % (
            "%s is" % replies[0][0] if len(replies) == 1 else "%d reply files are" % len(replies), "it back" if len(replies) == 1 else "each reviewer theirs"))

    def apply(self, i, label):
        _, _, values, loose = rk._feedback_values(self.docs[i])
        lines, some = [], False
        for src, now, becomes, why in preview(values):
            some = some or (why is None and now != becomes)
            lines.append("%s: %s" % (src.rsplit("/", 1)[-1], "left as it is (%s)" % why if why else "%s → %s" % (now, becomes) if now != becomes else "%s already" % now))
        lines += ["%s: left for you, the page didn't say where it lives" % x for x in loose]
        if not some:
            raise Problem("\n".join(["Nothing would change."] + lines))
        shown = lines[:25] + (["...and %d more" % (len(lines) - 25)] if len(lines) > 25 else [])
        if not ask("Apply %s" % label, "%s\n\nWrite this into the assets and save them? One undo puts it all back." % "\n".join(shown)):
            return
        r = rk._cmd_apply({"feedback": self.docs[i], "confirm": False})
        if not r["ok"]:
            raise Problem(r["error"])
        left = ["%s: %s" % (s.get("src") or s.get("token"), s["why"]) for s in r["skipped"]]
        tell("\n".join(["%s is in the project: %d value%s written." % (label, len(r["applied"]), "" if len(r["applied"]) == 1 else "s")] + (["Left as they were:"] + left if left else [])))

    # ----- send to review

    def picture(self):
        os.makedirs(self.home("versions"), exist_ok=True)
        name = time.strftime("%Y%m%d-%H%M%S")
        while os.path.exists(self.home("versions", name + ".png")):
            name += "b"
        path = self.home("versions", name + ".png")
        rk.capture(path, 1920, 1080)
        self.waiting = [path, 0, -1]  # it lands some frames later: tick() picks it up

    def landed(self, path):
        with open(path, "rb") as f:
            head = f.read(24)
        size = [int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")] if head[12:16] == b"IHDR" else [1920, 1080]
        s = self.state
        v = {"name": "Version %d" % (len(s["versions"]) + 1) if s["versions"] else "Today", "file": path, "scene": level_path(), "size": size, "parts": {}}
        s["versions"].append(v)
        self.keep()
        self.fill()
        tell("The picture is in Review > Versions as %s. Change something and take another, or make the page." % v["name"])

    def rename(self, v):
        got = form("Name this version", [("version_name", "Name", v["name"])])
        if got and got["version_name"]:
            v["name"] = got["version_name"]
            self.keep()

    def move_up(self, i):
        v = self.state["versions"]
        v[i - 1], v[i] = v[i], v[i - 1]
        self.keep()

    def name_page(self):
        s = self.state
        got = form("The review page", [("page_title", "Title", s["title"] or self.usual_title()), ("question", "What do you want to know?", s["question"]), ("round_number", "Round", str(s["round"]))])
        if got is None:
            return False
        s["title"], s["question"] = got["page_title"], got["question"]
        s["round"] = max(1, int(got["round_number"])) if got["round_number"].isdigit() else s["round"]
        self.keep()
        return True

    @staticmethod
    def usual_title():
        return re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", level_path().rsplit("/", 1)[-1]).replace("_", " ").strip() or "Review"

    def make_page(self):
        s, template = self.state, next((p for p in (os.path.join(HERE, "template.html"), self.home("template.html")) if os.path.isfile(p)), None)
        if not template:
            raise Problem("The empty review page (template.html) isn't in %s. Install the plugin from its download, which has it." % HERE)
        if not s["title"] and not self.name_page():
            return
        title = s["title"] or self.usual_title()
        size = max((v["size"] for v in s["versions"]), key=lambda x: x[0] * x[1])
        spec, files = image_review(slug(title), title, [(v["name"] or "Untitled", v["file"]) for v in s["versions"]], s["question"], size=size, round=s["round"], fill=True)
        out = self.home("pages", "%s-r%d.html" % (spec["review"], s["round"]))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        write_page(template, out, spec, files)
        key = "%s r%d" % (spec["review"], s["round"])
        s["pages"].pop(key, None)
        s["pages"][key] = {"stage": list(size), "options": {oid: {"scene": v["scene"], "size": v["size"], "parts": {}} for oid, v in zip(option_ids(len(s["versions"])), s["versions"])}}
        while len(s["pages"]) > KEEP_PAGES:
            s["pages"].pop(next(iter(s["pages"])))
        self.keep()
        unreal.SystemLibrary.launch_url(as_url(out))
        tell("%s is in ReviewKit/pages (%.1f MB). Send that file to anyone; they send a feedback file back." % (os.path.basename(out), os.path.getsize(out) / 1e6))

    # ----- while the editor runs

    def tick(self, _delta=0.0):
        try:
            if self.waiting:
                path, frames, size = self.waiting
                now = os.path.getsize(path) if os.path.isfile(path) else -1
                if now > 0 and now == size:  # the same size two frames in a row: it's all there
                    self.waiting = None
                    self.landed(path)
                elif frames > SHOT_FRAMES:
                    self.waiting = None
                    tell("No picture came. Click in the level viewport and try again.")
                else:
                    self.waiting = [path, frames + 1, now]
            if time.time() - self.looked < LOOK_EVERY or not os.path.isdir(self.home()):
                return
            self.looked = time.time()
            found = self.look()
            if [f[0] for f in found if f not in self.found]:
                self.found = found + [f for f in self.found if f[0] not in [x[0] for x in found]]
                self.fill()
        except Exception as e:  # never stop the editor's tick
            self.waiting = None
            unreal.log_warning("Review Kit: %s" % e)


def as_url(path):
    from pathlib import Path
    return Path(path).absolute().as_uri()


panel = Panel()


def start():
    """Adds the menu. Safe to call twice."""
    stop()
    panel.read()
    panel.fill()
    panel.handle = unreal.register_slate_post_tick_callback(panel.tick)


def stop():
    if panel.handle is not None:
        unreal.unregister_slate_post_tick_callback(panel.handle)
        panel.handle = None
