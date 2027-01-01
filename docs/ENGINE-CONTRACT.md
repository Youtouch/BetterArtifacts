# What the review window needs of an engine

For whoever brings the [review window](UNREAL-EFFECTS.md) to another engine or editor. Unreal's add-on is the first one. The
review process itself doesn't know which engine it runs in: it asks for about forty small things, and this page says what they are.

> **State of it:** a real Godot 4.6 editor keeps to the contract for effects, scenes and gameplay values, checked with every change to this
> repository. Unreal's side keeps to it in a real Unreal 5.8.4 that draws in software, but for what is named in [the guide](UNREAL-EFFECTS.md), and to all of it on a stand-in for Unreal's Python. There is no window
> for Unity or Godot yet.

## Who does what

| The same everywhere, in `engines/window/review_kit_core` | The engine's own, in its add-on |
|---|---|
| The window's pages: frames, cameras, values, notes, versions | Showing the thing itself, at an exact frame |
| One review from opening to closing, kept on this computer | What is selected, and where the person looks from |
| Handing over, rounds, answers, whose turn it is | A few letters that say whether two computers have the same version |
| A live review between editors, and guests in a browser | Pictures through a camera |
| A studio's settings, checklists, limits, tracker and chat line | Reading, trying and writing values, as one undo step |
| Web pages for people without the engine, and the overview | The running game: stepping it, and each player's view |
| Review pages and texts that an agent made | Source control, and the project's own checks |

Nothing on the left imports an engine, and a test sees to it. Nothing on the right decides how a review works.

## Write an add-on

```python
from review_kit_core import engine
from review_kit_core.desk import Desk

class MyEngine(engine.Engine):      # everything the process asks of the editor
    name = "My Engine"
    sources = ("effect", "level")   # what it can review; the rest is left out of the window
    ...

class MyStage(engine.Stage):        # one review as it stands in the editor
    ...

engine.use(MyEngine())

class Window(Desk):                 # how a page is shown
    def show_page(self, address): ...
    def run_script(self, script): ...
```

Call `window.turn()` at every turn of the editor (it answers False when the window should be closed), and `window.take(line)` with each line the page writes to its console.
Every call is described where it is defined, in [`engine.py`](../engines/window/review_kit_core/engine.py). The smallest
complete add-on is [`paper.py`](../engines/window/example/paper.py): a folder of JSON files and a pencil, in 300 lines.

### Seven rules

1. **A frame is a frame.** `go(7)` gives the same picture whether it comes after 6 or after 30. That is what makes a note on frame 7 mean something to somebody else.
2. **Looking leaves nothing behind.** After `close()` the level, the assets and the list of unsaved files are as before. Trying a value never marks an asset changed. The process also closes and opens a review again when the asset was saved: `read()` then gives the new values, not the ones that were tried.
3. **Applying is one undo step**, and only the person saves. Putting things into the level and taking them out again leaves no step at all: undo goes on taking back what the person did. `write()` says which values did not get in and how to put them in by hand.
4. **Say no before, not halfway.** If somebody else has a file checked out, nothing is changed at all.
5. **Only plain data goes in and out**: texts, numbers, lists and dictionaries, and the bytes of a recording. So an add-on doesn't have to be in Python.
6. **Units and axes are yours.** A view is `{ at, turn, fov }`, or `{ at, turn, wide }` for a camera without perspective. The process stores it, sends it to a colleague's editor of the same kind, and never looks inside.
7. **What you don't have, you leave out.** No source control, no game to catch a shot from, no sounds: the window has no button for it.
8. **A caught game stands still between two frames.** `catch()` waits for an effect, or with `now` for nothing: then it takes the game from this very moment, from every player's screen and from a few cameras of your choice, and says nothing of values.

### Gameplay values

`source: "data"` is a review of numbers, switches, colors, choices and texts (a choice has the kind `choice`, and all that it can be in `options`): nothing stands in the level, and the running game shows what they do. `values()` finds them, each by its full
address, and `try_values()` puts them where the game reads them. Where a game can't have them yet, `waits()` says why and what to do. `selected()` is asked while a game
runs too, and `also: ["data"]` offers the values of something that can be looked at as well.

`keep_lists({ name: [assets] })` is told where the team's reviews stand whenever that changes, for an engine whose asset browser can show lists of its own.

### What changed since

