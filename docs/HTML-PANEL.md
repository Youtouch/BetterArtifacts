# Drawing the thing itself: the `html` panel

For a dialog, a form, a HUD, a card: your own markup in a `review.json`, with every value on a slider. The rest of the format:
[REVIEW-JSON.md](REVIEW-JSON.md). `node tools/review.mjs new <folder> --from <config file>` writes the tokens for you.

```json
{ "review": "save-card", "round": 1, "title": "Save card", "question": "Which save card should the menu use?", "search": "A save card, four ways.",
  "view": "grid", "columns": 1, "stage": { "width": 520, "height": 300 },
  "tokens": {
    "accent": "color =#4f6bed @Look :Accent ~src/theme.json#color.accent ?Button and bar",
    "radius": "px 0..24 =6 @Look :Corners ~src/theme.json#card.radius ?How round the card is",
    "lift":   "0..40 =8 @Look :Shadow ?How far the card stands off the page",
    "bar":    "bool =false @Content :Progress_bar ~src/theme.json#card.bar ?Shows how far the save is",
    "layout": "row=Side_by_side|column=Stacked =row @Content :Layout ?Where the button goes",
    "done":   "% 0..100 =40 @Content :Progress ?How far this save is"
  },
  "css": ".rk-panels{padding:0}.rk-p{border-radius:0;background:#e9ecf2}.rk-p-body{padding:0}.card{position:absolute;left:60px;top:70px;width:400px;box-sizing:border-box;padding:20px;display:flex;gap:16px;align-items:center;background:#fff;color:#1c2333;border-radius:var(--radius);box-shadow:0 calc(var(--lift)*1px) calc(var(--lift)*3px) rgb(0 0 0/.18)}.card button{margin-left:auto;border:0;padding:10px 16px;border-radius:calc(var(--radius)*.7);background:var(--accent);color:#fff}.card i{display:block;height:6px;background:var(--accent)}.is-bar .card{padding-bottom:28px}",
  "panels": [ { "part": "card", "html": "<div class=\"card\" data-style=\"flex-direction: {layout}\"><div data-part=\"name\"><b>Forest camp</b><br><small data-text=\"{done}% explored\"></small><i data-part=\"bar\" data-show=\"bar\" data-style=\"width: {done}%\"></i></div><button data-part=\"load\">Load</button></div>" } ],
  "options": [
    { "id": "today", "label": "Today", "summary": "What the menu has now." },
    { "id": "a", "label": "Lifted", "summary": "The same card, off the page.", "tokens": { "lift": 24, "radius": 14 } },
    { "id": "b", "label": "How far", "summary": "Shows progress, so a save is told by where it is.", "tokens": { "bar": true, "accent": "#0b7a5a" } },
    { "id": "c", "label": "Stacked", "summary": "Room for a longer name.", "tokens": { "layout": "column" } }
  ] }
```

- **Space.** `stage` is the picture area in pixels; draw as in the real thing, at its real size. Panels come with room around them (20 px around all, 16 between, 10 to 14 inside)
  and a dark background: the first three rules of `css` above take that away. `css` holds for the whole page, so use class names of your own.
  What else of the page reaches your markup, all of it: text starts at `16px system-ui` in light gray, `#e9ecf1` (set your own font and color on your outermost element), `button`
  takes the font and color around it, and everything has `min-width:0` and `box-sizing:border-box`. A size your CSS gives without the padding needs
  `.rk .card{box-sizing:content-box}` to stay true. Headings, paragraphs and lists keep the browser's own margins.
- **A token is a CSS variable.** `px` and `%` tokens come with their unit; a plain number has none (`calc(var(--lift)*1px)`); a color is its `#rrggbb`;
  a choice is its word. A `bool` that is on puts a class on the option: `.is-bar`.
- **`data-text="{done}% explored"`** fills in values. **`data-show="bar && done > 0"`** hides when false. **`data-style="width: {done}%; color: {accent}"`** sets CSS, `;` between.
  `{…}` takes the expressions of REVIEW-JSON.md: `{layout == 'row' ? 'Load' : 'Load this save'}`.
- **Options that differ in structure** are one markup with `data-show` on the pieces, driven by a choice token, so people can mix them.
- **`data-part`** names the pieces: notes come back as `[load]`. Use the names in the code. Every piece somebody may point at gets one, each name once: the panel's `part` is one too.
- **Today first, and true.** Copy the real markup and styles, and only simplify what doesn't matter. Values the project has carry their `~path`, so the pick
  can be written back; a new idea (a shadow the code has no value for) has none, and is yours to build once they pick it.
- **No scripts** in a panel. Something that has to move or be played: `page` panels (`tools/pages.mjs`) or [the full format](../skills/game-review-page/references/format.md).
