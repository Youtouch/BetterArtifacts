# Quickstart for a Unity agent

You are an agent working in a Unity project. The developer wants to **see** options before you change anything
(UI layout or colors, VFX, camera, feel, balance, sound). You build one review page with **Today + 3 proposals**,
the developer tweaks, draws and sends feedback, and you write their pick back into the project.

The page is a web artifact. Nothing else is launched: the Unity side is one editor script, and the local
server in step 5c is optional.

## 0. Setup (once)

```bash
git clone -b claude/project-thread-6zxnvf https://github.com/Youtouch/BetterArtifacts ../BetterArtifacts
mkdir -p Assets/Editor ReviewKit/inbox
cp ../BetterArtifacts/engines/unity/Editor/ReviewKitBridge.cs Assets/Editor/
```

Run every command below **from the Unity project root**. Node 18 or newer is needed. Add `ReviewKit/` to `.gitignore`.

Read, in this order and nothing else: `../BetterArtifacts/skills/game-review-from-engine/SKILL.md` (the steps),
then the "Short form" section of `../BetterArtifacts/skills/game-review-page/references/format.md` (the JSON).

## 1. Check the bridge (with the Unity editor open)

The bridge reads commands from `ReviewKit/inbox/<name>.json` and answers in `ReviewKit/outbox/<name>.json`
about a second later. Write to a `.tmp` file and rename it, so Unity never reads half a file.

```bash
echo '{"cmd":"ping"}' > ReviewKit/inbox/ping.tmp && mv ReviewKit/inbox/ping.tmp ReviewKit/inbox/ping.json
sleep 2; cat ReviewKit/outbox/ping.json     # {"ok":true,"summary":"pong","unity":"...",...}
```

No answer: look at the Unity console. If the script didn't compile, the error names the line; fix it there.
Unity closed: use batch mode instead (step 6 shows it).

## 2. Export the values in question

```json
{"cmd":"export", "target":"Assets/UI/InventoryTheme.asset", "fields":["grid.columns","grid.slotSize","accent"]}
```

`target` is an asset path, or a scene object like `"Scene/Canvas/Inventory"` with `"component":"InventoryView"`.
Leave out `fields` to get every visible field. The answer's `tokens` go straight into `review.json`:
`"slot": "px 40..140 =56 @Grid ~Assets/UI/InventoryTheme.asset#grid.slotSize"`. Keep the 8 to 30 that matter.

## 3. Capture Today and each proposal

Decide 3 proposals that differ in idea, each a few values. Then:

```json
{"cmd":"capture", "camera":"Main Camera", "out":"ReviewKit/inventory/captures", "width":1280, "height":720,
 "options":{"today":{}, "a":{"Assets/UI/InventoryTheme.asset#grid.columns":"8"}, "b":{...}, "c":{...}}}
```

It sets each option's values, renders `<option>.png`, and puts every value back. Overlay canvases are captured too.
Skip captures when the page can draw the thing live (`particles`, `motion`, `curve`, `sfx`, `table` panels).

## 4. Write `review.json` and build the page

Copy `../BetterArtifacts/examples/unity-inventory/review.json` to `ReviewKit/inventory/review.json` (next to
its `captures/` folder) and change it: `review` (the id; use `inventory` here, it names the feedback file), `title`,
`question`, `tokens`, `panels`, `options` (Today first, then a, b, c with only the values that differ, each with
a one-line `summary`). For captures: token `"shot": "image =captures/today.png"`, each option `"shot": "captures/a.png"`,
panel `{"image":"{shot}"}`.

```bash
node ../BetterArtifacts/tools/review.mjs ReviewKit/inventory/review.json ReviewKit/pages/inventory
```

It copies the captures next to the page. Fix every error and warning it prints.

## 5. Show it and get the feedback back

The page is one self-contained web page (`index.html` plus its captures). Show it the first way that works for you:

**a. Publish it as a claude.ai artifact (the main way).** With the claude-artifacts tools, `publish_files` the folder
`ReviewKit/pages/inventory` (`index.html` and `captures/…` at their relative paths), then `declare_capabilities` with
`{"db":{},"user":{},"dictation":{},"sample":{},"ui":{"claims":"all"}}`. Send the developer the link and one line per
proposal. When they press Send, read the feedback with `db_list` collection `feedback` (document
`inventory-r1-<user>`), and reply on the page with `db_write` to `agent/inventory`.

**b. No artifact tools: open the file.** The developer opens `ReviewKit/pages/inventory/index.html` in a browser.
Send then copies the feedback; they paste it in your chat, or straight into Unity with
*Tools > Review Kit > Apply Feedback From Clipboard*.

**c. Optional, to skip the copy and paste:** `node ../BetterArtifacts/tools/serve.mjs ReviewKit/pages` serves the
same page at http://localhost:4417/inventory/ and saves Send as `ReviewKit/db/feedback/inventory-r1-local.json`.
Reply on the page by writing `ReviewKit/db/agent/inventory.json`.

Either way, read the feedback's `digest` first (a few lines, written for you), then `apply`, `marks` and `notes`
only if you need them. Format: `../BetterArtifacts/docs/FEEDBACK.md`. A reply looks like
`{"round":1, "message":"Going with B, details pane on the right.", "replies":{"b#1":"Done"}, "notes":{"a":"Too dense"}}`
(a reply key is the option id, `#`, and the mark number from the digest).

## 6. Apply the pick

```json
{"cmd":"apply", "feedback":"<the feedback JSON, or the digest text the developer pasted>"}
{"cmd":"apply", "file":"ReviewKit/db/feedback/inventory-r1-local.json"}          (way c)
```

Unity asks the developer to confirm, writes every value as **one undo step**, saves the assets, and answers with
`applied` (`src`, `was`, `now`) and `skipped` (with the reason). Then do by hand what values can't say: layout
moves, drawn marks, notes. Tell the developer what you applied and what you didn't.

Batch mode, with Unity closed (no confirmation dialog, so only after the developer said yes):

```bash
Unity -batchmode -projectPath . -executeMethod ReviewKitBridge.RunFromCommandLine \
  -reviewCommand ReviewKit/cmd.json -reviewResult ReviewKit/result.json
```

## 7. Next round

Edit the same `review.json`: `"round": 2`, `changes` (a list of short lines on what you changed), and per option
`was` (old values), `new: true` or its own `changes`. Example: `examples/jump-feel-round2`.
Rebuild and publish again to the same artifact; the page shows what changed. Feedback is then round 2 (`…-r2-…`).

## Rules

- Values come from the project (export), never invented. A proposal that needs a new field says so.
- Apply nothing before the developer picks. Put the first apply on assets under source control.
- The bridge has not yet been run inside Unity. If something fails, report the exact outbox answer or console error.
