---
name: game-review-page
description: Build a review page - one HTML file that shows what there is now next to your proposals, so a person can compare, change values, draw on them, pick one and send exact notes back to you. Use whenever you would otherwise describe options in text for something a person has to see, hear or feel to decide - UI layout and color, screens before and after a change, HUD, menus, VFX, hit feel, sound, animation timing, camera, gameplay tuning, art direction, clips, photos, icons, web pages and prototypes - or read and correct, like a spec, a design doc or a plan in Markdown - in games, apps, websites, art or video.
---

# Review page

`<kit>` is the BetterArtifacts checkout: two folders above this skill in the repository. If the skill was
installed somewhere else, your project or role instructions name it; `tools/`, `docs/`, `kit/`, `engines/` and
`examples/` below are inside it.

The page gives the person everything: comparing, sliders, drawing, stars, a pick, a play bar, Send. You only make the options. Run commands from the
project's folder. Each one says what to fix, and `--help` lists its options, so there is no need to read the source.

## 1. Take the shortest way

| You have | Run |
|---|---|
| 2 to 9 clips, pictures, sounds or 3D models of one thing | `node <kit>/tools/show.mjs <files or folder> --out reviews/<name> --now <the one in use>` |
| Many pictures, some to choose | `node <kit>/tools/set.mjs choose <folder> --out reviews/<name> --limit <how many>` |
| The same screens before and after | `node <kit>/tools/set.mjs compare <before> <after> --out reviews/<name>` |
| A Markdown or text file: a spec, a design doc, your own plan | `node <kit>/tools/text-review.mjs <file.md> [<more>] --out reviews/<name>` |
| A PDF, page by page | `node <kit>/tools/set.mjs document <v1.pdf> [<v2.pdf>] --out reviews/<name>` |
| Web pages or prototypes (`.html`, a folder each) | `node <kit>/tools/pages.mjs <a> <b> <c> --out reviews/<name> --now` |
| Something to draw or tune, with values: a dialog, a HUD, a jump, a palette | section 2 |
| A Unity or Unreal project | the `game-review-from-engine` skill |

The first five write and build the page: give a `--question` and a `--title`, names and a line for each option, and go to section 3.
When the answer goes back to a person and not to you, add `--from <their name>`.

## 2. A page with values

1. **`node <kit>/tools/review.mjs new reviews/<name> --from <config file>`** writes `review.json` with a token for each value in the file and the path it goes
   back to. Keep the 8 to 30 that matter. No config file: leave `--from` out.
2. **Fill it in** from [docs/REVIEW-JSON.md](../../docs/REVIEW-JSON.md), one page. Drawing the thing with your own markup:
   [docs/HTML-PANEL.md](../../docs/HTML-PANEL.md). Particles, motion, sound, sprites, maps, dialogue and more have a ready panel, one line each: the table in
   [references/recipes.md](references/recipes.md) says which, with an example to copy.
3. **`node <kit>/tools/review.mjs reviews/<name>/review.json <out folder>`** builds it. Fix every error and warning.

What makes it worth looking at:

- **Today first, and true to what there is.** Every proposal is judged against it.
- **Three proposals that differ in idea, not in shade**, each with a 2 or 3 word `label` and a `summary` that says the idea and why.
- **Real context**: a HUD over a scene, a button in its menu. The same `stage` for every option.
- **`part` or `data-part` names from the code**: notes come back as `[health-bar]`.
- **Every token changes something you can see or hear**; options list only what differs from Today. Values come from the project, never invented.
- Things that move share one `loop`; name the beats in `moments`. For feel and sound, `"blind": true` hides the names until they pick.

Only something the panels can't do (a playable level, your own canvas) needs a page written by hand: `kit/starter.html` and [references/format.md](references/format.md), then
`tools/check.mjs` and `tools/build.mjs`.

## 3. Look, then hand it over

`node <kit>/tools/look.mjs <page>` saves a picture of the page with the computer's own browser and lists text that is cut off. Open the picture. If it finds no browser,
don't search for one or write a check of your own: the build has checked the page. Say that you haven't seen it.

Then tell the person, in a few lines: the full path of the file (or the link), the question, one line per option, and anything you noticed that they should look at first. They open it,
press **Send**, and give you the file it saves or the text it copies. One file can go by mail or chat; an iPhone needs a link ([docs/SHARE.md](../../docs/SHARE.md)).
Publish on claude.ai or a web host only when they ask: [docs/PIPELINES.md](../../docs/PIPELINES.md).

## 4. Their answer

`node <kit>/tools/review.mjs read <file>`, then the `game-review-feedback` skill. Change nothing in the project before they picked.
