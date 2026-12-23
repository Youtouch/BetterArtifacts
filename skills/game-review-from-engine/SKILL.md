---
name: game-review-from-engine
description: Run a visual review from inside a Unity or Unreal project - export the values in question from the project's assets, capture Today and each proposal, write one small review.json, build and show the review page (local by default), then write the developer's pick back into the assets. Use when you work in a game engine project and the developer has to see, hear or play options to decide (UI theme or layout, VFX, camera, feel, balance, sound) rather than read them.
---

# Review from a game engine project

`<kit>` is the BetterArtifacts checkout: two folders above this skill in the repository. If the skill was
installed somewhere else, your project or role instructions name it; `tools/`, `docs/`, `kit/`, `engines/` and
`examples/` below are inside it.

You are in the project; the developer wants to see options before you change assets. Keep it to these steps.
Format, one page: [docs/REVIEW-JSON.md](../../docs/REVIEW-JSON.md). Full guide, only if needed: [docs/ENGINES.md](../../docs/ENGINES.md).

1. **Question.** One sentence the developer answers. Pick the asset(s) it touches.
0. **From cold:** follow [docs/QUICKSTART-UNITY.md](../../docs/QUICKSTART-UNITY.md) or
   [docs/QUICKSTART-UNREAL.md](../../docs/QUICKSTART-UNREAL.md). With the editor open you send the bridge JSON
   commands through `ReviewKit/inbox/` (ping, export, capture, apply); with it closed, one command line.
2. **Export the values** with the bridge, don't read the asset yourself:
   - Unity: `engines/unity/Editor/ReviewKitBridge.cs` (copy into an `Editor` folder), select the asset or object,
     *Tools > Review Kit > Copy Tokens From Selection*, or call `ReviewKitBridge.ExportTokens(obj)`.
   - Unreal: `review_kit_bridge.export_tokens("/Game/…/DA_X", {"Flame.Rate": (0, 400), ...})`.
   You get lines like `"rate": "0..400 =60 @Flame ~/Game/FX/DA_X.Flame.Rate"`. Keep the 8-30 that matter.
   A whole particle layer can be one line: `"flame": "particles @Flame ~/Game/FX/DA_X.Flame"`.
3. **Decide 3 proposals that differ in idea.** For each, only the values that change (often 5-12).
4. **Show them.** Pick what fits:
   - Captures: once review.json holds the proposals, `node tools/review.mjs capture <review.json>
     ReviewKit/inbox/capture.json [camera]` writes the engine's capture command from it (values by `~path`,
     never typed twice) and adds the `shot` token and a `{ "image": "{shot}" }` panel to the page.
   - Live: `particles`, `motion`, `sfx` and `table` panels draw from the values, so every slider works.
   - Both: a capture panel beside a live one.
5. **Write `review.json`**: `node tools/review.mjs new <folder> <export answer>` writes a starter; fill in `review`, `title`, `question`, `search`, `tokens`, `panels`, `options` (Today first,
   with its `summary`). Copy the closest of `examples/unity-inventory/review.json` and
   `examples/unreal-campfire/review.json`.
6. **Build and check:** `node tools/review.mjs review.json dist/<review>`. Fix every error and warning, then look at it: `node tools/look.mjs dist/<review>`.
7. **Show it** through the pipeline the developer or the project names, **local** if none is named
   ([docs/PIPELINES.md](../../docs/PIPELINES.md)). Local: give the full path to `dist/<review>/index.html`.
8. **Read the feedback:** `node tools/review.mjs read <file>` (skill `game-review-feedback`); on claude, `db_list` collection
   `feedback`, and read `digest`.
9. **Apply.** The `apply` block holds the pick's values with their paths. Run it through the bridge
   (Unity inbox `{"cmd":"apply","feedback":"…"}` or *Apply Feedback From Clipboard*; Unreal `apply_feedback(json)`): one undo step, assets saved. Then handle what it
   can't: layout moves, marks, notes. Say what you applied and what you didn't. For round 2, edit the same
   `review.json` (`"round": 2`, `changes`, `was`, `new`).

Rules: values come from the project, never invented; a proposal that needs a new field says so in its summary;
apply nothing before the developer picks; the bridges are untested inside the engines, so the first apply goes
on assets under source control.
