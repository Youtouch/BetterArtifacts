# BetterArtifacts Review Bridge for Godot

An editor add-on for [BetterArtifacts](https://github.com/Youtouch/BetterArtifacts) review pages. A review page shows
how a thing looks today next to three proposals (colors, sizes, timings, effects), live and side by side. The
developer tweaks, draws, picks one and sends the feedback. This add-on writes that pick back into your scenes and
resources, as one undo step, and answers a review agent's requests while the editor runs.

Godot 4.2 or newer. Editor only: nothing in it ships in your game. No server, no account, nothing leaves your
computer.

## Install

- **From the Asset Library:** in Godot, AssetLib tab, search "BetterArtifacts", Download, Install.
- **By hand:** copy `addons/betterartifacts` into your project's `addons/` folder.

Then turn it on: **Project > Project Settings > Plugins**, tick **BetterArtifacts Review Bridge**.

## The Review dock

The **Review** tab beside the Inspector (or **Project > Tools > Review Kit > Review Notes**), no agent needed:

- **Notes:** open the feedback files reviewers sent. Click a note to open its scene and select its node. Tick it, answer it, and
  **Write replies** saves the files they open to see your answers. **Apply...** beside a pick lists what would change, then writes it.
- **Send to review:** pictures of your scene as versions, made into one web page to send. Notes drawn on them select their node
  when they come back.

Steps: [the guide](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/connect/engines.md).

## Use it from the menu

**Project > Tools > Review Kit**

- **Copy Tokens From Selection** copies the values of the selected nodes (or the resource open in the
  Inspector) as review tokens, each bound to its place in the project, for an agent or a review page to use.
- **Apply Feedback From Clipboard** writes the option picked on a review page into your scenes and resources.
  On the page, press Send (it copies the feedback), then pick this. It lists the values and asks first.
- **Apply Feedback From File...** does the same from the feedback file a page saved.
- **Ask Before Applying** (on by default) turns the question before each apply on or off.
- **Open the Guide** opens the Godot guide in your web browser.

Each apply is one step in **Edit > Undo** per file, and the files are saved. Values that have no place in a file
(a setting left at its default, a value in a script) are listed in the Output panel for you to change by hand.

## Use it from an agent

While the editor runs, the add-on reads JSON commands from `<project>/ReviewKit/inbox/<name>.json` and answers in
`ReviewKit/outbox/<name>.json`, every half second. It only reads that folder; it never makes it, so nothing happens
until an agent or `node tools/review.mjs doctor --fix` creates it.

| Command | What it does |
|---|---|
| `{"cmd":"ping"}` | Answers with the Godot version and the open scene. |
| `{"cmd":"export","target":"ui/hud.tscn#Health"}` | Review tokens for a scene, a node, a `.tres` resource or a sub-resource. |
| `{"cmd":"capture","options":{...}}` | A picture of the scene per option, with that option's values, to `ReviewKit/captures/<option>.png`. The scene in the editor stays as it is. Needs an editor with a window: a headless one answers with an error. |
| `{"cmd":"apply","feedback":{...}}` or `{"cmd":"apply","file":"..."}` | Writes the pick, after the developer's yes in the editor. |

Paths look like `ui/hud.tscn#Health/Bar:color`: the file from `res://`, then the node path (`.` is the scene's
root, a sub-resource goes by its id, a `.tres` file's own values by `resource`), then the property. The full guide
for agents is [QUICKSTART-GODOT.md](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/QUICKSTART-GODOT.md).

With the editor closed, `node tools/review.mjs apply` from the BetterArtifacts repository writes the same pick into
the `.tscn` and `.tres` text, without the add-on.

## Try the demo

`addons/betterartifacts/demo` holds a small health bar scene (`hud.tscn`) and the review page that goes with it
(`hud.review.json`). Build the page with `node tools/review.mjs addons/betterartifacts/demo/hud.review.json
ReviewKit/pages/hud` from the BetterArtifacts repository, open `ReviewKit/pages/hud/index.html`, pick an option,
press Send, then **Apply Feedback From Clipboard** in Godot.

## License

Apache License 2.0. Copyright the BetterArtifacts authors. See `LICENSE.md` and `NOTICE.txt`.
Issues: https://github.com/Youtouch/BetterArtifacts/issues
