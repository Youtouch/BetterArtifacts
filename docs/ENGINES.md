# Reviews from a Unity, Unreal or Godot project

This is the loop for an agent working inside a game project. The developer asks for a change they need to see
to judge. The agent shows Today and three proposals on a review page, the developer picks and tweaks, and the
pick is written back into the project's assets.

```
1 export    the values the question is about, as one-line tokens bound to their engine fields   (engine script)
2 capture   a screenshot or clip of Today and of each proposal                                  (engine script)
3 write     review.json: tokens, options (only what differs), panels                            (agent, ~2-3 KB)
4 build     node tools/review.mjs review.json dist/<review>                                     (checks, inlines the kit)
5 show      local file (default), claude.ai artifact or web host: see PIPELINES.md             (agent)
6 read      the digest (pasted, or from the artifact database), with each value's engine path  (agent)
7 apply     the bridge writes the picked values into the assets, in one undo step               (engine script)
```

The page itself costs the agent only step 3. Everything the developer uses (compare, tweak, draw, rate, play,
phone layout) comes from the kit. Two complete examples are JSON only:
[`examples/unity-inventory/review.json`](../examples/unity-inventory/review.json) (Game view captures and a UI theme
asset) and [`examples/unreal-campfire/review.json`](../examples/unreal-campfire/review.json) (live particle
previews bound to a data asset).

## Why this is cheap on tokens

- A value is one line: `"slot": "px 40..140 =56 @Grid :Slot size ~Assets/UI/InventoryTheme.asset#grid.slotSize"`.
  The engine script writes these lines, so the agent doesn't read the asset at all.
- A whole particle system is one line: `"flame": "particles @Flame ~/Game/FX/DA_Campfire.Flame"` gives 18 values.
- Options say only what differs from Today. A proposal is usually 5-12 values.
- Panels replace HTML: `{ "image": "{shot}" }` shows each option's capture.
- Feedback comes back as a digest of a few lines, plus an `apply` list the bridge can run without the agent
  reading anything else:

```
REVIEW unity-inventory r1: Inventory screen
Q: Which inventory layout should we build? ...
PICK b "Grid and details" | stars a=3 b=4/5
...
APPLY b: Assets/UI/InventoryTheme.asset#grid.columns=6; #showDetails=true; ...
```

## For people without an agent

