# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What the review process needs of an engine, and nothing more: the contract. In words: docs/ENGINE-CONTRACT.md.

An add-on writes an Engine and hands it over once, with use(). Everything else in this folder asks ENGINE and never the
engine itself. What goes in and out is plain data (texts, numbers, lists and dictionaries that JSON can write, and the bytes
of a recording), so an add-on in another language can answer over a line of JSON. conform.py asks an engine all of it and
says what is missing.

  asset   the engine's own address of something in the project, as in a review page's ~path: /Game/FX/NS_Trail in Unreal,
          Assets/FX/Trail.prefab in Unity, res://fx/trail.tscn in Godot
  value   one of the asset's own is called by its group and name, like User.Width or Material.Tint; any other one by its full
          address: /Game/FX/DA_Trail.Width, Assets/FX/Trail.asset#width, res://fx/trail.tres#resource:width
  view    { at: [x, y, z], turn: [a, b, c], fov } or { at, turn, wide } for a camera without perspective, in the engine's own
          units and order. The process keeps it and gives it back, and never looks inside
  camera  { id, name, from, on, view }, with actor for one that stands in the level and may move, or screen: [wide, high] for
          a size of screen
"""


from . import setup


class Stage:
    """One review as it stands in the editor: what is under review, its cameras, and the values being tried. Nothing of it is
    ever saved, and close() leaves the project and the level as they were."""

    def __init__(self, setup):
        self.setup = setup

    # ---------- in and out ----------
    def open(self):
        """Puts what the review is about in the level, or makes it ready to be drawn. Raises Problem."""
        raise NotImplementedError

    def close(self):
        """Takes away all that open() and the calls below did."""
        raise NotImplementedError

    def know(self, setup):
        """The review changed: other cameras, values, frames or a path. What is on screen is drawn again at the next go()."""
        self.setup = setup

    def settle(self, fresh):
        """What there is to know once it is open, for the setup: { about, frames, fps, at, compare: { id: { about } }, … }.
        fresh: the review is new, so its length counts."""
        return {}

    def turn_to(self, version):
        """With more than one asset in a review: the one that this version shows in sight, the others out of it."""

    # ---------- a moment of it ----------
    def go(self, frame, values, flight, version=None):
        """To exactly this frame with these values, wherever it was before: the same call always gives the same picture.
        flight: { speed, distance, lead } of something that flies, or an empty one."""
        raise NotImplementedError

    def ways(self):
        """[{ id, name, hint }]: other ways in which the editor can show what is under review, like where it is drawn over itself. quality: True
        where it is how players have it with other settings, so that counts() says something else."""
        return []

    def see(self, way):
        """Shows it in one of these ways, in the editor's own view and in the pictures. None: as it was before. close() does that too.
        Returns a sentence for the person where something is left for them to do."""

    STANDS = ()  # the kinds of review whose subject stand() can put somewhere else

    even = None  # where the engine can: even(view, was) gives [{ id, name, view, stand }], places with a light that is the same on every
    # computer, each seen as `view` sees what stands at `was`. What the engine has to know of that light is in stand["light"]: { id, far }

    def stand(self, place):
        """What is under review stands there from now on, { at, turn }, as it was never anywhere else: the next go() says at which moment. None: in
        the review's own place. Called before each go(), so the same place again costs nothing."""

    def passes(self, before, frame, values):
        """It plays, and went from one frame to another: what makes a sound in between is heard. For a setup with sounds: True."""

    def counts(self):
        """What the moments cost: { "18": { a part of it: how many particles it has } }, by frame, of the frames that were seen with the values of the
        last go(). Another set of values gives another dict. None where the engine can't tell."""
        return None

    def cameras(self):
        """The cameras a new review starts with: the ones in the level, or some placed around what is under review."""
        return []

    def usual(self):
        """Only the ones that are placed for you, for where it stands now."""
        return []

    def view_of(self, camera):
        """Where a camera is now, by its id. None when it is gone."""
        raise NotImplementedError

    def look(self, camera, again=False):
        """The editor's own view through a camera, by its id. None gives the view back to the person. again: a picture was taken, which can
        have moved the view. Somebody who had flown away from the camera meanwhile stays where they were."""

    def picture(self, camera, file, size):
        """Starts a picture through a camera into a .png. The person's own view and selection don't show in it."""
        raise NotImplementedError

    def drawn(self):
        """Whether the last picture is done."""
        return True

    def plain_picture(self, camera, file, size):
        """The same picture another way, at once, for when picture() gave none. Raises Problem where there is none."""
        raise NotImplementedError

    def size_words(self, wide, high):
        """What a size of screen means here, like "3840 x 2160, interface at 200%"."""
        return "%d × %d" % (wide, high)

    # ---------- its values ----------
    def values(self, version, folder):
        """[{ name, kind, value, on }] of all it has that a person may try, found without anybody typing a name. on: whether it
        is ready to change from the start. folder: room for files on the way. version: None for the one in sight."""
        return []

    def read(self, name):
        """(kind, value) of a value as the project has it, or None. For a choice: ("choice", value, all that it can be)."""
        raise NotImplementedError

    def now(self, name, otherwise):
        """The same for a value in another asset, also while this review tries another one in it."""
        got = self.read(name)
        return got[1] if got else otherwise

    def try_values(self, values):
        """Values in other assets, tried in memory only. The ones of its own go with go()."""

    def restore(self):
        """Puts back what try_values() changed."""

    def guard(self, last=False):
        """Asked twice a second while values are tried: did one of them get out of memory? [{ asset, is, values }], each once.
        is "open": the asset has changes nobody saved, so a save now would take the tried values along. is "saved": that
        happened. values: { name: (was, tried) }. last: the review is about to close, so nothing can wait. An engine whose tried values can't be saved has nothing to say here."""
        return []

    def take_out(self, asset):
        """After "saved": puts what was there back into the asset and saves it again. False when it could not be saved now: then
        it is there, as a change to save. The review goes on trying its values."""

    def leave_in(self, asset):
        """After "saved": the person wants them in the project, so that is what the project has from now on."""

    def again(self):
        """Whether the engine wasn't ready to show what go() asked for, and go() has to be called again: every second, until this is False.
        soon: True where it will be ready in the editor's next turns, so that nobody waits a second for it."""
        return False

    soon = False

    def waits(self):
        """Why the running game doesn't have the values of the last go() yet, and what to do for it, or why again() is True. Else ""."""
        return ""

    def write(self, version, values, title):
        """Into the project as one undo step, saved by nobody but the person. Checks files out first, and raises Problem before
        anything changed where it may not. Returns { left: [names that did not get in], where, how }: how a person does those."""
        raise NotImplementedError

    # ---------- a sound or a picture, which has no place in the level ----------
    def pieces(self):
        """[{ id, asset, label }] of the recordings or pictures in this review."""
        return []

    def media(self, piece, base):
        """{ raw, ending, about } of one: a .wav, .png or .jpg. None for a sound that has to be played to be heard.
        base: a file name without its ending, for a file on the way."""
        return None

    def record(self, piece, values, folder, longest):
        """Plays one with these values and records it. Gives something with tick(), done, raw (a .wav) and stop()."""
        raise NotImplementedError


