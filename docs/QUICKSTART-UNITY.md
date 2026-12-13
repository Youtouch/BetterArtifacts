# Quickstart for a Unity agent

You work in a Unity project. The developer wants to **see** options before you change anything (UI layout or
colors, VFX, camera, feel, balance, sound). You build one review page with **Today + 3 proposals**, the developer
tweaks, draws and sends feedback, and you write their pick back. The page is a web artifact; on the Unity side
there is one editor script.

Read this file and `../BetterArtifacts/docs/REVIEW-JSON.md` (the page format, one page). Nothing else is needed.

## 0. Setup (once)

```bash
git clone https://github.com/Youtouch/BetterArtifacts ../BetterArtifacts
mkdir -p Assets/Editor ReviewKit/inbox
cp ../BetterArtifacts/engines/unity/Editor/ReviewKitBridge.cs Assets/Editor/
```

Run everything from the Unity project root. Node 18+. Add `ReviewKit/` to `.gitignore`.

## 1. Talk to the editor

Write a command to `ReviewKit/inbox/<name>.json` (write `.tmp`, then rename); the answer lands in
`ReviewKit/outbox/<name>.json` about a second later.

```bash
echo '{"cmd":"ping"}' > ReviewKit/inbox/ping.tmp && mv ReviewKit/inbox/ping.tmp ReviewKit/inbox/ping.json
sleep 2; cat ReviewKit/outbox/ping.json     # {"ok":true,"summary":"pong",...}
```

No answer: read the Unity console (a compile error names the line). Unity closed: batch mode, step 6.

## 2. Export, 3. capture

```json
{"cmd":"export", "target":"Assets/UI/InventoryTheme.asset", "fields":["grid.columns","grid.slotSize","accent"]}
{"cmd":"capture", "camera":"Main Camera", "out":"ReviewKit/inventory/captures", "width":1280, "height":720,
 "options":{"today":{}, "a":{"Assets/UI/InventoryTheme.asset#grid.columns":"8"}, "b":{...}, "c":{...}}}
```

- `export`: `target` is an asset, or a scene object (`"Scene/Canvas/Inventory"` with `"component":"InventoryView"`).
  No `fields` = every visible field. The answer's `tokens` go straight into `review.json`. Keep the 8 to 30 that matter.
- `capture`: sets each option's values, renders `<option>.png` (overlay canvases too), puts every value back.
  Skip it when a panel can draw the thing live (`particles`, `motion`, `sfx`, `music`, `table`).

## 4. Write `ReviewKit/inventory/review.json` and build

Get a starter from the export answer (if you named that command `export.json`): tokens, panels that fit
them, the captures in `ReviewKit/inventory/captures`, Today and three empty proposals.

```bash
node ../BetterArtifacts/tools/review.mjs new ReviewKit/inventory ReviewKit/outbox/export.json
```

Fill `title`, `question`, `search`, each `summary`, and the values a, b and c change: three proposals that differ
in idea, each a few values. Format: REVIEW-JSON.md.

```bash
node ../BetterArtifacts/tools/review.mjs ReviewKit/inventory/review.json ReviewKit/pages/inventory
```

Fix every error and warning it prints. It copies the captures next to the page.

## 5. Show it, get the feedback

- **Main way, a claude.ai artifact:** `publish_files` the folder `ReviewKit/pages/inventory` (`index.html` and
  `captures/…` at their relative paths), then `declare_capabilities` with
  `{"db":{},"user":{},"dictation":{},"sample":{},"ui":{"claims":"all"}}`. Send the link and one line per proposal.
  Feedback: `db_list` collection `feedback` (document `inventory-r1-<user>`). Reply: `db_write` to `agent/inventory`.
- **No artifact tools:** the developer opens `index.html`; Send copies the feedback for them to paste to you, or
  into Unity with *Tools > Review Kit > Apply Feedback From Clipboard*.
- **Optional:** `node ../BetterArtifacts/tools/serve.mjs ReviewKit/pages` serves http://localhost:4417/inventory/,
  saves Send as `ReviewKit/db/feedback/inventory-r1-local.json`; reply by writing `ReviewKit/db/agent/inventory.json`.

Read the feedback's `digest` (REVIEW-JSON.md shows one).

## 6. Apply the pick

```json
{"cmd":"apply", "feedback":"<the feedback JSON, or the digest text>"}
{"cmd":"apply", "file":"ReviewKit/db/feedback/inventory-r1-local.json"}
```

Unity asks the developer to confirm, writes everything as **one undo step**, saves, and answers `applied`
(`src`, `was`, `now`) and `skipped` (with why). Do by hand what values can't say (layout moves, marks, notes), and
tell the developer what you applied and what you didn't.

Unity closed (no dialog, so only after the developer said yes):
`Unity -batchmode -projectPath . -executeMethod ReviewKitBridge.RunFromCommandLine -reviewCommand ReviewKit/cmd.json -reviewResult ReviewKit/result.json`

## 7. Next round

Same `review.json`: `"round": 2`, `changes`, per option `was` / `new`. Rebuild, publish to the same artifact.

## Rules

- Values come from the project (export), never invented. A proposal that needs a new field says so.
- Apply nothing before the developer picks. The first apply goes on assets under source control.
- The bridge has not been run inside Unity yet: report the exact outbox answer or console error if it fails.
