# Quickstart for a Unity agent

You work in a Unity project. The developer wants to **see** options before you change anything (UI layout or
colors, VFX, camera, feel, balance, sound). You build one review page with **Today + 3 proposals**, the developer
tweaks, draws and sends feedback, and you write their pick back. By default the page is a file on the developer's
computer (nothing hosted); on the Unity side there is one editor script.

Read this file and `../BetterArtifacts/docs/REVIEW-JSON.md` (the page format, one page). Nothing else is needed.

## 0. Setup (once)

```bash
git clone https://github.com/Youtouch/BetterArtifacts ../BetterArtifacts
node ../BetterArtifacts/tools/review.mjs doctor --fix   # installs Assets/Editor/ReviewKitBridge.cs, pings Unity
```

Run everything from the Unity project root. Node 18+. `doctor` prints one line per check and ends with "ready" or
the things to fix; `--fix` also makes `ReviewKit/inbox` and adds `ReviewKit/` to `.gitignore`. Unity compiles the
new script only when its window gets focus: ask the developer to click into Unity once (or press Ctrl+R / Cmd+R),
then run `doctor` again until it says "ready".

The bridge can also come in as a Unity package instead of a copy in `Assets/Editor`: Window > Package Manager >
+ > Install package from git URL, and paste
`https://github.com/Youtouch/BetterArtifacts.git?path=/engines/unity#v0.27.5` (any release tag works). `doctor` sees
the package in `Packages/manifest.json` and copies nothing; keep only one of the two, Unity won't compile both.

## 1. Talk to the editor

```bash
node ../BetterArtifacts/tools/review.mjs ask ping       # ReviewKit/outbox/ping.json: {"ok":true,"summary":"pong",...}
```

`ask` takes `ping`, a command file, or inline JSON; it drops the command in `ReviewKit/inbox`, waits for the answer
in `ReviewKit/outbox/<name>.json` (30 s, `--timeout` to change), prints it, and says why when none comes.
Any language can do the same by hand: write `inbox/<name>.tmp`, rename it to `.json`, read `outbox/<name>.json`.
Unity closed: batch mode, step 6.

## 2. Export the values

```json
{"cmd":"export", "target":"Assets/UI/InventoryTheme.asset", "fields":["grid.columns","grid.slotSize","accent"]}
```

`target` is an asset (path with its extension), or a scene object written from its root, `"Scene/Canvas/Inventory"`,
with `"component":"InventoryView"`. No `fields` = every visible field (numbers, bools, colors, enums, text). The
answer's `tokens` carry each value's `~path`. Keep the 8 to 30 that matter. Save it as `ReviewKit/export.json` and send it:
`review.mjs ask ReviewKit/export.json` (answer in `ReviewKit/outbox/export.json`).

## 3. Write the page

```bash
node ../BetterArtifacts/tools/review.mjs new ReviewKit/inventory ReviewKit/outbox/export.json
```

This writes `ReviewKit/inventory/review.json`: the tokens, panels that fit them, Today and three empty proposals.
Fill `title`, `question`, `search`, each `summary`, and the values a, b and c change: three proposals that differ
in idea, each a few values. Format: REVIEW-JSON.md.

## 4. Capture each option (when the thing shows in a camera)

```bash
node ../BetterArtifacts/tools/review.mjs capture ReviewKit/inventory/review.json ReviewKit/capture.json "Main Camera"
node ../BetterArtifacts/tools/review.mjs ask ReviewKit/capture.json --timeout 120     # "files": [".../today.png", ".../a.png", ...]
```

It writes the capture command from review.json (each option's values by `~path`, so you never type them twice)
and adds a "Game view" panel that shows `captures/<option>.png`. Unity sets each option's values, renders the
camera (overlay canvases too), puts every value back. Skip this step when a panel draws the thing live
(`particles`, `motion`, `sfx`, `music`, `table`). Changed the values later? Run it again.

Then build, and fix every error and warning it prints (it copies the captures next to the page):

```bash
node ../BetterArtifacts/tools/review.mjs ReviewKit/inventory/review.json ReviewKit/pages/inventory
```

## 5. Show it, get the feedback

Use the pipeline the developer or the project names, and **local** if none is named
([PIPELINES.md](PIPELINES.md)).

- **local (default):** give the developer the full path to `ReviewKit/pages/inventory/index.html` and one line per
  proposal. They open it, press Send (it copies the feedback) and paste it in your chat, or into Unity with
  *Tools > Review Kit > Apply Feedback From Clipboard*.
  Only if they ask to skip the pasting: start `node ../BetterArtifacts/tools/serve.mjs ReviewKit/pages` in the
  background, give them http://localhost:4417/inventory/ (http://localhost:4417/ lists every review and where it
  stands), and run `node ../BetterArtifacts/tools/review.mjs wait ReviewKit/db inventory` in the background: it ends
  when they press Send and prints the digest and the commands for the next steps. The feedback is
  `ReviewKit/db/feedback/inventory-r1-local.json`; reply by writing `ReviewKit/db/agent/inventory.json`.
