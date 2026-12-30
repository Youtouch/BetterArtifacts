# Quickstart for an Unreal agent

You work in an Unreal Engine project. The developer wants to **see** options before you change anything (VFX,
UI theme, camera, feel, balance, sound). You build one review page with **Today + 3 proposals**, the developer
tweaks, draws and sends feedback, and you write their pick back into the assets. By default the page is a file on
the developer's computer (nothing hosted); on the Unreal side there is one editor Python file.

**For the people in the editor** there is a review window: effects frame by frame, from every player's screen, with live
values, and animations, models, materials, sounds, textures, interface screens, levels and texts. See [UNREAL-EFFECTS.md](UNREAL-EFFECTS.md). It needs no
agent, and it also opens the pages you make, from `ReviewKit/<name>/index.html`.

Read this file and `../BetterArtifacts/docs/REVIEW-JSON.md` (the page format, one page). Nothing else is needed.

## 0. Setup (once)

```bash
git clone https://github.com/Youtouch/BetterArtifacts ../BetterArtifacts
node ../BetterArtifacts/tools/review.mjs doctor --fix   # installs Content/Python/review_kit_bridge.py, pings Unreal
```

Run everything from the folder that holds the `.uproject`. Node 18+. `--fix` also makes `ReviewKit/inbox` and adds
`ReviewKit/` to `.gitignore`.
The **Python Editor Script Plugin** must be on (Edit > Plugins). Then, once per editor session, the developer
(or you, if you can) types in the Output Log, Python mode:

```python
import review_kit_bridge as rk; rk.start_inbox()
```

To have it start by itself, add that line to `Content/Python/init_unreal.py` (Unreal runs it at startup).

**Or the plugin**, if the project builds C++: copy `../BetterArtifacts/engines/unreal/BetterArtifacts` to
`Plugins/BetterArtifacts` (and leave out `Content/Python/review_kit_bridge.py`). It carries the same bridge, starts
the inbox when the editor opens, and gives the developer **Tools > Apply Feedback From Clipboard**.

Then run `node ../BetterArtifacts/tools/review.mjs doctor` again: one line per check, ending with "ready" or the
things to fix.

## 1. Talk to the editor

```bash
node ../BetterArtifacts/tools/review.mjs ask ping       # ReviewKit/outbox/ping.json: {"ok":true,"summary":"pong",...}
```

`ask` takes `ping`, a command file, or inline JSON; it drops the command in `ReviewKit/inbox`, waits for the answer
in `ReviewKit/outbox/<name>.json` (30 s, `--timeout` to change), prints it, and says why when none comes.
Any language can do the same by hand: write `inbox/<name>.tmp`, rename it to `.json`, read `outbox/<name>.json`.
Editor closed: step 6.

## 2. Export the values

```json
{"cmd":"export", "target":"/Game/FX/Campfire/DA_Campfire", "fields":{"Flame.Rate":[0,400], "Flame.Color":null}, "group":"Flame"}
```

Unreal Python can't list an asset's properties, so name the fields (a struct field with a dot) and, for numbers,
a `[min, max]` range (`null` = a guess). The answer's `tokens` carry each value's `~path`. Save it as
`ReviewKit/export.json` and send it: `review.mjs ask ReviewKit/export.json` (answer in
`ReviewKit/outbox/export.json`). A whole particle layer can be one token: `"flame": "particles @Flame ~/Game/FX/Campfire/DA_Campfire.Flame"`.

## 3. Write the page

```bash
node ../BetterArtifacts/tools/review.mjs new ReviewKit/campfire ReviewKit/outbox/export.json
```

This writes `ReviewKit/campfire/review.json`: the tokens, panels that fit them, Today and three empty proposals.
Fill `title`, `question`, `search`, each `summary`, and the values a, b and c change: three proposals that differ
in idea, each a few values. Format: REVIEW-JSON.md.

## 4. Capture each option (when the thing shows in the viewport)

```bash
node ../BetterArtifacts/tools/review.mjs capture ReviewKit/campfire/review.json ReviewKit/capture.json
node ../BetterArtifacts/tools/review.mjs ask ReviewKit/capture.json --timeout 120     # "files": [".../today.png", ".../a.png", ...]
```

It writes the capture command from review.json (each option's values by `~path`, so you never type them twice)
and adds a "Game view" panel that shows `captures/<option>.png`. Unreal sets each option's values, takes a high
resolution shot of the active viewport, puts the values back; a few frames per option, and the answer comes when
every file exists. Skip this step when a panel draws the thing live (`particles`, `motion`, `sfx`, `music`, `table`).

Then build, and fix every error and warning it prints (it copies the captures next to the page):

```bash
node ../BetterArtifacts/tools/review.mjs ReviewKit/campfire/review.json ReviewKit/pages/campfire
```

## 5. Show it, get the feedback

Use the pipeline the developer or the project names, and **local** if none is named
([PIPELINES.md](PIPELINES.md)).

- **local (default):** give the developer the full path to `ReviewKit/pages/campfire/index.html` and one line per
  proposal. They open it, press Send (it copies the feedback) and paste it in your chat.
  Only if they ask to skip the pasting: start `node ../BetterArtifacts/tools/serve.mjs ReviewKit/pages` in the
  background, give them http://localhost:4417/campfire/ (http://localhost:4417/ lists every review and where it
  stands), and run `node ../BetterArtifacts/tools/review.mjs wait ReviewKit/db campfire` in the background: it ends
  when they press Send and prints the digest and the commands for the next steps. The feedback is
  `ReviewKit/db/feedback/campfire-r1-local.json`; reply by writing `ReviewKit/db/agent/campfire.json`.
