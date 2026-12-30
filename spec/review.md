# review.json (Review Format 1.0)

`format`: `betterartifacts.review/1.0` · Schema: [review.schema.json](../schemas/review.schema.json) ·
A worked tutorial: [docs/REVIEW-JSON.md](../docs/REVIEW-JSON.md) · Every field with examples:
[the format reference](../skills/game-review-page/references/format.md)

`review.json` is what an agent writes to ask one question about game work. A page turns it into something a
person can compare, tweak, mark up and answer. Apart from `html` panels and `css` (see Panels), it is data:
the only logic in it is the expressions described below, a closed little language.

## Top-level fields

| Field | Type | | Meaning |
|---|---|---|---|
| `format` | string | **MUST** (writers) | `betterartifacts.review/1.0` |
| `review` | string | **MUST** | Id of the question, the same in every round. Feedback and replies name it. Letters, digits, `-` and `_` **SHOULD** be the only characters, since it becomes part of file names. |
| `round` | integer ≥ 1 | | Default 1. Feedback is per round. |
| `title`, `question` | string | | Shown to the person. `question` is what they answer. |
| `search` | string | | One sentence on what the page shows, for search and link previews. |
| `set` | array, or `{ items, ask, limit, same }` | | Since 1.3: many pictures in one review, in place of `panels`. See Sets. |
| `text` | string, array, or `{ files }` | | Since 1.3: Markdown or text files to read and mark, in place of `panels` and `options`. See Texts. |
| `panels` | array of objects, at least one | **MUST** without `set` or `text` | What the page shows. See Panels. |
| `options` | array of objects, at least two | **MUST** without `set` or `text` | Today first, then the proposals. See Options. |
| `tokens` | object | | The values that can change. See Tokens. |
| `stage` | `{ width, height, backdrop }` | | The game's pixel size; pages scale it to fit. |
| `view` | `single` `side` `wipe` `overlay` `grid` | | How options are compared at first. |
| `columns` | integer | | Panel grid columns. |
| `loop` | number > 0, or `"auto"` | | Seconds in one loop of the shared clock; turns on the timeline. |
| `fps` | number up to 240 | | Since 1.3: the frames a second the pictures were made at, like `60` for a capture from a game. Pages **SHOULD** step by one of these frames and name the frame beside the time. Without it a step is 1/30 s. |
| `screens` | `"views"` | | Since 1.3: the screens are points of view on the same moment: pages keep the time when the person switches between them. |
| `moments` | `[{ t, label }]` | | Key beats on the timeline; marks name the nearest one. |
| `print` | `{ width, height, unit, bleed, safe, fold, dpi }` | | Since 1.3: the piece is printed. See Print. |
| `checklist` | array, or `{ required, items }` | | Since 1.3: checks to go through before the decision. See Checklist. |
| `widths` | array of integers or `{ name, width, height }` | | Since 1.3: on a page of live markup, the widths in pixels it is looked at. Pages **MUST** lay the markup out at the width shown, so that rules on the page's width take effect, and **SHOULD** let the person try others. A mark says its `width`. `height` is how much of the page such a screen shows at once (`100vh`). Not with `set`. |
| `watermark` | boolean, string or `{ text, opacity }` | | Since 1.3: draw the reviewer's name and the date (and `text`) across the pictures, the printed summary and saved clips. A deterrent, not protection. |
| `guides` | `{ aspect, safe, thirds, grid, center }` | | Since 1.3: guides on from the start: an aspect mask (`16:9`, `2.39:1`, `9:16`…), safe areas (`true`, or the action-safe percent `93`, `90`, `95`), thirds, a grid of `4` to `16` columns, a center cross. |
| `live` | `false` or `{ ice }` | | Since 1.3: live review together, browser to browser. `false` hides it. `ice` lists the STUN or TURN servers (WebRTC `RTCIceServer` objects) the browsers use to find each other, in place of the default public STUN server; a TURN server there also relays for networks that block direct connections. Nothing about it is written in feedback. |
| `labels` | array of strings or `{ name }` | | Since 1.3: the team's own labels for notes (`bug`, `polish`, `for audio`). The person picks from them and can add more. |
| `from` | string | | Since 1.3: the person who made the page and gets the feedback back, by name, when it was not an agent. Pages say the name where they would say the agent. |
| `maker` | object | | Since 1.3: what a page maker for people keeps to make the next round. Readers and tools leave it as it is. |
| `reviewers` | array of strings or `{ name }` | | Since 1.3: the people on the team for this review. Pages offer their names when someone says who a note is for, and show who has answered. |
| `theme` | `{ accent, mode, stage, font }` | | The page in the game's look. |
| `blind` | boolean | | Hide names and order until the pick. |
| `sweep` | string or `{ token, values }` | | One option per value of one token. |
| `where` | `{ part: place }` | | Where each named part lives in the game (a prefab, a source file). |
| `data` | object | | Named data for tables, sequences, maps and models. |
| `controls`, `onion`, `record` | | | Page controls; see the reference. |
| `changes` | array of strings | | Round 2+: what the agent changed since last round. |
| `others` | array | | Feedback files of other reviewers to build into the page. |
| `css` | string | | Extra CSS for `html` panels. |