class Control:
    """The project's source control, as the engine knows it."""

    name = "source control"
    pushes = False     # what is submitted still has to be pushed, as in Git
    in_parts = False   # it can get one folder's latest and leave the rest alone

    def reach(self):
        """How the p4 command reaches the server, as it takes it (["-p", "server:1666"]), where the engine knows it. See proof.py."""
        return []

    def not_submitted(self, assets):
        """Which of these assets the others don't have as they are here."""
        return []

    def add(self, files):
        """Marks new files for add. Returns what went wrong, or "" """
        raise NotImplementedError

    def submit(self, files, words):
        raise NotImplementedError

    def latest(self, folder):
        raise NotImplementedError


class Engine:
    name = "The engine"
    example = "/Game/Weapons/DA_Trail.Speed"  # how the address of a value in another asset looks
    extensions = ("ReviewKit/extensions",)    # where a studio's own additions are, from the project's folder (extend.py). ** is any folder
    sources = ()                              # what it can review: the names in setup.SOURCES

    # ---------- the editor ----------
    def project(self):
        """{ name, folder, saved }. saved: a folder for what belongs to this computer only."""
        raise NotImplementedError

    def user(self):
        """What the person is called on this computer, or ""."""
        return ""

    def language(self):
        """The language the editor is in, like "ja" or "pt-BR". The window follows it where it has the words (speak.py)."""
        return ""

    def log(self, text, bad=False):
        raise NotImplementedError

    def ask(self, title, text, then):
        """A question with yes and no, in the engine's own way. then(True or False), at once or whenever the person answers."""
        raise NotImplementedError

    def show(self, address):
        """A web page or a folder, in the program the computer has for it."""

    # ---------- what there is ----------
    def selected(self):
        """{ source, asset, name, title, at, turn, more } of what is selected, or else of the open level. Asked twice a second, also
        while a game runs, so nothing is loaded for it. also: ["data"] where it can be reviewed for its values too. kinds: the names of its class and of those it comes from, for a studio's own kinds (extend.py). several: how many things() would give, where it can tell. opens: True where only chosen() can tell what it shows.
        passed: { name, closed } of what is selected but can't be reviewed by itself, where the level is offered instead; closed: it is a level that isn't open. more: { compare: [{ id, label, asset, about, values }] } or { sheet: [assets] }, and what the
        engine itself wants to find in the setup. Raises Problem with what to select."""
        raise NotImplementedError

    def chosen(self, source=None):
        """The same when the person presses Review: now it may load the asset to look closer. source: the one they want of also."""
        return self.selected()

    def things(self, files=None):
        """The same for several at once, each to be a review by itself: [{ source, asset, name, title, at, turn, more }]. files: the ones
        in these files of the project, or else what is selected. What can't be reviewed here is left out. [] where the engine can't tell."""
        return []

    def thing(self, asset, source=None):
        """The same for one asset by its address, or None when it can't be reviewed. source: how it is wanted, where it isn't the usual way."""
        return None

    def exists(self, asset):
        raise NotImplementedError

    def level(self):
        """{ asset, name } of the open level or scene."""
        raise NotImplementedError

    def view(self):
        """Where the person looks from now."""
        raise NotImplementedError

    def cameras(self):
        """The cameras in the open level."""
        return []

    def bring_here(self, setup):
        """{ at, turn, cameras } that put a review from another level in front of the person."""
        return {}

    def mark(self, asset, here=False):
        """A few letters that are the same on two computers when the asset and all it uses are. None when something of it isn't
        saved. here: also only in the same level."""
        raise NotImplementedError

    def marks(self, asset):
        """{ asset: a few letters } of the asset and each it uses: which of them was saved again since? What isn't saved now has other letters too."""
        return {}

    def keep_lists(self, lists):
        """{ name: [assets] }: where the team's reviews stand, as lists that the engine's own asset browser shows to this person alone. An
        engine without such lists leaves it out."""

    def standing(self):
        """{ id: { name, what, at, turn, size } } of all that stands in the open level, or {} where nobody can tell. The id is the same on every
        computer and after a new start; what is the asset it shows, or its kind."""
        return {}

    def file_of(self, asset):
        """The file of an asset on the disk, or None."""
        return None

    def earlier(self, asset, id):
        """Where a file of this asset as it was before has to be put, and by which name stage() opens it from there: (file, asset).
        It has to be another asset than today's, that nobody else sees. None: this engine can't open two of them."""
        return None

    textures = False  # whether chosen("picture") can give a picture of the project as a reference
    compares = False  # whether differences() shows something

    def differences(self, old, new, was):
        """Opens the engine's own window with what is different between two assets of one kind, like the nodes of two graphs. old is the
        one that earlier() named. was: { name, by, when } of it, for the window's title. Raises Problem where there is none for this kind."""
        raise setup.Problem("This can't be shown here")

    def graphs(self, asset, folder):
        """The logic of an asset as it is now, saved or not: [{ name, nodes, links }], one for each graph, in the order a person looks for them.
        node: { id: the same one tomorrow, t: its title, s: a second line, k: one of graphs.KINDS, x, y, in: [pin], out: [pin] }, with c: what somebody
        wrote on it, off: True where it doesn't run, and w, h, color for a comment. pin: { id, n: its name, t: what goes through, g: the same in general, one of graphs.FLOWS, v: what is typed into it }.
        link: [node, its out pin, node, its in pin], by their ids. folder: room for files on the way. None or []: it has none."""
        return None

    tells = False  # whether facts() knows something

    def facts(self, asset, folder):
        """All that is set in an asset other than it comes with the engine, for who wants to know in words what changed in it:
        [(part, [(name, value)])], each of them as a person knows it, like ("Sparks, Spawn Rate", [("Spawn Rate", "50")]). The same names tomorrow.
        What graphs() tells is left out. folder: room for files on the way. None or []: nothing is known."""
        return None

    def layout(self, asset, folder):
        """How a model lies in its texture, where the engine can tell, as it is now: [{ name: of a part with a material of its own, points: [(x, y, z)], corners: [an
        index into points and places for each corner of each triangle, three by three], places: [(u, v)], 0 to 1 across the texture and down, texture: (wide, high, name) of the
        largest texture on it, or None }]. The points in centimeters. folder: room for files on the way. None: it can't be told."""
        return None

    opens = False  # whether open_it() does something

    def open_it(self, asset):
        """Opens an asset in the engine's own editor for its kind, for whoever wants to see more of it than values. Raises Problem where there is none."""
        raise setup.Problem("This can't be shown here")

    def go_to(self, id, view=None):
        """Selects one of standing() and puts it in front of the person, or the person where view is. id: None for the view alone.
        Raises Problem when it isn't there."""
        raise setup.Problem("This can't be shown here")

    def under(self, view, x, y, shape):
        """What a spot of a picture shows: { id (of standing()), name, at }, or None where nothing solid is. x, y: 0 to 1 from the
        left and the top. shape: how many times as wide as high the picture is."""
        return None

    def not_saved(self, asset):
        """The names of what this asset uses, itself too, that has changes nobody saved."""
        return []

    def uses(self, asset):
        """The asset and everything of the project it uses."""
        return [asset]

    # ---------- a review ----------
    def stage(self, setup):
        raise NotImplementedError

    def hint(self, source):
        """Where the names of its values come from, for a person who adds one."""
        return ""

    def smaller(self, png, keep=False):
        """The picture as a .jpg beside it, or the .png where that can't be made. Returns the path."""
        return png

    # ---------- the running game ----------
    def game(self):
        """{ running: [a name for each running game or player], words, warn }. warn: why not every player can be caught."""
        return {"running": [], "words": "", "warn": ""}

    def start_game(self):
        """Starts the game the way the person has set it."""

    def watch(self):
        """Something with new(): [{ asset, name }] of the effects that started since the last time."""
        raise NotImplementedError

    def catch(self, asset, folder, frames, fps, size, values=None, kinds=None, now=False):
        """now: waits for nothing and takes the game from this very moment, whatever happens in it; asset is then the level's, and found
        the same. Otherwise it waits for an effect to start (this one, or any for None), then steps the game frame by frame and takes pictures for each
        player and camera. Gives something with tick(), done, state, frame, frames, fps, found (the asset), folder,
        views [{ id, name, from, player }], files { "camera-000": file }, players, values(), read(name) and forget()."""
        raise NotImplementedError

    # ---------- the project ----------
    def write(self, values, title):
        """Values by their full addresses, as one undo step. Returns the names that did not get in."""
        raise NotImplementedError

    def page_values(self, doc):
        """(the version's label, { address: value }, [what can't be written]) of the feedback of any review page."""
        return "", {}, []

    def check_out(self, files):
        """Makes assets or files ready to change. Raises Problem, before anything changed, where someone else has one."""

    def control(self):
        """A Control, or None where there is none."""
        return None

    def measured(self, asset):
        """{ triangles, vertices, materials, texture, memory, instructions, samplers, seconds }: the ones that make sense for it. What moves is counted by Stage.counts()."""
        return {}

    def validate(self, asset):
        """What the project's own rules say: { looked, bad: [...], warn: [...] }. None when the asset is gone."""
        return {"looked": False, "bad": [], "warn": []}

    def check(self, folder, report, agent, say):
        """The engine's own check of itself, if it has one: something with tick(), done, bad, close() and game_over()."""
        return None


class _Here:
    """The engine this runs in. It is there before the add-on is, so the rest of the process can name it."""

    def __init__(self):
        self.it = None

    def __getattr__(self, name):
        return getattr(self.__dict__["it"] or _none(), name)


def _none():
    raise RuntimeError("no engine yet: the add-on calls engine.use() first")


ENGINE = _Here()


def use(engine):
    """The add-on's one call, before anything else of the process."""
    ENGINE.it = engine
    setup.ENGINE.update(name=engine.name, example=engine.example)
    return engine
