# review.json in one page

The only format an agent needs. `node tools/review.mjs new <folder> [export.json]` writes a starter;
`node tools/review.mjs capture review.json inbox/capture.json` asks the engine for a picture per option;
`node tools/review.mjs review.json out/` turns it into one web page; fix what it prints.
Full reference: `skills/game-review-page/references/format.md`.

```json
{ "review": "inventory", "round": 1, "title": "Inventory screen",
  "question": "Which layout should we build?", "search": "One sentence on what the page shows.",
  "view": "grid", "loop": 4, "columns": 2, "stage": { "width": 1280, "height": 720 },
  "tokens": {
    "cols":   "4..12 =6 @Grid :Columns ~Assets/UI/Inv.asset#grid.columns",
    "accent": "color =#e8b64c @Colors ~Assets/UI/Inv.asset#accent",
    "mode":   "slide|fade|pop =fade",
    "shot":   "image =captures/today.png",
    "fire":   "particles @Fire ~/Game/FX/DA_Fire.Flame"
  },
  "panels": [ { "image": "{shot}", "span": 2, "part": "capture" }, { "particles": ["fire"] },
              { "text": "{cols} columns, {mode}", "title": "Grid" } ],
  "options": [
    { "id": "today", "label": "Today", "summary": "What ships now." },
    { "id": "a", "label": "Dense", "summary": "The idea, in one line.", "tokens": { "cols": 10, "shot": "captures/a.png" } }
  ] }
```

**Top:** `review` (id, same every round; names the feedback), `round`, `title`, `question` (what the developer
answers), `search`, `view` (`grid` `side` `wipe` `overlay` `single`), `loop` (seconds, or `"auto"`; turns on the timeline),
`columns` (panel grid), `stage` (game pixels; scaled to fit), `theme` (the page in the game's look:
`{"accent": "#e8b64c", "mode": "dark", "stage": "#000000", "font": "Inter, sans-serif"}`), `blind` (`true`: names and order hidden until the pick; for feel and sound). `sweep` (`"height 10 14 18"`: an option per value, only that token changed).

**Token:** `[unit|type|a|b|c] [min..max[/step]] =default @Group :Label ~where/it/lives ?hint`
- units `px ms s deg % hz x db`; types `color bool text image`; `a|b|c` a choice; `_` is a space in text.
- a choice can carry a display name: `flex-start=Left|center|flex-end=Right` (the value is kept, the name is shown).
- `?hint` is the tooltip for that setting; give every setting one so no internal key shows.
- `~path` comes back with the pick: Unity `Assets/X.asset#field.sub`, Unreal `/Game/Dir/Asset.Field.Sub`.
- A block name expands to a whole set (`fire-rate`, `fire-color`…): `particles` `motion` `sfx` `music`.

**Options:** Today first, then `a` `b` `c`. Each inherits Today's values (or `"extends": "a"`); write only what
differs. `summary` is one line: the idea and why.

**Panels** (all take `title` `part` `span` `rows` `bg` `show`):
`image`/`video` `"{shot}"` (+ `rate` for a video) · `particles` `["fire"]` + `origin` · `motion` + `items` · `curve` · `sfx` `["hit"]` ·
`music` `"theme"` · `table` `"name"` · `sequence` `"name"` · `map` `"{layout}"` + `speed` `near` ·
`swatches` `["accent"]` · `text` `"{expr}"` · `html`.
`table`, `sequence` and `map` read `"data": { "name": {...} }`: copy the shape from `examples/weapon-balance`
(table), `examples/cutscene-timing` or `examples/level-layout`.
`{expr}`: token names, numbers, `+ - * / ( ) ? : < > == && || !`, `min max round clamp lerp fixed`.

**Round 2:** `node tools/review.mjs next review.json feedback.json [--applied]` keeps round 1,
folds the developer's tweaks in, writes a reply skeleton and lists the notes and marks left.
Change the options; the build marks what changed (`was`, `new`). Add `changes` lines for what you did.
Close each note in `reply.r1.json`: `done:`, `won't do:` or a question.

## Feedback, as you get it back

Read `digest` only; open the JSON's `options`, `marks` and `apply` when the digest isn't enough.

```
REVIEW inventory r1: Inventory screen
PICK b "Grid and details" | stars a=2 b=4/5
OVERALL "Go with B."
[b] "Grid and details"
  note: "Slots feel small."
  values: slot 56→72
  1. change pin [slot] "bigger" @1.2s
APPLY b: Assets/UI/Inv.asset#grid.columns=6; #grid.slotSize=72; #accent=#2ee6c5
```

`values` are the developer's own tweaks (Today's value → theirs). `APPLY` is what to write: the pick's values
that differ from Today; an entry starting `#` (Unity) or `.` (Unreal) is in the asset before it. The engine
bridges take this text as is; with no engine, `node tools/review.mjs apply feedback.json` writes it into `.json`
files (`~src/theme.json#a.b`) and Godot `.tscn`/`.tres` (`~ui/hud.tscn#Health:modulate`), the rest by hand. Reply on the page with
`{"round":1, "message":"Going with B.", "replies":{"b#1":"Done"}, "notes":{"a":"Too dense"}}`
(`b#1` is option b's mark 1).
