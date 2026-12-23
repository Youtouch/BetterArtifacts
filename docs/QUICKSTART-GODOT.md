# Quickstart for a Godot agent

You work in a Godot 4 project. The developer wants to **see** options before you change anything (UI layout or
colors, feel, balance, effects, sound). Godot keeps scenes (`.tscn`) and resources (`.tres`) as text, so no plugin
is needed: the tools read values from those files and write the pick back. The optional add-on (step 0) adds
pictures of each option, rendered by Godot, and lets the developer apply the pick from a menu. You build one review page with
**Today + 3 proposals**; they compare, tweak, draw and send feedback; you write their pick back into the files.

Read this file and `../BetterArtifacts/docs/REVIEW-JSON.md` (the page format, one page). Nothing else is needed.

## 0. Setup (once)

```bash
git clone https://github.com/Youtouch/BetterArtifacts ../BetterArtifacts
```

Run everything from the folder that holds `project.godot`. Node 18+. Add `ReviewKit/` to `.gitignore`.

**The add-on (optional, Godot 4.2+).** `node ../BetterArtifacts/tools/review.mjs doctor --fix` copies
`addons/betterartifacts` into the project and adds `ReviewKit/` to `.gitignore` (or the developer installs
"BetterArtifacts Review Bridge" from the Asset Library). The developer then ticks it in **Project > Project Settings >
Plugins**. With the editor open, it answers the same commands as the Unity and Unreal bridges through
`ReviewKit/inbox` (`review.mjs ask ping`), and the developer gets **Project > Tools > Review Kit** (apply from the
clipboard or a file, copy tokens from the selected nodes). Run `doctor` again: one line per check, ending with
"ready" or the things to fix.

## 1. Start from the real values

```bash
node ../BetterArtifacts/tools/review.mjs new ReviewKit/hud --from ui/hud.tscn#Health --from ui/theme.tres
```