- **claude:** `publish_files` the folder `ReviewKit/pages/inventory` (media at their relative paths), then
  `declare_capabilities` (with the version publish returned) and
  `{"db":{},"user":{},"dictation":{},"sample":{},"downloads":true,"ui":{"claims":"all"}}`. Send the link and one line per
  proposal. Feedback: `db_list` collection `feedback` (document `<review>-r<round>-<user>`, `review` from
  review.json). Reply: `db_write` to `agent/inventory`.
- **host:** upload the folder to the developer's static host, after they agree; feedback comes back as in local.

Read the feedback's `digest` (REVIEW-JSON.md shows one).

## 6. Apply the pick

Save the feedback document you read as a file and point at it, or put it in the command as an object (not a
string): `"feedback": {...}`. The digest text alone works too (`"feedback": "REVIEW ...\nAPPLY b: ..."`).

```json
{"cmd":"apply", "feedback":"<the digest text the developer pasted, or the feedback JSON>"}
{"cmd":"apply", "file":"ReviewKit/db/feedback/inventory-r1-local.json"}          (a feedback file)
```

Save it as `ReviewKit/apply.json` and send it with `review.mjs ask ReviewKit/apply.json --timeout 300` (the
developer confirms in the editor first).

Unity asks the developer to confirm, writes everything as **one undo step**, saves, and answers `applied`
(`src`, `was`, `now`) and `skipped` (with why). Do by hand what values can't say (layout moves, marks, notes), and
tell the developer what you applied and what you didn't.

Unity closed (no dialog, so only after the developer said yes; the editor binary's path is in Unity Hub):
`Unity -batchmode -projectPath . -executeMethod ReviewKitBridge.RunFromCommandLine -reviewCommand ReviewKit/cmd.json -reviewResult ReviewKit/result.json`

## 7. Next round

```bash
node ../BetterArtifacts/tools/review.mjs next ReviewKit/inventory/review.json ReviewKit/db/feedback/inventory-r1-local.json   # add --applied after step 6
```

It keeps round 1 as `review.r1.json`, folds the developer's tweaks into their options (their own version becomes
an option), and prints the notes and marks left to answer; `--applied` makes the pick the new Today. Change the
options, add a `changes` line per thing you did, capture again if you capture, build (it marks what changed),
show it again, and send `reply.r1.json` filled in as the reply.

`next` needs the feedback as a file (serve.mjs, or the claude database saved to a file). With a pasted digest,
edit `review.json` by hand: `"round": 2`, `changes`, and per option `was` or `"new": true`.

## Without an agent

**Tools > Review Kit > Review Notes** is a window for the developer: open feedback files, click a note to select its
object, answer it, apply the pick, and make a page from pictures of the scene. `doctor --fix` installs it beside the
bridge. Guide to send them: [connect/engines.md](connect/engines.md).

## If something goes wrong

Run `node ../BetterArtifacts/tools/review.mjs doctor` first: it names most of these.

| You see | Do |
|---|---|
| `ask` says Unity did not read the command | The script isn't running: read the Unity console. A compile error there: send it to the developer word for word and stop. |
| Answers only when Unity is in front | Preferences > General > Interaction Mode: No Throttling. |
| `no asset at …`, `no object at …` | Use the exact path export gave back: `Assets/…` with the extension, or `Scene/Root/Child`. |
| `has no field "…"` | Use the field paths export printed, not the names shown in the Inspector. |
| Captures all look the same | The values don't show from that camera: add `"Main Camera"` (or the right one) to `review.mjs capture`. |
| `wait` exits 1 | The developer hasn't pressed Send yet: run it again. |
| `the developer cancelled the apply` | They said no in Unity's dialog: ask them, don't send it again. |
| Page says it "cannot reach the agent here" on Send | Normal for a local file: the feedback was copied, ask them to paste it. |

## Rules

- Values come from the project (export), never invented. A proposal that needs a new field says so.
- Apply nothing before the developer picks. The first apply goes on assets under source control.
- The bridge has not been run inside Unity yet: report the exact outbox answer or console error if it fails.
