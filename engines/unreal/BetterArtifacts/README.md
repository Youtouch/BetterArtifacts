# BetterArtifacts Review Bridge for Unreal Engine

An editor plugin for [BetterArtifacts](https://github.com/Youtouch/BetterArtifacts) review pages. A review page
shows how a thing looks today next to three proposals (colors, sizes, timings, effects), live and side by side. The
developer tweaks, draws, picks one and sends the feedback. This plugin writes that pick back into your assets, as
one undo step, and answers a review agent's requests while the editor runs.

Unreal Engine 5. Editor only: nothing in it ships in your game. No server, no account, nothing leaves your computer.
It needs the **Python Editor Script Plugin** (Unreal turns it on with this plugin).

## Install

- **From Fab:** add it to your library, then install it to your engine from the Epic Games Launcher.
- **By hand:** copy this folder to `<your project>/Plugins/BetterArtifacts` and open the project. Unreal builds the
  plugin when the project opens; a Blueprint-only project needs a C++ compiler for that (Visual Studio on Windows,
  Xcode on Mac).

Then check it is on: **Edit > Plugins**, search "BetterArtifacts".

## The review window

The **Review** button in the toolbar opens a window beside the viewport: step an effect one frame at a time, change the camera
and its values, or catch the next shot from the running game, with a server and clients or alone. Animations, models, materials,
sounds, textures, interface screens, the open level, texts and the pages an agent made are reviewed there too. Python only, for Unreal 5.3
and later, best in 5.8. [The guide](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/UNREAL-EFFECTS.md). Not tried in a real
editor yet.

## The Review menu

**Review** in the menu bar, no agent needed:

- **Open feedback** lists the feedback files in the project's `ReviewKit` folder and, when you ask, in your Downloads folder.
- **Notes**, by the version they're on: show what a note is about in the Content Browser or the level, mark it done, answer
  it, and write the reply files reviewers open to see your answers. **Apply** lists what a pick would change, then writes it.
- **Send to review:** pictures of the viewport as versions, made into one web page to send.

Steps: [the guide](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/connect/engines.md). The plugin also comes without
the C++ menu below (`betterartifacts-unreal-python`), for projects with no compiler.

## Use it from the menu

**Tools > Review Kit**

- **Apply Feedback From Clipboard** writes the option picked on a review page into your assets. On the page, press
  Send (it copies the feedback), then pick this. It lists the values and asks first.
- **Apply Feedback From File...** does the same from the feedback file a page saved.
- **Start Review Inbox** makes `ReviewKit/inbox` in the project, so a review agent can talk to the editor.
- **Open the Guide** opens the Unreal guide in your web browser.

The apply is one transaction (one **Ctrl+Z**) and saves the assets it changed. Values are converted to each
property's type: float, int, bool, enum, LinearColor from an sRGB hex, Color, Name, Text. Anything it could not
set is listed in the dialog and the Output Log.

## Use it from an agent

When the editor opens, the plugin starts the review inbox. It answers JSON commands an agent writes to
`<project>/ReviewKit/inbox/<name>.json` in `ReviewKit/outbox/<name>.json`, once that folder exists (it never makes
the folder by itself). The first command asks you whether programs on this computer may use the editor in this project. `"off": ["agents"]` in
`ReviewKit/settings.json` says no for everybody:

| Command | What it does |
|---|---|
| `{"cmd":"ping"}` | Answers with the engine version. |
| `{"cmd":"export","target":"/Game/FX/DA_Campfire","fields":{"Flame.Rate":[0,400]}}` | Review tokens for the named properties of an asset. |
| `{"cmd":"capture","options":{...}}` | A high resolution shot of the viewport per option, with that option's values; the values are put back after. |
| `{"cmd":"apply","feedback":{...}}` or `{"cmd":"apply","file":"..."}` | Writes the pick, after the developer's yes in the editor. |

From Python: `import review_kit_bridge as rk`, then `rk.apply_feedback(...)`, `rk.export_tokens(...)`,
`rk.capture_variants(...)`. The full guide for agents is
[QUICKSTART-UNREAL.md](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/QUICKSTART-UNREAL.md).

## What is inside

- `Source/BetterArtifactsEditor`: the editor module (C++) that adds the Tools menu.
- `Content/Python/review_kit_bridge.py`: the bridge itself, the same file the repository's guides use.
- `Content/Python/review_kit_panel`: the Review menu. It is put in when the plugin is packaged (`node tools/engines.mjs`), or by
  `review.mjs doctor --fix`; a plain copy of this folder from the repository doesn't have it.
- `Content/Python/init_unreal.py`: starts the inbox and the Review menu when the editor opens.

## License

Apache License 2.0. Copyright the BetterArtifacts authors. See `LICENSE.txt` and `NOTICE.txt`.
Issues: https://github.com/Youtouch/BetterArtifacts/issues