- **claude:** `publish_files` the folder `ReviewKit/pages/campfire` (media at their relative paths), then
  `declare_capabilities` (with the version publish returned) and
  `{"db":{},"user":{},"dictation":{},"sample":{},"downloads":true,"ui":{"claims":"all"}}`. Send the link and one line per
  proposal. Feedback: `db_list` collection `feedback` (document `<review>-r<round>-<user>`, `review` from
  review.json). Reply: `db_write` to `agent/campfire`.
- **host:** upload the folder to the developer's static host, after they agree; feedback comes back as in local.

Read the feedback's `digest` (REVIEW-JSON.md shows one).

## 6. Apply the pick

Save the feedback document you read as a file and point at it, or put it in the command as an object (not a
string): `"feedback": {...}`. The digest text alone works too.

```json
{"cmd":"apply", "file":"ReviewKit/db/feedback/campfire-r1-local.json"}
```

Save it as `ReviewKit/apply.json` and send it with `review.mjs ask ReviewKit/apply.json --timeout 300` (the
developer confirms in the editor first).

Unreal asks the developer to confirm, writes everything in **one transaction** (one Ctrl+Z), saves the assets it
changed, and answers `applied` (`src`, `was`, `now`) and `skipped` (with why). Values are converted to each
property's type (float, int, bool, enum, LinearColor from an sRGB hex, Color, Name, Text). Do by hand what values
can't say, and tell the developer what you applied and what you didn't.

Editor closed (no dialog, so only after the developer said yes; no captures):

```bash
UnrealEditor-Cmd MyGame.uproject -run=pythonscript \
  -script="$PWD/Content/Python/review_kit_bridge.py --command ReviewKit/cmd.json --result ReviewKit/result.json"
```

If the arguments don't reach the script, set `REVIEW_KIT_COMMAND` and `REVIEW_KIT_RESULT` in the environment instead.

## 7. Next round

```bash
node ../BetterArtifacts/tools/review.mjs next ReviewKit/campfire/review.json ReviewKit/db/feedback/campfire-r1-local.json   # add --applied after step 6
```

It keeps round 1 as `review.r1.json`, folds the developer's tweaks into their options (their own version becomes
an option), and prints the notes and marks left to answer; `--applied` makes the pick the new Today. Change the
options, add a `changes` line per thing you did, capture again if you capture, build (it marks what changed),
show it again, and send `reply.r1.json` filled in as the reply.

`next` needs the feedback as a file (serve.mjs, or the claude database saved to a file). With a pasted digest,
edit `review.json` by hand: `"round": 2`, `changes`, and per option `was` or `"new": true`.

## Without an agent

**Tools > Feedback and Pages** in Unreal is for the developer: open feedback files, show what a note is about, answer it,
apply the pick, and make a page from pictures of the viewport. The plugin has it; with the single Python file,
`doctor --fix` installs it, and `import review_kit_panel; review_kit_panel.start()` in `init_unreal.py` starts it.
Guide to send them: [connect/engines.md](connect/engines.md).

## If something goes wrong

Run `node ../BetterArtifacts/tools/review.mjs doctor` first: it names most of these.

| You see | Do |
|---|---|
| `ask` says the developer hasn't allowed programs | They said no to the question that the first command asks. **Tools > Feedback and Pages > Let programs use this editor** (or `rk.start_inbox()`) allows it, unless `ReviewKit/settings.json` has `"off": ["agents"]` |
| `ask` says Unreal did not read the command | The inbox isn't started: run `rk.start_inbox()` in the Output Log (Python), or Tools > Feedback and Pages > Let programs use this editor with the plugin, or turn on the Python Editor Script Plugin. |
| Output Log shows a Python error | Send it to the developer word for word and stop. |
| `no asset at …` | Use the exact path export gave back (`/Game/…`, no extension). |
| export fails on a field | Use the C++ property name (hover it in the Details panel), with `.` into structs. |
| apply `skipped` a value | Its `~path` doesn't match: use the paths export printed. |
| `wait` exits 1 | The developer hasn't pressed Send yet: run it again. |
| `cancelled` | They said no in Unreal's dialog: ask them, don't send it again. |
| Page says it "cannot reach the agent here" on Send | Normal for a local file: the feedback was copied, ask them to paste it. |

## Rules

- Values come from the project (export), never invented. A proposal that needs a new field says so.
- Apply nothing before the developer picks. The first apply goes on assets under source control.
- The bridge is tested here only against a stand-in for the `unreal` module: report the exact outbox answer or
  Output Log line if it fails inside the editor.
