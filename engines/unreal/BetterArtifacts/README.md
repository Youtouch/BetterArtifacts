# BetterArtifacts for Unreal Engine

Reviews inside Unreal's editor, for [BetterArtifacts](https://github.com/Youtouch/BetterArtifacts). Click anything
in the editor and press **Review**: look at it from several cameras, step it frame by frame, try values, leave notes on the picture, and hand it to a
colleague or look at it together, each in your own editor. What a review decides goes into your assets as one undo step, after a question.

Editor only: nothing in it ships in your game. No server and no account, and nothing leaves your computer unless you send it.

## Install

There are two downloads with the same reviews. Take the first one.

| Download | For whom |
|---|---|
| `betterartifacts-unreal-python-X.Y.Z.zip` | Everybody. Python only: nothing to compile, also in a Blueprint-only project |
| `betterartifacts-unreal-X.Y.Z-UE5.8.zip` | Projects that build C++. It adds two entries to the Tools menu, which apply feedback from the clipboard or from a file. Unreal builds it when the project opens |

1. Unzip it into your project's `Plugins` folder, so that `Plugins/BetterArtifacts/BetterArtifacts.uplugin` is there. Make the folder if there is none.
2. Restart the editor. **Review** is in the toolbar, beside Play. Unreal turns on the plugins it needs with it.
3. Submit the folder, and everybody has it after their next sync. To update, replace the folder and submit it again; reviews are kept elsewhere.

To check it: open **Review** and press **Check this Unreal** at the bottom.

## The review window

The **Review** button in the toolbar opens a window beside the viewport, and **Review This** is in the right click menu of every asset and of what
stands in the level. Models, animations, materials, effects, sounds, textures, interface screens, Blueprints, data tables and a studio's own kinds of
asset are reviewed there, and so are the open level, the running game with a server and clients or alone, texts, and the pages an agent made. Python only, for Unreal 5.6
and later, best in 5.8. [The guide](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/UNREAL-REVIEW.md). Tried in a real Unreal 5.8.4 for Linux that drew in software, not on a graphics card or on Windows yet.

## Feedback and Pages

**Tools > Feedback and Pages**, for feedback that came back as files:

- **Open feedback** lists the feedback files in the project's `ReviewKit` folder and, when you ask, in your Downloads folder.
- **Notes**, by the version they're on: show what a note is about in the Content Browser or the level, mark it done, answer
  it, and write the reply files reviewers open to see your answers. **Apply** lists what a pick would change, then writes it.
- **Send to review:** pictures of the viewport as versions, made into one web page to send.
- **Let programs use this editor**, for an AI agent. The same place ends it.

Steps: [the guide](https://github.com/Youtouch/BetterArtifacts/blob/main/docs/connect/engines.md).

## What the C++ download adds to the Tools menu

- **Apply Feedback From Clipboard** writes the option picked on a review page into your assets. On the page, press
  Send (it copies the feedback), then pick this. It lists the values and asks first.
- **Apply Feedback From File...** does the same from the feedback file a page saved.
- **Start Review Inbox** makes `ReviewKit/inbox` in the project and lets a review agent talk to the editor.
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

- `Source/BetterArtifactsEditor`: the editor module (C++) that adds three entries to the Tools menu.
- `Content/Python/review_kit_bridge.py`: the bridge itself, the same file the repository's guides use.
- `Content/Python/review_kit_panel`: Tools > Feedback and Pages. It is put in when the plugin is packaged (`node tools/engines.mjs`), or by
  `review.mjs doctor --fix`; a plain copy of this folder from the repository doesn't have it.
- `Content/Python/init_unreal.py`: starts the inbox, the Review button and the menus when the editor opens.

## License

Apache License 2.0. Copyright the BetterArtifacts authors. See `LICENSE.txt` and `NOTICE.txt`.
Issues: https://github.com/Youtouch/BetterArtifacts/issues
