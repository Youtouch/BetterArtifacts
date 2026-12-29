# review.json in one page

`node tools/review.mjs new <folder> [export.json]` writes a starter;
`… capture review.json inbox/capture.json` asks the engine for a shot per option;
`… review.json out/` makes the page; fix its errors.
All: `skills/game-review-page/references/format.md`.

```json
{ "review": "inventory", "round": 1, "title": "Inventory screen",
  "question": "Which layout should we build?", "search": "Inventory layout options.",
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
    { "id": "a", "label": "Dense", "summary": "More slots.", "tokens": { "cols": 10, "shot": "captures/a.png" } }
  ] }
```

**Top:** `review` (stable id), `round`, `title`, `question`,
`search`, `view` (`grid` `side` `wipe` `overlay` `single`), `loop` (seconds or `"auto"` for timeline),
`columns`, `stage` (pixels), `theme` (`{"accent": "#e8b64c", "mode": "dark"}`), `blind` (hide names until pick). `labels` (`["bug"]`). `checklist` (`["Logo is new"]`). `sweep` (`"height 10 14"`: option per value). `lang` (`"fr"`). `widths` (`[390, 1280]`: live pages at each).

**Token:** `[unit|type|a|b|c] [min..max[/step]] =default @Group :Label ~where/it/lives ?tooltip`
- units `px ms s deg % hz x db`; types `color bool text image`; `a|b|c` a choice; `_` is a space in text.
- `start=Left|center` names a choice. Every token gets a `?tooltip`.
- `~path` comes back with the pick: Unity `Assets/X.asset#field.sub`, Unreal `/Game/Dir/Asset.Field.Sub`.
- A block name is a whole set (`fire-rate`…): `particles` `motion` `sfx` `music` `dialogue` `sprite` `shake` `label` `transition` `camera` `popup` `meter`.

**Options:** Today first, then `a` `b` `c`. Each starts from Today (or `"extends": "a"`):
write what differs. `summary`: the idea and why, in a line.

**Panels** (all take `title` `part` `span` `rows` `bg` `show`):
`image`/`video` `"{shot}"` (+ `rate`) · `page` `"{mock}"` (live `.html`, + `width`) · `particles` `["fire"]` + `origin` · `motion` + `items` · `curve` · `sfx` `["hit"]` ·
a set's name for `music` `table` `sequence` `dialogue` (+ `script`) `sprite` (+ `frame`) `camera` `label` (+ `say` `on`), and
`shake` `popup` `meter` (+ `image`), `transition` (+ `from` `to`) · `map` `"{layout}"` · `icons` `"{icon}"` + `sizes` `on` ·
`controls` `["jump"]` · `swatches` `["accent"]` · `text` `"{expr}"` · `html`. `table` `sequence` `map` `dialogue` read `"data"`.
`{expr}`: tokens, numbers, `+ - * / ( ) ? : < > == && || !`, `min max round clamp lerp fixed contrast`.

**A text to read and mark:** no `panels`, `tokens` or `options` but `"text": "docs/spec.md"`, or a list of files ([TEXT.md](TEXT.md)).
**Many pictures:** no `panels` or `options` but `"set": { "folder": "shots", "limit": 15 }` (keep, maybe, no)
or `{ "before": "old", "after": "new" }`: [PICTURES.md](PICTURES.md).

**Round 2:** `node tools/review.mjs next review.json feedback.json [--applied]` folds the developer's tweaks
in, writes a reply skeleton and lists what is left.
Change the options; say what in `changes`.
Close each note in `reply.r1.json`: `done:`, `won't do:`, a question.

## Feedback you get back

Read `digest`; the rest only if needed.

```
REVIEW inventory r1: Inventory screen
PICK b "Grid and details" | stars a=2 b=4/5
OVERALL "Go with B"
[b] "Grid and details"
  note: "Slots feel small."
  values: slot 56→72
  1. change pin [slot] "bigger" @1.2s
APPLY b: Assets/UI/Inv.asset#grid.columns=6; #grid.slotSize=72; #accent=#2ee6c5
```

`values`: the developer's own tweaks (Today's → theirs). `APPLY` is what to write: the pick's values
that differ from Today; an entry starting `#` (Unity) or `.` (Unreal) is in the asset before it. Engine
bridges take this as is; else `node tools/review.mjs apply feedback.json` writes it into JSON
(`~a.json#a.b`), CSS (`~a.css#:root/--gap`), `.ts` (`~a.ts#radius`) and Godot (`~a.tscn#Health:modulate`)
files, the rest by hand. Reply on the page with
`{"round":1, "message":"Going with B.", "replies":{"b#1":"Done"}, "notes":{"a":"Too dense"}}`
(`b#1`: option b's mark 1).
