---
name: game-review-page
description: Build a review page (a local web page by default, or a claude.ai artifact or hosted page) that shows the game's current state next to your proposals, so the developer can compare, tweak, draw on and rate them, then send feedback back to you. Use whenever you would otherwise describe options in text for anything a developer has to see, hear or feel to decide - UI layout and color, HUD, menus, VFX, hit feel, sound, animation timing, camera, gameplay tuning, art direction, video, or a web app's screens and forms.
---

# Game review page

A review page is one HTML file built on the review kit (`kit/review-kit.js`). You write a JSON config,
one template per option, and optionally a mount for anything that moves or makes sound. The kit gives
the developer everything else for free:

- Today plus your proposals, as tabs (keys 1-9, or swipe on a phone): single, side by side (S), wipe (W, one
  over the other with a draggable line) or grid (G). Hold Space, or the Hold for Today button, to flash Today.
  Pinch or Ctrl+wheel to zoom in on details.
- A Tweak panel with a control for every token, a dropper to take any color from the picture, "use this group
  from another option", "Make my version", and ×3 on any number (three versions a round step apart, side by
  side), so one range on a token gives the developer a sweep for free.
- A move tool: drag, scale, hide or reorder any `data-part`, or nudge it with arrow buttons on a phone.
- Marks: pin, pen, circle, arrow, cross, in four meanings (dislike, change, like, idea), each with a label.
- Stars, a pick, notes per option and overall, dictation, and "Ask Claude for a variant".
- A timeline for media and mounts: play, pause, scrub, frame step, slow motion (½, ¼, 1/10), loop, sound on/off,
  with your key moments marked on it ("Contact"). Marks record the time and the nearest moment: `@0.62s (Contact +0.07s)`.
- Works the same on a phone: tools in a bottom bar, the panel as a sheet, touch drawing, help on the `?` button.
- Send: saves the feedback to the page's database and gives a short text digest the developer can copy.

You never build any of that UI. Spend your effort on the proposals.

## Steps

`<kit>` is the BetterArtifacts checkout: two folders above this skill in the repository. If the skill was
installed somewhere else, your project or role instructions name it; `tools/`, `docs/`, `kit/`, `engines/` and
`examples/` below are inside it.

1. **Pin down the question.** One sentence the developer answers, like "How should the combat HUD be organized,
   and which color scheme fits?". It goes in `question`.
2. **Get Today right.** Rebuild the current state faithfully from the code, scene, screenshots or description.
   Today is always the first option, id `today`. The developer judges every proposal against it.
   If the question is about many finished pictures at once (which of these, or are these screens right after the
   change), skip steps 2 to 6: `node tools/set.mjs choose <folder>`, `compare <before> <after>` or, for a document, `document <v1.pdf> [<v2.pdf>]` builds the page
   ([docs/PICTURES.md](../../docs/PICTURES.md)).
3. **Make 3 proposals that differ in idea, not in shade.** Each gets a 2-3 word `label` and a `summary` that says
   the idea and why in one or two sentences. Three is the default; go to 2 or 5 only when the question calls for it.
4. **Expose the right knobs as tokens.** 8-30 tokens, grouped by what the developer thinks about:
   Colors, Layout, Sparks, Feel, Sound. Write each as one line: `"gap": "px 0..40 =12 @Layout"`, and add
   `~path` when the value lives in a game asset, so the pick can be written back. A whole particle layer,
   entrance animation or UI sound is one line (`"flame": "particles @Flame"`). Options list only what differs
   from Today. A token is a CSS variable `var(--name)` in templates, and `tokens['name']` in mounts.
   Format on one page: [docs/REVIEW-JSON.md](../../docs/REVIEW-JSON.md); everything else in
   [references/format.md](references/format.md), "Short form".
5. **Name every piece with `data-part`.** Names are how marks and moves come back to you ("cross out [minimap]").
   Use the names from the game's code where they exist (`health-bar`, not `div3`). Nest parts for groups.