With every hand over goes a list of how it is: the values, `marks()` with a few letters for each file behind the asset, and for a level `standing()`, with a name, a
place and a look for everything in it. Two of them side by side say what changed, so no engine has to open an older version for that. `under()` says which of them a spot of a picture shows, and `go_to()` puts one of them in front of the
person. All three are optional.

### What it costs, other ways to show it, and other places
`Stage.counts()` says how many particles each part of the thing under review has on the frames that were seen, and the window makes the count in the
bar, the table and the limit from it. `Stage.ways()` names the engine's own views of what costs, like overdraw, and `see(way)` switches to one and back.
A way with `quality: True` is the thing as players with other settings have it. It has other counts, so the table keeps them apart and shows them beside each other.
`Stage.stand(place)` puts the thing somewhere else in the level, for the kinds named in `Stage.STANDS`; each place is a camera of the review with a
`stand`, so nothing else changes. `Stage.even(view, was)` gives such places with a light that is the same on every computer, for an engine that can make one. All of them are optional: without one, the window leaves its button out.

### When the engine isn't ready

An engine that still has to compile or load something says so in `again()`. The core then calls `go()` once a second until it is ready, takes no picture before that, and shows the person what `waits()`
says. Optional.

### An earlier one beside today's

Where an engine can open a file of an asset as it was before beside today's, `earlier(asset, id)` says where that file has to lie and by which name `stage()` opens it from there, and `file_of(asset)` where today's is. The core
gets the file from Perforce or Git, takes its pictures on the same frames and cameras, and keeps them as a version. It has to be another asset that nobody else sees, and today's may not notice. Optional.

An engine with a window of its own for what is different between two assets, like the nodes of two graphs, sets `compares` and opens it in `differences(old, new, was)`. The page then offers it for each
earlier one, also to whoever only looks, and for gameplay values. Optional.

### The logic of an asset

`graphs(asset, folder)` gives the graphs of an asset that has some, as it is at this moment, saved or not: a list of `{ name, nodes, links }`. A node has an `id` that stays the same, a title `t`, a kind `k`, a place `x`, `y` and its pins `in` and
`out`; a link is `[node, pin, node, pin]`. `review_kit_core/graphs.py` has the whole form. The core draws them as views of the review, cuts large ones into pages, compares them with an earlier file and with the last round, and hands
them over, so whoever reads them needs no engine. Optional: without it there are no such views.

`facts(asset, folder)`, with `tells` set, gives all that somebody set in an asset, each thing as a person knows it: `[("Sparks, Spawn Rate", [("Spawn Rate", "50")])]`. The core asks for it when somebody presses **What changed**, asks it again for the file that
Perforce or Git had last, and says what differs: *Spawn Rate: 50, was 30*. Leave out what the engine keeps for itself, like a number that is another one with every save: whoever reads the list takes each line for something that a colleague did. Optional.

### How a model is made

`layout(asset, folder)` gives the triangles of a model with their places in the texture, for each part that has a material of its own, and the size of that texture. The core draws them as one more view, works out how many points of the texture there are on a centimeter,
holds that against the studio's limits and hands it over. Optional. Other ways to look at it, like its collision, are `ways()` of the stage.

### Several at once

`things()` gives everything that is selected, each in the form `selected()` has, to be handed over together with a review for each, and `things(files)` the
assets in these files, which source control says a person changed. Leave out what can't be reviewed. Without it the window has no button for either. `several` in `selected()` says how many `things()` would
give, so that nothing has to be loaded to show the button.

### What a studio adds itself

[Extensions](UNREAL-EXTEND.md) are loaded and asked by the core: kinds of asset, values, checks, reviewers and rules work in every engine whose add-on runs it. `extensions` names the folders they lie in, `selected()` and the like say in `kinds`
what an asset's class is called and what it comes from, and `thing(asset)` gives what `selected()` would for one asset by its address. A stage may ask `extend.builder(setup)` for something that only an extension can show, and then
calls its `build` and `step`. All optional.

### Addresses

