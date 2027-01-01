# Make the review window your studio's

For the tools programmer or technical artist of a studio whose assets, values and rules aren't like everybody's. The
[review window](UNREAL-REVIEW.md) reviews the assets of any project as they are. With a small Python file in your own project it also knows *your* kinds of asset.

> **How far it has been tried:** the two examples ran in a real Unreal 5.8.4 for Linux, drawn in software, with a weapon class made in the editor: its model and values, the studio's own values, a preview stepped by the frame,
> the check, the rule for approvals, and an extension with a mistake in it. Not yet on Windows or in a studio's own project.

You can add:

| | What for |
| --- | --- |
| [A kind of asset](#a-kind-of-asset) | A weapon definition opens as its model, with its damage and spread beside it |
| [Something only you can show](#something-only-you-can-show) | A muzzle flash on the gun it belongs to, frame by frame |
| [Values from elsewhere](#values-from-elsewhere) | Numbers in a file, a database or a service of yours, as sliders that people try |
| [A check](#a-check) | What has to be right before somebody approves it |
| [Who is asked](#who-is-asked-and-what-an-approval-needs) | Kim for weapons, and Sam after Kim for bosses |
| [What an approval needs](#who-is-asked-and-what-an-approval-needs) | No weapon goes in without a task, however often it was approved |
| [What else happens](#what-else-has-to-happen) | Your build, your chat, your dashboard hears of each answer |

Much needs no code at all: reviewers, checklists, limits, values, sizes of screen and approvals for a folder are in [one settings file](UNREAL-STUDIO.md#one-settings-file-for-everybody). And the window asks
your **Data Validation** rules already, so a rule that you have there needs nothing here.

## Start

1. Make the folder `Content/Python/review_extensions` in your project, or in one of your plugins. Unreal looks for Python in those places already.
2. Put a `.py` file in it. Two to begin with are in the add-on's `Examples/review_extensions`: [weapons.py](../engines/unreal/examples/review_extensions/weapons.py) and [rules.py](../engines/unreal/examples/review_extensions/rules.py).
3. Open the review window. While you are on its first page it takes a file again a few seconds after you save it, so there is nothing to restart.
4. Submit the folder. Everybody has it with their next sync.

An update of the review window replaces its own folder and never touches yours. A file whose name starts with `_` isn't loaded by itself: put there what several of them share, and take it with
`from review_extensions import _tables`. A change in such a file counts once the editor is started again.

```python
from review_kit_core import extend

@extend.check("Tracer budget", folder="/Game/FX")
def tracer(asset):
    if too_many(asset):
        yield "it has more than 200 particles on screen"
```

`folder` can stand on each of them: a folder like `/Game/Weapons`, or a list. Without it, it is for every asset. An asset is always given by its address, like `/Game/Weapons/WD_Rifle`.

## A kind of asset

```python
@extend.asset("Weapon", classes=["WeaponDefinition"])
def weapon(asset):
    mesh = unreal.load_asset(asset).get_editor_property("Mesh")
    return {
        "show": mesh.get_path_name().split(".")[0],
        "values": [asset + ".Damage", asset + ".Spread"],
        "question": "Does this weapon look and feel right?",
    }
```

Select a weapon, press **Review it**, and its model is there with two sliders of the weapon itself. The approval is for the weapon's file and the model's.

`classes` are names of its class, or of one that it comes from: a C++ class without its `U`, or a Blueprint's name. Use `match` for what no class tells: `match=lambda asset: "/Boss/" in asset`. Where several fit,
one with `match` is asked first.

What you give back, all of it optional:

| | |
| --- | --- |
| `show` | The address of the asset to show: a model, an effect, an animation, a sequence, an interface screen, a sound, anything. Without it the asset itself is shown |
| `values` | Values that are always there to try, by their address: `/Game/Weapons/WD_Rifle.Damage`, `….Recoil.Up` in a struct, `….Falloff.2` in a list, `….DamageByType.Fire` in a map |
| `group` | More assets whose values belong to it, like the row of a table behind an enemy: all their numbers are there to try, and an approval is for them too |
| `question` | What the reviewer is asked |
| `about` | One line on it, in place of the kind's name |

Several weapons picked together stand side by side, each with its own numbers. What can't stand together, like a weapon and a level, opens the first one, and the window says so.

A line of dialogue that opens as its recording, and an enemy whose numbers are in a table, are as short:

```python
@extend.asset("Line of dialogue", classes=["DialogueLine"], folder=["/Story", "/Game/Story"])
def line(asset):
    voice = unreal.load_asset(asset).get_editor_property("Voice")
    if not voice:
        raise extend.Problem("Nobody has recorded this line yet.")
    return {"show": voice.get_path_name().split(".")[0], "values": [asset + ".Pause"], "question": "Does it sound like her?"}

@extend.asset("Enemy", classes=["EnemyBase"])
def enemy(asset):
    return {"group": ["/Game/Data/DT_Enemies"]}
```

`/Story` is a plugin's own folder: assets in a plugin begin with its name.

Give back `None`, and it is reviewed as if you had said nothing. To stop with a sentence for the person, `raise extend.Problem("This weapon has no model yet.")`.

## Something only you can show

Over a class with `build` and `step`, you put things in the level yourself:

```python
@extend.asset("Muzzle flash", classes=["MuzzleFlashSet"])
class MuzzleFlash:
    frames, fps = 30, 60

    def build(self, asset, at, turn):
        """Once, when it opens. Give back the actor, or a list of them."""
        return [review_window.place(model_of(asset), at, turn)]

    def step(self, actors, frame, seconds, values):
        """To exactly this frame."""

    def values(self, asset):
        """Optional: addresses of values to try."""
        return [asset + ".Scale"]
```

The window does the rest: four cameras around it, playing and stepping, pictures of each frame, notes, versions, the hand over, and taking it out of the level again.

- `review_window.place(asset_or_class, at, turn)` puts something in the level that is never saved with it. Use that and not Unreal's own calls, or somebody submits your preview with the level.
- The same frame has to give the same picture, whichever one was shown before. So compute everything from `frame`, and add up nothing.
- When a value of an asset changes, `build` is called again.

A colleague who opens such a review needs the extension too. If theirs is older, the window says so. Kinds with `show` open for everybody, with it or without.

## Values from elsewhere

```python
@extend.values("Balance", folder="/Game/Weapons")
class Balance:
    def find(self, asset):
        row = my_table()[asset]
        return [extend.Value("Price", row["price"], lo=0, hi=5000, help="In the shop, in coins"),
                extend.Value("Rarity", row["rarity"], options=["Common", "Rare", "Legendary"])]

    def put(self, asset, name, value):
        """Somebody moved the slider: try it, and change no file."""

    def write(self, asset, values):
        """Apply was pressed: { "Price": 900 } goes into the project."""
```

A value is a number, a whole number, a switch, a text or a color (`"#ff8800"`), and `options` makes it a choice. When the review closes, `put` is called once more with what was there at first. They take part in everything:
versions, notes on a value, a live review where a colleague moves the slider.

`write` is yours: nothing here undoes it, and it checks out no file.

## A check

A check gives back a list of what is wrong, or yields one after the other. `extend.warn("…")` is for what isn't worth a no. It is asked with **Check it** and whenever the asset is handed over, and the reviewer
sees it over the review before they approve. It stops nobody. For what has to stop a submit, use Data Validation or an approval.

## Who is asked, and what an approval needs

```python
@extend.reviewers(folder="/Game/Weapons")
def who(asset):
    return ["Kim", "> Sam"] if "/Boss/" in asset else ["Kim"]

@extend.approval("Weapons need a task", folder="/Game/Weapons")
def has_task(asset, review):
    if not review["task"]:
        return "weapons need a task from the tracker"
```

`reviewers` gives the names that are suggested, in the [form of the setting](UNREAL-STUDIO.md#one-settings-file-for-everybody): `> Sam` is asked once the ones before have approved.

`approval` is asked about an asset that *was* approved, and says what is still missing, or nothing. It counts in the folders that have [`"approval"`](UNREAL-STUDIO.md#nothing-goes-in-without-an-approval) in the settings, in all three
places: in Unreal before a submit, on a computer, and on a build machine. `review` has `id`, `state`, `from`, `to`, `round`, `task`, and `answers`, each with `who`, `verdict` and `at`.

**Keep it in a file that doesn't import `unreal`.** A build machine has no editor. If a file with such a rule can't be read there, `gate.py` says so and ends with 1: a rule that can't be asked never counts as a yes.

## What else has to happen

```python
@extend.on("handed", "answered", "closed")
def tell(event):
    if event["task_state"] == "approved":
        start_build(event["asset"])
```

`event` is [what the setting `events` sends](UNREAL-STUDIO.md#move-the-task-in-your-tracker). It runs in the editor of whoever did it, and the editor waits for it, so hand long work to a thread or another program.

## When something in it is wrong

The window goes on. What went wrong is on its first page, with the file and the line, and in Unreal's log with all of it:

> review_extensions/weapons.py was left out, line 12: '(' was never closed

- A file that can't be loaded is left out, and the others stay.
- What fails three times is switched off until its file is saved again. A rule for approvals is never switched off: while it fails, nothing passes.
- Somebody who hasn't got the extension yet can open a review that has values from it. They are told which of them can't be tried until they have the project's latest, and the rest works.
- A check that fails is a warning on the review, so nobody takes it for passed.
- A call that takes more than two seconds is named in the log. An endless loop can't be stopped from here: it holds up the editor as any Python would.
- **Check this Unreal** says whether all of them load. `"off": ["extensions"]` in the [settings](UNREAL-STUDIO.md) turns all of them off, to find out whether one is to blame.

An extension is Python in your project and can do what any Python in Unreal can. So look at changes in this folder as you do at code. It is loaded from the project and its plugins alone, and never
from a review or the shared folder.

One mistake can't be caught: **don't read an event dispatcher of a Blueprint** with `get_editor_property`. In Unreal 5.8 the editor crashes when the same one is read a second time, in any Python script.

## What stays as it is

`extend.API` is `1`. It goes up when something on this page is taken away or changes its meaning, and stays when something is added. Write `NEEDS = 1` in your file, and a later one that needs more says so in an earlier window instead of failing somewhere.
Everything on this page is yours to use. The rest of `review_kit_core` and `review_window` can change with any version.

## In another engine

None of this is Unreal's. The [shared part of the window](ENGINE-CONTRACT.md) loads the extensions and asks them, and an add-on for another engine only names their folder: `ReviewKit/extensions` unless it says otherwise. What is Unreal's is
in your file: the addresses, `unreal.load_asset`, and `review_window.place`. Something that you show yourself (`build` and `step`) needs the add-on's help, and so far Unreal's has it.