Every number, true/false, `Color(...)` and short text set in those files becomes a token with its `~path`:
`ui/hud.tscn#Health/Label:text` is the `text` of node `Health/Label` (`.` is the scene's root, a sub-resource goes
by its id, a `.tres` file's own values by `resource`). `#Health` keeps one node. Properties Godot leaves at their
default aren't in the file, so they can't be tokens: set them in the scene once, or change them by hand later.
Delete the tokens that don't matter (keep 8 to 30). Values in GDScript: write their `~path` by hand.

## 2. Draw it, then write the proposals

With the add-on on and the editor open, show the thing as Godot draws it instead: send a capture, and the page
gets a "Game view" panel with `captures/<option>.png`, one picture per option, rendered with that option's values
(the scene in the editor stays as it is):

```bash
node ../BetterArtifacts/tools/review.mjs capture ReviewKit/hud/review.json ReviewKit/capture.json
node ../BetterArtifacts/tools/review.mjs ask ReviewKit/capture.json --timeout 120
```

Add `"scene": "res://ui/hud.tscn"` to `ReviewKit/capture.json` if that scene isn't the one open in the editor; a 3D
scene uses its first Camera3D (or `"camera": "Name"`). Captures need the editor open with a window: a headless
editor draws nothing, so it answers with an error instead.

Without the add-on, the starter shows colors and values. To show the thing itself, add an `html` panel that redraws it: boxes and
text at their positions in `stage` pixels (the game's viewport size), styled by `css` at the top of review.json.
Every token is a CSS variable on the panel (`background: var(--health-modulate)`); put `px` in front of a number
token that means pixels (`"px 0..72 =24 ..."`) so `left: var(--health-offset-left)` works.
`data-show="health-show-percentage"` and `data-text="{label-text}"` bind the rest. Copy the panel's shape from
`examples/web-checkout/review.json`. Effects, motion, sound and music have built-in panels that draw them live
(REVIEW-JSON.md). The developer can also drop a screenshot of the game behind the options.

Fill `title`, `question`, `search`, each `summary`, and the values a, b and c change: three proposals that differ
in idea. Build, and fix every error and warning:

```bash
node ../BetterArtifacts/tools/review.mjs ReviewKit/hud/review.json ReviewKit/pages/hud
```

## 3. Show it, get the feedback

Use the pipeline the developer or the project names, and **local** if none is named
([PIPELINES.md](PIPELINES.md)).

- **local (default):** give the developer the full path to `ReviewKit/pages/hud/index.html` and one line per
  proposal. They open it, press Send (it copies the feedback) and paste it in your chat.
  Only if they ask to skip the pasting: start `node ../BetterArtifacts/tools/serve.mjs ReviewKit/pages` in the
  background, give them http://localhost:4417/hud/ (http://localhost:4417/ lists every review and where it
  stands), and run `node ../BetterArtifacts/tools/review.mjs wait ReviewKit/db hud` in the background: it ends
  when they press Send and prints the digest and the commands for the next steps. The feedback is
  `ReviewKit/db/feedback/hud-r1-local.json`; reply by writing `ReviewKit/db/agent/hud.json`.
- **claude:** `publish_files` the folder `ReviewKit/pages/hud` (media at their relative paths), then
  `declare_capabilities` (with the version publish returned) and
  `{"db":{},"user":{},"dictation":{},"sample":{},"downloads":true,"ui":{"claims":"all"}}`. Send the link and one line per
  proposal. Feedback: `db_list` collection `feedback` (document `<review>-r<round>-<user>`, `review` from
  review.json). Reply: `db_write` to `agent/hud`.
- **host:** upload the folder to the developer's static host, after they agree; feedback comes back as in local.

## 4. Apply the pick (after the developer says yes)

`apply` reads a file. For a pasted digest, save it as `{"digest": "<the text>"}` and pass that.

```bash
node ../BetterArtifacts/tools/review.mjs apply ReviewKit/db/feedback/hud-r1-local.json --dry   # see it
node ../BetterArtifacts/tools/review.mjs apply ReviewKit/db/feedback/hud-r1-local.json         # write it
```

With the add-on on and the editor open, send it to the editor instead, after the developer's yes: write
`{"cmd":"apply","file":"ReviewKit/db/feedback/hud-r1-local.json"}` to `ReviewKit/apply.json` and run
`review.mjs ask ReviewKit/apply.json --timeout 300`. Godot asks the developer, writes each file as one undo step,
sets values left at their default too, saves, and answers `applied` and `skipped`. The developer can also paste the
feedback into **Project > Tools > Review Kit > Apply Feedback From Clipboard** themselves.

With the editor closed, ask the developer to save the scene in Godot first: the tool changes only the lines of the values, the way Godot
writes them (`40.0`, `Color(1, 0, 0, 1)`, alpha kept), and Godot reloads the file when its window gets focus. It
lists what it skipped (defaults, scripts) for you to do by hand, with layout moves, marks and notes. Tell the
developer what changed.

## 5. Next round

```bash
node ../BetterArtifacts/tools/review.mjs next ReviewKit/hud/review.json ReviewKit/db/feedback/hud-r1-local.json --applied
```

It keeps round 1, folds the developer's tweaks in, makes the pick the new Today and lists what's left to answer.
Change the options, build, show it again, and send `reply.r1.json` filled in as the reply.

`next` needs the feedback as a file (serve.mjs, or the claude database saved to a file). With a pasted digest,
edit `review.json` by hand: `"round": 2`, `changes`, and per option `was` or `"new": true`.

## Without an agent

The add-on has a **Review** dock for the developer: open feedback files, click a note to select its node, answer it,
apply the pick, and make a page from pictures of the scene. Guide to send them: [connect/engines.md](connect/engines.md).

## Rules

- Values come from the project, never invented. A proposal that needs a new field says so.
- Apply nothing before the developer picks and says yes, and only on files under source control.
- For feel, motion or sound, where knowing which is Today sways the pick, add `"blind": true`.
