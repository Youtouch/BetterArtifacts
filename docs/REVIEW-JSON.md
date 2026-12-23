# review.json in one page

The only format an agent needs. `node tools/review.mjs new <folder> [export.json]` writes a starter;
`node tools/review.mjs capture review.json inbox/capture.json` asks the engine for a picture per option;
`node tools/review.mjs review.json out/` turns it into one web page; fix what it prints.
All of it: `skills/game-review-page/references/format.md`.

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
    { "id": "a", "label": "Dense", "summary": "The idea in a line.", "tokens": { "cols": 10, "shot": "captures/a.png" } }
  ] }
```

**Top:** `review` (id, same every round), `round`, `title`, `question` (what the developer
answers), `search`, `view` (`grid` `side` `wipe` `overlay` `single`), `loop` (seconds, or `"auto"`; turns on the timeline),
`columns`, `stage` (game pixels), `theme` (the game's look:
`{"accent": "#e8b64c", "mode": "dark"}`), `blind` (hide names till the pick). `labels` (`["bug"]`: note labels). `sweep` (`"height 10 14 18"`: an option per value).

**Token:** `[unit|type|a|b|c] [min..max[/step]] =default @Group :Label ~where/it/lives ?tooltip`
- units `px ms s deg % hz x db`; types `color bool text image`; `a|b|c` a choice; `_` is a space in text.
- `start=Left|center` names a choice. Give every token a `?tooltip`.
- `~path` comes back with the pick: Unity `Assets/X.asset#field.sub`, Unreal `/Game/Dir/Asset.Field.Sub`.
- A block name is a whole set (`fire-rate`…): `particles` `motion` `sfx` `music` `dialogue` `sprite` `shake` `label` `transition` `camera` `popup` `meter`.

**Options:** Today first, then `a` `b` `c`. Each inherits Today's values (or `"extends": "a"`); write only what
differs. `summary` is one line: the idea and why.

**Panels** (all take `title` `part` `span` `rows` `bg` `show`):
`image`/`video` `"{shot}"` (+ `rate`) · `particles` `["fire"]` + `origin` · `motion` + `items` · `curve` · `sfx` `["hit"]` ·
a set's name for `music` `table` `sequence` `dialogue` (+ `script`) `sprite` (+ `frame`) `camera` `label` (+ `say` `on`), and
`shake` `popup` `meter` (+ `image`), `transition` (+ `from` `to`) · `map` `"{layout}"` · `icons` `"{icon}"` + `sizes` `on` ·
`controls` `["jump"]` · `swatches` `["accent"]` · `text` `"{expr}"` · `html`. `table` `sequence` `map` `dialogue` read `"data"`.
`{expr}`: tokens, numbers, `+ - * / ( ) ? : < > == && || !`, `min max round clamp lerp fixed contrast`.

**Round 2:** `node tools/review.mjs next review.json feedback.json [--applied]` keeps round 1,
folds the developer's tweaks in, writes a reply skeleton and lists the notes and marks left.
Change the options; the build marks what changed (`was`, `new`). Add `changes` lines for what you did.
Close each note in `reply.r1.json`: `done:`, `won't do:` or a question.

## Feedback, as you get it back

Read `digest`; open `options`, `marks`, `apply` only if needed.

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
that differ from Today; an entry starting `#` (Unity) or `.` (Unreal) is in the asset before it. Engine
bridges take this as is; with none, `node tools/review.mjs apply feedback.json` writes it into `.json`
files (`~src/theme.json#a.b`), CSS and SCSS (`~src/a.css#:root/--gap`, `~_v.scss#$gap`), `.ts`/`.js` objects
(`~src/theme.ts#theme.radius`), design tokens and Godot `.tscn`/`.tres` (`~ui/hud.tscn#Health:modulate`), the rest by hand. Reply on the page with
`{"round":1, "message":"Going with B.", "replies":{"b#1":"Done"}, "notes":{"a":"Too dense"}}`
(`b#1`: option b's mark 1).