6. **Write it.** If panels can show it (captures, video, particles, motion, curves, sounds, tables, swatches,
   text), write only a `review.json` and build it with `node tools/review.mjs review.json dist/<review>`: no HTML.
   From Unity or Unreal, follow the `game-review-from-engine` skill. Otherwise write it from `kit/starter.html`
   into `reviews/<review>/index.html` (or wherever the project keeps them).
   Recipes for UI, VFX, sound, video, gameplay and images: [references/recipes.md](references/recipes.md).
   Copy the closest example: `examples/unity-hud` (UI), `examples/impact-fx` (VFX and sound),
   `examples/jump-feel` (playable gameplay), `examples/torch-vfx` (particles), `examples/menu-flow` (screens,
   animation timing, UI sounds), `examples/weapon-balance` (a stats table), `examples/sprite-palette`
   (readability checks), and, JSON only: `examples/unity-inventory`, `examples/unreal-campfire`,
   `examples/cutscene-timing` (sequence), `examples/level-layout` (map), `examples/npc-dialogue` (dialogue), `examples/slime-hop` (sprite), `examples/hit-shake` (shake), `examples/scene-transition` (transition), `examples/camera-follow` (camera), `examples/gamepad-controls` (controls), `examples/damage-numbers` (popup), `examples/health-bar` (meter), `examples/item-icons` (icons at every size), `examples/prompt-text` (text readability), `examples/music-loop` (music), and, not a
   game, `examples/web-checkout` (a web form from `html` panels with bindings, and a `table`).
   Full config format: [references/format.md](references/format.md).
7. **Check and build:**
   ```bash
   node tools/check.mjs reviews/<review>/index.html     # errors and warnings, with "did you mean"
   node tools/build.mjs reviews/<review>/index.html dist/<review>
   ```
   Fix every error and warning. If you can open a browser, open the built page with `#rk-audit` at the end of
   its address and fix what it lists (text cut off or on top of other text). The build inlines the kit (artifacts can't load it from GitHub) and copies
   local images, audio and video next to `index.html`.
8. **Show it** through the pipeline the developer or the project names, **local** if none is named
   ([docs/PIPELINES.md](../../docs/PIPELINES.md)). Local: the files stay in the output folder, nothing is uploaded.
   claude: `publish_files` every file, then `declare_capabilities`. host: upload the folder, after they agree.
9. **Tell the developer** in two or three lines: the full path or link, the question, and one line per proposal.
   Local and host: ask them to press Send and paste what it copies. Then read it with the `game-review-feedback`
   skill.

For round 2, copy the page, set `"round": 2`, make the developer's pick (or "my version") one of the
options, and change what their feedback asked for. Keep the same `review` id. Say what changed with
`changes`, `was` and `new` (format.md, "Round 2 and later"), so the page can mark it for the developer.

## Rules that keep pages good

- Same stage for every option (`stage.width/height` in game pixels: 1920x1080 for a HUD, smaller for a widget).
- Build the stage like the game: absolute positions in stage pixels, the game's fonts where possible.
- Show the context. A HUD over a scene, a button inside its menu, an effect hitting its target.
  Use `stage.backdrop` for what stays the same in every option. The developer can also drop their own
  screenshot or video behind the options.
- Things that move must loop and restart together: set `"loop"` (seconds) and draw every frame from `ctx.time()`.
  Name the beats that matter in `"moments"` so the developer can jump to them and their marks say "Contact +0.07s".
- Whole web pages or prototypes to choose from (you wrote three `.html` mockups): `node <kit>/tools/pages.mjs a.html b.html c.html
  --out <folder>` makes the review; `--now` when the first is what exists today, `--at phone` or `both` for sizes. Notes come
  back with the element's selector.
- Sound plays only for the option in focus (`ctx.sound()`); replay it when a sound token changes.
- Images, audio, video: local files next to the page, or `data:` URLs. No remote URLs, no `alert()`.
- Scripts only inline or from cdnjs.cloudflare.com, cdn.jsdelivr.net/npm, unpkg.com.
- Keep tokens honest: every token must visibly or audibly change something.
- For feel, timing and sound, where knowing which option is Today sways the pick, set `"blind": true`:
  names and order stay hidden until the developer picks.