An asset is called what the engine calls it, as in the `~path` of [any review page](ENGINES.md#what-path-means). A value is one
of the asset's own (`User.Width`, `Material.Tint`) or has a full address.

| | An asset | A value in another asset |
|---|---|---|
| Unreal | `/Game/FX/NS_Trail` | `/Game/Weapons/DA_Trail.Speed` |
| Unity | `Assets/FX/Trail.prefab` | `Assets/Weapons/Trail.asset#speed` |
| Godot | `res://fx/trail.tscn` | `res://weapons/trail.tres#resource:speed` |

### In another language

The shared part is Python, and an add-on doesn't have to be. [`wire.py`](../engines/window/review_kit_core/wire.py) has the same
calls as one line of JSON each, over a connection that never leaves the computer. Godot's side of the test is written in
GDScript that way, in 300 lines: [`driver.gd`](../engines/godot/tests/contract/addons/contract/driver.gd).

## Try it: the test of the contract

`conform.py` asks an engine for all of it and prints one line for each thing: `ok`, `NO` with why, or `skipped`.

```
$ python3 engines/window/example/try.py
ok      effect: the same moment twice is the same picture
ok      effect: another frame is another picture
ok      effect: back to a frame from a later one
ok      effect: a value in another asset changes the picture
ok      effect: leaves nothing behind
ok      effect: what it wrote is there, and it says what is not: 2 of 2
ok      effect: one undo takes it back
```

Give it your engine and a `Bench`: a small project with an asset for each kind of review, how to press undo and fire the
gun, and how to make a step that a person could have made (`own_step`), which undo has to find again after a review. An add-on is ready when no line says `NO`. Its lines name nothing of a project. **Check this Unreal** in the window runs
the part of it that writes nothing.

For an add-on at the other end of a line, name the program to start: `python3 -m review_kit_core.wire <folder> <editor> <its project>`.

## The same calls in Unity and Godot

From their own documentation, to be sure that nothing here only makes sense in Unreal.

| What is asked | Unreal | Unity | Godot |
|---|---|---|---|
| An effect at frame 7 | `AdvanceSimulation` on a paused Niagara component | `ParticleSystem.Simulate(t, true, restart: true, fixedTimeStep)` with a set `randomSeed`; `VisualEffect.Simulate` | `restart(keep_seed)`, then `request_particles_process(t)` with `use_fixed_seed` |
| An animation at frame 7 | A skeletal mesh component's position | `AnimationMode.SampleAnimationClip`, which puts everything back when it stops | `AnimationPlayer.seek(t, true)` |
| A copy nobody saves | A transient actor | An object with `HideFlags.HideAndDontSave` | A node without an owner |
| A picture through a camera | `take_high_res_screenshot` | `Camera.Render` into a `RenderTexture` | A `SubViewport`'s texture |
| Where the person looks from | `get_level_viewport_camera_info` | `SceneView.lastActiveSceneView` | `EditorInterface.get_editor_viewport_3d().get_camera_3d()` |
| One undo step | `ScopedEditorTransaction` | `Undo.RecordObject`, `Undo.CollapseUndoOperations` | `EditorUndoRedoManager.create_action` |
| What an asset uses | The asset registry | `AssetDatabase.GetDependencies` | `ResourceLoader.get_dependencies` |
| Every player of a running game | All of them in the editor's process, stepped together | Up to four with Multiplayer Play Mode, each in an editor instance of its own | Each game is a program of its own, which talks to the editor through `EditorDebuggerPlugin` |
| A value that the running game reads | The same asset in memory; a data table only between two games | A `ScriptableObject` is the same object in Play mode; `EditorUtility.SetDirty` stays out of it | A message to the game with `EditorDebuggerSession.send_message` |
| A question | A dialog that waits | `EditorUtility.DisplayDialog`, which waits | A dialog that answers later: so `ask()` takes what to do then |
| The page beside the viewport | The Web Browser widget | No web view of its own: the page opens in a browser | No web view of its own: the page opens in a browser |
| Python in the editor | Built in | Its Python package is deprecated since Unity 6.1 | None |

## What a window for Unity or Godot would take

- **For both:** a place for the shared part to run. The add-on would start it beside the editor, with a small Python that comes along, and talk to it over the line above. The page opens in a web browser next to the editor, as neither has a web view of its own.
- **Godot:** effects, scenes and the values of a resource are answered already, by the test. To add: those values in the running game, animations, materials, textures and sounds, values in scenes that aren't open, and shots from the running game, which is a program of its own and would talk to the editor through its debugger.
- **Unity:** the same list in C#. Values, undo and pictures are in the [Unity package](../engines/unity) already. Shots from more than one player need each player's editor instance to take its own pictures.

Two things that only a real Godot told us: with no time at all to process, sparks from the frame before stay on screen, and an
editor in which nothing changes doesn't draw, so a picture has to ask for it.