The same packages have a panel for the developer: a Review dock in Godot, a window in Unity, a menu in Unreal. It opens
feedback files as a list, selects what a note is about (through the option's `where`), writes the reply files, applies the pick
and makes a page from pictures of the scene. Guide: [connect/engines.md](connect/engines.md).

## What `~path` means

`~` says where a value lives, so the pick can be written back. The kit doesn't read it; it hands it back in
`apply.set[].src`. A block's path is extended per value: `~/Game/FX/DA_Campfire.Flame` gives
`/Game/FX/DA_Campfire.Flame.sizeEnd`.

| Engine | Path | Example |
|---|---|---|
| Unity asset | `Assets/…/File.asset#field.sub` | `Assets/UI/InventoryTheme.asset#grid.columns` |
| Unity scene object | `Scene/Path/To/Object#Component.field` | `Scene/Canvas/Inventory#InventoryView.columns` |
| Unreal asset | `/Game/…/Asset.Property.Sub` | `/Game/FX/Campfire/DA_Campfire.Flame.Rate` |
| Godot scene or resource | `file#Node/Path:property`, `file#SubResourceId:property`, `file#resource:property` | `ui/hud.tscn#Health/Bar:color` |

Names are matched loosely: case, `m_`, `_` and dashes don't matter (`sizeEnd`, `size_end`, `m_SizeEnd`).

## Unity: `engines/unity/Editor/ReviewKitBridge.cs`

Copy it into any `Editor` folder. Step by step for an agent: [QUICKSTART-UNITY.md](QUICKSTART-UNITY.md).
Three ways in, all running the same JSON commands (`ping`, `export`, `capture`, `apply`, each optionally with `scene`):

- **Inbox (editor open):** write `ReviewKit/inbox/<name>.json` (via a `.tmp` file and a rename), read
  `ReviewKit/outbox/<name>.json` about a second later.
- **Batch (editor closed):** `Unity -batchmode -projectPath . -executeMethod ReviewKitBridge.RunFromCommandLine
  -reviewCommand cmd.json -reviewResult result.json`.
- **Menu (the developer):** *Tools > Review Kit > Review Notes*, *Copy Tokens From Selection*, *Apply Feedback From Clipboard*,
  *Apply Feedback From File...*, *Ask Before Applying*.

`capture` switches Screen Space Overlay canvases to the camera while it renders, then puts them back. `apply` takes
the feedback JSON, its `apply` block, the digest text or a file, writes the values as one undo step, saves, and
answers with `applied` (`src`, `was`, `now`) and `skipped` with reasons.

## Optional: the local server

Not needed: the default [pipeline](PIPELINES.md) opens the page as a file, which copies the feedback on Send. If you want to skip the copy and paste, `node tools/serve.mjs <pages dir>` serves the built pages on http://localhost:4417 and gives them a small store:
Send writes `ReviewKit/db/feedback/<review>-r<round>-local.json`, and the page shows `ReviewKit/db/agent/<review>.json`
(the agent's reply) within 2 seconds. It listens on 127.0.0.1 only and refuses requests from other sites. On
claude.ai the same page uses the artifact database instead; nothing in the page changes.

## Unreal: `engines/unreal/review_kit_bridge.py`

For the people in the editor, [review anything inside Unreal](UNREAL-REVIEW.md): assets, the level and the running game.
The same review window for another engine: [what it needs](ENGINE-CONTRACT.md).
Needs the Python Editor Script Plugin. Step by step for an agent: [QUICKSTART-UNREAL.md](QUICKSTART-UNREAL.md).
`rk.start_inbox()` answers the same JSON commands as the Unity bridge (`ping`, `export`, `capture`, `apply`)
through `ReviewKit/inbox` and `ReviewKit/outbox`; the editor closed, `-run=pythonscript -script="… --command
cmd.json --result result.json"` runs one. Or call it from the Output Log's Python console:

```python
import review_kit_bridge as rk   # put the file in Content/Python
print(rk.export_tokens("/Game/FX/Campfire/DA_Campfire", {"Flame.Rate": (0, 400), "Flame.Color": None}, group="Flame"))
rk.capture("Review/captures/today.png", 1280, 720)
rk.apply_feedback(open("feedback.json").read())   # or a path to the .json, or the digest text
```

- Unreal Python can't list an asset's properties, so `export_tokens` takes the names (and ranges) to review.
- `apply_feedback` converts each value to the property's current type (float, int, bool, enum, LinearColor from an
  sRGB hex, Color, Name, Text), writes structs back level by level, wraps everything in one transaction and saves
  the assets it changed. It returns the old values; `rk.restore(old)` puts them back.
- `capture_variants` applies each option, queues a high resolution screenshot, and returns the old values: the
  screenshot lands a frame later, so call `restore` after the files exist.

**The plugin** (`engines/unreal/BetterArtifacts`, the one for Fab): copy the folder into `<project>/Plugins/`. It
ships the same bridge in its `Content/Python`, starts the inbox when the editor opens (it answers once
`ReviewKit/inbox` exists; it never makes the folder), and adds to the *Tools* menu *Apply Feedback From
Clipboard*, *Apply Feedback From File...*, *Start Review Inbox* and *Open the Guide*. Its menu module is C++, so a
Blueprint-only project needs a compiler to build it; without one, use the single Python file as above. Don't keep
both: with two `review_kit_bridge.py` on the Python path the first one found wins (`doctor` says so).

## Godot: `engines/godot/addons/betterartifacts` (optional)

Godot needs no plugin: `review.mjs new --from` and `apply` read and write `.tscn` and `.tres` text with the editor
closed ([QUICKSTART-GODOT.md](QUICKSTART-GODOT.md)). The add-on, for Godot 4.2+, adds what needs the editor:

- **Inbox (editor open):** the same commands as Unity and Unreal (`ping`, `export`, `capture`, `apply`, each
  optionally with `scene`), through `ReviewKit/inbox` and `ReviewKit/outbox`. It never makes the folder, and puts a
  `.gdignore` in `ReviewKit/` so Godot doesn't import the pages and captures.
- **Capture:** renders the scene once per option, with that option's values, in a viewport of its own, to
  `<out>/<option>.png`. The scene in the editor is not changed. 3D scenes use the named `camera`, the scene's first
  Camera3D, or the editor's view.
- **Menu (the developer):** *Project > Tools > Review Kit > Review Notes*, *Copy Tokens From Selection*, *Apply Feedback From
  Clipboard*, *Apply Feedback From File...*, *Ask Before Applying*, *Open the Guide*.
- **Apply** writes each file's values as one undo step (Edit > Undo), saves the scene or resource, and answers with
  `applied` and `skipped`. It also sets values that Godot left at their default, which `review.mjs apply` can't.

Install: copy `addons/betterartifacts` into the project (or `node tools/review.mjs doctor --fix`), then tick
*BetterArtifacts Review Bridge* in Project > Project Settings > Plugins. Its own Godot project, with a demo scene
and its review page, is `engines/godot`.

The Unity and Unreal bridges were written against the engines' documented editor APIs. The Unreal one's logic is
tested here against a stand-in for the `unreal` module (`test/py`), and the Unreal plugin's C++ is built only by Fab
or your own C++ project. The Godot add-on runs in real Godot editors (4.2 and the newest), headless, on every
change (`.github/workflows/engines.yml`). Try the first apply on files under source control.

## Things that don't come from an asset

- **Gameplay feel** (jump, camera, recoil): build a playable mount (see `examples/jump-feel`) with the same
  values as the character's movement component, each with its `~` path.
- **Video** (a cutscene, a capture of an effect in motion): `{ "video": "{clip}" }` with an `image`-style token per
  option, or `media` on each option. The timeline drives playback speed and scrubbing.
- **Sound**: the real sound file of each option in a `sound` panel (`"data": { "sounds": { "coin": "sounds/coin.wav" } }`), or an `sfx` block to try
  shapes before anyone makes the asset.
- **Balance**: a `table` block with the stats and `=expressions` for what follows from them (damage per second,
  time to kill), bound to the data table's rows.