## Options

Each option **MUST** have an `id`, unique in the file. The first option is what the game does today; its id
**SHOULD** be `today`. Others **SHOULD** be `a`, `b`, `c`… because people refer to them by these.

| Field | Meaning |
|---|---|
| `id`, `label`, `summary` | Id, short name, and one line on the idea and why. |
| `tokens` | The token values this option changes. Every token an option names **MUST** exist in `tokens`. |
| `extends` | Inherit from another option instead of Today. **MUST** name an option in the file. |
| `media` | `{ type: image|video|audio, src, rate, volume }`: a recorded clip or picture, `src` a relative path or `data:` URL. |
| `was`, `new`, `changes` | Round 2+: last round's values, a new option, what changed on it. |
| `moments` | Since 1.1: `[{ t, label }]` for this option alone (its dash ends sooner, say); shown in place of the top-level `moments` while the option is in focus. |

An option inherits every value it does not set, from Today or from `extends`.

## Tokens

A token is a value that can change between options and that the person can tweak. A token is either an object
(`{ "type": "color", "label": "Accent", "group": "Colors" }`) or a one-line string:

```
[unit|type|choice|choice…] [min..max[/step]] [=default] [@Group] [:Label] [~where/it/lives] [?hint]
```

- unit: `px` `ms` `s` `deg` `%` `hz` `x` `db`, and since 1.1 `deg/s` `bpm` `m` (metres); type: `color` `bool` `text` `image`; `a|b|c` is a choice.
- Since 1.1, a choice can have a display name after `=`: `flex-start=Left|center|flex-end=Right`. The value
  before `=` is what options set and what comes back; the name is what the person sees (`_` is a space).
  In the object form, `options` items can be `{ "value": "flex-start", "label": "Left" }`.
- Since 1.1, `?hint` ends the string: a sentence the page shows as the token's tooltip (the object form's
  `hint`). Writers **SHOULD** give every token a hint, so no internal name is all the person sees.
- `=default` is the value every option gets unless it says otherwise. In text, `_` is a space.
- `~path` is where the value lives in the game (Unity `Assets/X.asset#field.sub`, Unreal `/Game/Dir/Asset.Field`,
  JSON `src/theme.json#a.b`, Godot `ui/hud.tscn#Node:property`). It comes back in the feedback's `apply`.
- A block name expands to a family of tokens: `particles`, `motion`, `sfx`, `music`, `model` (`"fire": "particles @Fire"`
  gives `fire-rate`, `fire-life`…). The members of each block are listed in the reference.

Token names **MUST** start with a letter and use only letters, digits, `-` and `_`.

## Panels

Each panel is an object with one kind key and optional layout keys:

| Kind | Shows |
|---|---|
| `image`, `video` | a picture or clip, usually `"{shot}"` (a token) |
| `particles`, `motion`, `curve`, `sfx`, `music`, `model` | a live block driven by its tokens |
| `page` | a web page or a prototype as it is (one `.html` file, usually `"{mock}"`, a token `"page =mocks/a.html"`), in a sealed frame `width` pixels wide (since 1.3) |
| `table`, `sequence`, `map` | a balance table, a run of timed beats, a tile map, from `data` |
| `text` | text with `{expressions}` |
| `swatches` | color tokens |
| `html` | HTML with bindings (`data-text`, `data-show`, `data-style`, `data-src`, `data-part`) |

Layout keys: `title`, `part` (its name in feedback), `span`, `rows`, `bg`, `color`, `size`, `show`.

`html` panels and `css` are put into the page as they are, so a `review.json` is trusted like code from the
agent that wrote it. A reader that takes `review.json` from someone it does not trust **SHOULD** drop `html`
panels and `css`, or show them in a sandboxed frame. Expressions (`{hp / max * 100}`) use only token names, numbers, quoted text,
`+ - * / % ( ) ? : < > == != && || !` and `min max round floor ceil abs sqrt pow clamp lerp fixed`; anything else
is refused.

## Sets (since 1.3)

A set is many pictures gone through one at a time in one review: a shoot to choose from, every icon of a pack, the
screens a change touched, the pages of a brochure. Each gets its own verdict, note and marks. `set` takes the place of
`panels`, and `options` can be left out.

`set` is a list of items, or an object:

| Field | | Meaning |
|---|---|---|
| `items` | **MUST**, at least one | The pictures, in order. |
| `ask` | | `choose`: keep, maybe or no on each (the default when each item has one picture). `changes`: accept or reject each (the default when items have a before or an after). `pages`: the pages of a document, in order, in one version or several; no verdict per page, and with several the person picks a version. |
| `limit` | | With `choose`: how many the person may keep. Pages say when it is passed; they **SHOULD NOT** stop the person. |
| `same` | | With `changes`: how many pictures were compared and left out because nothing changed. |

