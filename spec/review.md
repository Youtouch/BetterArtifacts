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
| `panels` | array of objects, at least one | **MUST** | What the page shows. See Panels. |
| `options` | array of objects, at least two | **MUST** | Today first, then the proposals. See Options. |
| `tokens` | object | | The values that can change. See Tokens. |
| `stage` | `{ width, height, backdrop }` | | The game's pixel size; pages scale it to fit. |
| `view` | `single` `side` `wipe` `overlay` `grid` | | How options are compared at first. |
| `columns` | integer | | Panel grid columns. |
| `loop` | number > 0, or `"auto"` | | Seconds in one loop of the shared clock; turns on the timeline. |
| `moments` | `[{ t, label }]` | | Key beats on the timeline; marks name the nearest one. |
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

## Checking a review.json

`node tools/format.mjs validate review.json` checks it against the schema. `node tools/review.mjs review.json out/`
also checks what the schema can't (unknown tokens, missing templates, values out of range) and builds the page.