Tools **MAY** read `folder`, or `before` and `after`, as folders to list the items from. A page has `items`.

An item is a picture's path or `data:` URL, or an object:

| Field | Meaning |
|---|---|
| `image` | The picture. |
| `before`, `after` | The picture before and after a change. One alone: it is new, or gone. |
| `images` | `{ option id: picture }`, for named versions of every picture. |
| `file` | The name that comes back in feedback. Without it, the picture's own file name. |
| `id` | What verdicts, notes and marks refer to (a mark's `screen`). Made from `file` when left out. |
| `label`, `group`, `note` | The name shown; a heading to show it under; a line about it. |
| `print` | This picture's own printed size, over the review's. |
| `size`, `sizes` | `[width, height]` in pixels, or per option id. Pages use it before the picture is loaded and to give marks in its own pixels. |
| `changed` | What differs between two versions, when a tool worked it out: `{ places: [{ before, after }], share, moved, same }`. `before` and `after` are `[left, top, width, height]` in the picture's own pixels, one alone where the other has nothing there; `share` is 0 to 1; `moved: { from, by }` is what only moved, down (or up, below zero) by so many pixels; `same` is any text, equal on the pictures whose change is the same. Without it, a page **MAY** work it out itself. |
| `replaces` | The file an accepted picture is to be copied over, as a path from the `review.json`, for tools. In a review made by `betterartifacts shots` (it has a `shots` block) it is a path from the project's folder, since that review is made on one computer and answered on another. |

Without `options`, a set of before and after has two: `today` (Before) and `a` (After). A set of single pictures has
one, `set`.

## Texts (since 1.3)

A text review is one or more Markdown or plain text files that the person reads and marks: words commented on, struck, replaced or added
after. `text` takes the place of `panels`, `tokens` and `options`. It is a file, a list of files, or `{ "files": [...] }`; a file is its path, or an object:

| Field | | Meaning |
|---|---|---|
| `file` | **MUST** without `path` | The file, as a path from the project's folder or from the `review.json`, with `/` between folders. Feedback names it the same way. |
| `path` | | Where it is on this computer, when that is outside the project. Tools read it there and **MUST NOT** put this path into the page. |
| `label`, `id` | | A name to show; what the page calls it. |
| `plain` | | Show it letter for letter, not as Markdown. |
| `body`, `was`, `images` | | For the page: the text, the text of the round before, and the pictures it shows as `data:` URLs. Tools fill them in; a `review.json` can hold a `body` itself. |

Pages read line ends as `\n` and leave out a byte order mark. Pages **SHOULD** show what changed when there is a `was`, and **MUST NOT** load pictures from
the web or run HTML that is in the text. A text review has one option, `text`, which holds the marks. Edits come back as marks with a
[`passage`](feedback.md#marks).

## Print (since 1.3)

`print` says how large the piece is once cut. `width` and `height` **MUST** be there; `unit` is `mm` (the default) or `in`,
for every number. `bleed` is how much the picture runs out past the cut on each side; `safe` how far in nothing important
should sit; `fold` a list of folds, each a distance from the left edge of the cut page, or `{ "y": distance }` from its top.
`dpi` is the resolution asked for: 300 when left out, 150 when the longer side is 23 in (584 mm) or more.

A picture holds the bleed too. One whose shape is that of the cut page and not of the page with its bleed is read as having none.
On a page that isn't a set, the stage is the printed page with its bleed, and pages make it from `print` when `stage` is left out.
`guides` can start with `trim`, `bleed`, `margin`, `folds` or `cut` (dim what is cut off) on; `trim` and `folds` are on unless `false`.

## Checklist (since 1.3)

Statements the person says yes, no or "doesn't apply" to before they decide: one list for the whole review, on any kind
of page. An item is its text, or an object:

| Field | | Meaning |
|---|---|---|
| `text` | **MUST** | What to check, worded so that yes means it is fine. |
| `help`, `group` | | A line on how to check it; a heading to show it under. |
| `required` | | Pages ask about it when it is still open on Send. They **MUST NOT** keep the person from sending. `{ "required": true, "items": [...] }` makes it so for every item that doesn't say `false`. |
| `for` | | Whose it is: a name, a role, or a list of them. Everyone's when left out. |
| `option`, `screen`, `part`, `t` | | Where it is: an option, a picture of the set (`id` or `file`) or a screen, a named part, a moment in seconds. |
| `id` | | What feedback and replies call it, `check#<id>`. Made from the text when left out. |
| `was` | | Round 2+: it failed before: `{ round, note, reply: { status, text } }`. |

In the next round, checks that passed or didn't apply are left out, and the ones that failed come back with `was`.

## Checking a review.json

`node tools/format.mjs validate review.json` checks it against the schema. `node tools/review.mjs review.json out/`
also checks what the schema can't (unknown tokens, missing templates, values out of range) and builds the page.
