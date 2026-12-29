# Feedback document (Review Format 1.0)

`format`: `betterartifacts.feedback/1.0` · Schema: [feedback.schema.json](../schemas/feedback.schema.json) ·
With examples and the digest line by line: [docs/FEEDBACK.md](../docs/FEEDBACK.md)

A feedback document is what a page sends back for one round of one review, from one person, or merged from
several. It is made to be read by an agent: `digest` is a few lines of plain text that carry the whole round,
and the rest is the same content as structured fields.

## Top-level fields

| Field | Type | | Meaning |
|---|---|---|---|
| `format` | string | **MUST** (writers) | `betterartifacts.feedback/1.0` |
| `review`, `round` | string, integer | **MUST** | Which review and round this answers: `review.json`'s `review` and `round`. |
| `options` | object | **MUST** | Per option id, what the person said about it (below). Options they said nothing about **MAY** be left out. |
| `kit` | string | | What wrote it, like `betterartifacts/review-kit@0.24.0`. Informative only. |
| `title`, `question` | string | | Copied from `review.json`. |
| `status` | `draft` `sent` `sent-then-edited` `merged` | | `sent` when the person pressed Send. Agents **SHOULD** act only on `sent`, `sent-then-edited` or `merged`. |
| `updatedAt`, `sentAt` | string | | ISO 8601 times. |
| `reviewer` | string | | The person's name, when they gave one. |
| `setup` | object | | Since 1.3: what they reviewed on, as the browser tells any page: `browser`, `os`, `screen` and `window` (`[w, h]`), `pixelRatio`, `refreshHz` (the display, measured), `fps` (what the page ran at, measured), `color` (`srgb` `p3` `rec2020`), `hdr`, `input` (`keyboard`, `mouse`, `touch`, `pen`, `gamepad: <name>`). Pages **MUST** show it before it is sent and let the person leave it out. |
| `stage` | `[width, height]` | | The stage size the marks' positions refer to. |
| `pick` | string or null | | The option they chose. |
| `approval` | `approved` `approved-with-changes` `changes-required` | | Since 1.3: the reviewer's decision. `approved`: build the pick as it is, no new round. `approved-with-changes`: build the pick with their notes taken in, no new round. `changes-required`: make another round for them to review. Agents **SHOULD** stop iterating on `approved` and `approved-with-changes`. |
| `overall` | string | | Their note on the whole round. |
| `guides` | `{ aspect, safe, thirds, grid, center }` | | Since 1.3: the guides they had on: aspect mask, `safe: [action, title]` in percent of the frame, thirds, grid columns, center. Notes may be about that framing. |
| `voice` | `{ audio, seconds }` | | Since 1.3: a spoken note on the whole round. `audio` is the sound as a `data:` URL, at most a minute long, so it travels with the document. |
| `images` | `[{ name, type, width, height, data }]` | | Since 1.3: reference pictures on the whole round. `data` is the picture as a `data:` URL. |
| `team` | `[{ on, id, replies }]` | | Since 1.3: what the person said about notes on the page, their own or a colleague's (below). |
| `recordings` | `[{ file, seconds }]` | | Since 1.3: videos of their screen with their voice, saved by them as files beside the document. Only the names are here. |
| `text` | `{ files: [{ file, hash, lines, edits, notes }] }` | | Since 1.3, on a text review: which version of each file was read (`hash` is the same for the same text) and how much is asked of it. The edits and notes are marks with a `passage`. |
| `set` | `{ ask, total, limit, items: [{ id, file, verdict, note, changed }] }` | | Since 1.3: what they said about the pictures of a set (`review.json` `set`), only the ones they said something about. `verdict` is `keep`, `maybe` or `no` when choosing, `accept` or `reject` for changes; an item without one has only a note. `changed` on a rejected one says where the picture differs: `{ places: [{ before, after }], share, moved }`, as in `review.json`. |
| `print` | `{ width, height, unit, bleed, safe, pictures }` | | Since 1.3: the printed size, and in `pictures` the ones a printer would send back: `{ id, option, file, px, dpi, problem }`, `problem` being `low` (too few pixels for the size), `bleed` (it has none) or `shape` (not that of the page). |
| `checklist` | `{ total, items: [{ id, text, verdict, note, required, for, group }] }` | | Since 1.3: the review's checklist with their answers. `verdict` is `pass`, `fail` or `na` (doesn't apply). Every check is listed; one without a verdict was not answered, and agents **SHOULD** say so rather than take it as passed. |
| `lastRound` | `{ ref: { ok, text, retested } }` | | Round 2+: their verdict on how each of last round's notes was closed. `ok: false` means not settled (for a fix: still wrong). `retested: true` (since 1.2) when they checked it again in this round's build, at the spot, before saying so. |
| `blind` | `{ revealed, pickedBlind }` | | On blind reviews: whether the pick was made before names were shown. |
| `apply` | `{ option, set: [{ token, value, src }] }` | | The picked option's values that differ from Today, ready to write into the game. `value` is always text. `src` is the token's `~path`. |
| `digest` | string | | The round as plain text for an agent (format in docs/FEEDBACK.md). |
| `state` | object | | The page's own session, to restore it. Other readers **MUST NOT** depend on it. |

A merged document (several reviewers, `status: "merged"`) adds `reviewers` (names), `votes`
(`{ option: { picks: [names], stars: { name: n }, avg } }`), `approvals` (since 1.3, `{ name: approval }`; its
`approval` is the strictest of them, so one `changes-required` means another round), `setups` (since 1.3,
`{ name: setup }`), `conflicts` (values two people set differently, and since 1.3 other `words` two people
want for the same text, or two edits of the same words of a file, as `{ passage, marks: [n, n], values }`) and
`sameSpot` (parts marked by more than one person). In it, notes are `Name: text` and every mark has `by`.
Its `set` items (since 1.3) carry `by: { verdict: [names] }`, and `verdict` only when everyone who gave one agrees.
Its `checklist` items (since 1.3) carry `by` too: one `fail` from anyone makes the `verdict` `fail`, else one `pass` makes it `pass`.
Since 1.3 it also carries `notYet`: the people on the team (`review.json` `reviewers`) who sent nothing in the
merged files. Since 1.3 a merged mark carries `thread`: the replies to it from everyone's `team`, `[{ by, text, at }]`, oldest
first, `resolved: { by, at }` when the newest resolve or reopen resolved it, `pinned: { by, at }` when the newest pin or unpin
pinned it, `reactions: { "👍": [names] }`, and
`assigned: { to, by, at }`. What is about a note none of the merged files has stays in the merged document's `team`, each with `by`.

## Per option

| Field | Meaning |
|---|---|
| `label` | The option's name as the person saw it. |
| `rating` | 1 to 5 stars. |
| `note` | Their note on this option. |
| `tokens` | `{ token: [before, after] }`: values the person changed. These are exact; agents **SHOULD** apply them as given. |
| `layout` | `{ part: { moved: [dx, dy], scale, hidden, order, now, at, box } }`: parts they moved, scaled, hid or reordered, in stage pixels. |
| `marks` | The marks they drew (below). |
| `where` | `{ part: place }`: where each part they named lives in the game. |
| `from`, `values` | Their own version of option `from`, with all its values. |
| `askedClaude` | The request an option made on the page was made from. |
| `backToLastRound` | Tokens they set back to last round's value. |
| `retime` | Since 1.3: the timing they tried on this option and want. `edits` is a list of `{ do: "cut", from, to }`, `{ do: "hold", at, seconds }` (stay on that frame for so much longer) and `{ do: "speed", from, to, rate }`, in seconds of the loop as the option plays it; `length` is the loop's length before and after. A reply answers it as `b#timing`. A merged document keeps each person's in `retimes: [{ by, edits, length }]`. |
| `accepted`, `rejected` | Since 1.2, on their own version made by going through option `from`'s changes one at a time: the tokens whose change they accepted and rejected. `values` is the baseline with only the accepted ones changed; a change in neither list was not decided and stays as the baseline has it. |

## Marks

A mark is something the person drew on an option. Each has:

- `n` (**MUST**): its number on that option, from 1, in the order drawn.
- `kind` (**MUST**): `pin`, `pen`, `loop`, `circle`, `cross`, `arrow`, since 1.2 `span`, or since 1.3 `box` (a
  rectangle, read like a circle), `text` (words written on the picture at `at`; the words are its `label`) and `measure` (a measured line) and `words`
  (other words for text on the page, below); on a text review `comment`, `strike`, `replace` and `insert` (`passage`, below). Readers **MUST** accept other kinds and show them as a mark.
- `meaning`: `dislike`, `change`, `like` or `idea`.
- `on`: the named parts it is on; or `region` (a cell of a 3×3 grid, `top-left` … `bottom-right`) and `at` (`[x, y]` as fractions of the stage).
- `label`: what they typed. `to`: where an arrow points (`{ part }` or `{ region, at }`).
- `t`, `moment`: the time in the loop and the nearest key moment, for things that move.
- `span` (since 1.2): `[from, to]` in seconds, when the mark covers a stretch of time rather than one moment; `t` is
  then `from`. A mark of kind `span` is a note on a stretch with no spot on the picture: `on` is empty and it has no
  `region` or `at`.
- `play`: `{ seconds, speed, presses: [{ key, at, held }] }`: the input they gave just before the mark, on playable options.
- `also` (since 1.3): other places the same note is about, `{ options: ["b", "c"], times: [1.2, 1.8] }`: options where it
  applies at the same spot, and other moments in seconds of the loop. It is one note with one number; act on it in every
  place it names, and answer it once.
- `element` (since 1.3): on live markup, the element the mark is on (an arrow: the one it points at; a shape: the one it fits
  best), as it was then: `selector` (**MUST**; finds only this one within the smallest named part that holds it), `text` (its first
  words), `role`, `size` `[w, h]` in stage pixels, `fontSize`, `color`, `background`, `padding`, `gap`, and `component` and `source` when the
  markup carries them in an attribute (`data-component`, `data-source` and those dev tools write). The author's own `where` comes
  first; `element` helps where parts have no name or hold many things. Pages **MUST NOT** report their own controls. A mark on a web page shown
  in a frame has `web` instead.
- `words` (since 1.3): what the person typed over text on the page, `{ from, to }`: the words as they read now and as they
  should read. An empty `to` means take them out. `everywhere: true` means every place on that option that says `from`,
  not only the one at `at`. `within` is the whole line when `from` is only a piece of it. It carries `kind: "words"`; `label` is the
  reason, when they gave one. Agents **SHOULD** write `to` exactly as given. Words that come from a text token are not
  marks: they come back as that token's new value.
- `passage` (since 1.3): on a [text review](review.md#texts-since-13), the words of the file the mark is on, all of it the file's own source with
  line ends as `\n`: `file` (**MUST**, as `review.json` names it), `line` (**MUST**, `[first, last]`, from 1), `quote` (**MUST**, the exact source), and
  `before` and `after`, up to 40 characters around it. The mark's kind says what is asked: `comment` (a note on the words, by its
  `meaning`), `strike` (take `quote` out), `replace` and `insert`. An edit has `to`: for `strike` and `replace` what takes the place of `quote` (for a strike, only markup
  that has to stay, usually nothing); for `insert` what comes right after it. Tools **SHOULD** write `to` exactly as given, **MUST** find
  the place by `quote` and what is around it rather than by `line` when the file is not the one that was read, and **MUST NOT** write where more than one place fits as well.
- `tags` (since 1.3): the note's labels, from the page's `labels` or typed by the person. `priority` (since 1.3):
  `high`, `medium` or `low`. Agents **SHOULD** work on `high` notes first.
- `voice` (since 1.3): `{ audio, seconds }`, a spoken note on the mark, the sound inside the document as a `data:`
  URL (at most a minute). Agents that can't hear it **SHOULD** say so and ask for the words when the typed `label`
  doesn't say enough.
- `images` (since 1.3): reference pictures the person attached to the mark ("make it like this"), each
  `{ name, type, width, height, data }` with `data` a `data:` URL.
- `measure` (since 1.3): what they measured there and kept as this note. `text` (**MUST**) says it in words, like `measured 23 px wide` or
  `contrast 2.9:1 (#8a8f98 on #ffffff), too low for 14 px text: needs 4.5:1`; the same as numbers in `px` (a length, along `axis`), `size`
  (`[w, h]`), `inside` (`[top, right, bottom, left]`, the room around `of` inside `to`), `color`, `on`, `contrast` and `textPx`. `of` and `to` name the
  elements on live markup. `options` has the same measure on the other options on screen, `{ "today": "16 px" }`. Lengths are in the
  picture's own pixels, and in stage pixels on live markup. The `label` says what they want it to be.
- `model` (since 1.3): the mark was made on a 3D model. `{ mesh, part, material, clip, point, tri, view }`: the model's name,
  the glTF node and the material under the spot, the animation that was playing, the spot in the model's own units,
  the triangle it is on (`[index, v, w]`), and `view: { yaw, pitch, zoom }`, the angle it was seen from in degrees.
  Only `view` is always there: a mark beside the model has no spot. Agents **SHOULD** go by `part`, `material` and `point`, not by `at`.
- `web` (since 1.3): the mark was made on a web page shown live. `{ y, panel, selector, text }`: how far the page was scrolled in
  its own pixels, the panel it is in when there are several, a CSS selector for the element under the mark and what that
  element says. Only `y` is always there. Agents **SHOULD** go by `selector` and `text`, not by `at`, which is where the mark
  sat in the panel at that moment.
- `clip` (since 1.2): the file name of a short video of those seconds that the person saved beside the feedback
  document. The video itself is never inside the document.
- `width` (since 1.3): on a page looked at in several widths (`review.json` `widths`), the width in pixels the page was laid out at when they
  made the mark. `at` and `px` are positions on the page at that width. Agents **SHOULD** change what applies at that width, and check the others.
- `px` (since 1.3): on a picture of a set, `at` in that picture's own pixels, `[x, y]` from its top left. `screen` is then the item's id.
- `print` (since 1.3): `{ at: [x, y], size: [w, h], unit }`, on a printed page: where it is in `mm` or `in` from the top left corner of
  the cut page (below zero is in the bleed), and how large a box or circle is.
- `screen`, `seenAs`: the screen it was drawn on, the readability check it was drawn in (or `matched loudness`: the
  options were played equally loud). A mark on a waveform has the `t`, or the `span`, of the spot it was drawn on.

### The mark reference

`<option>#<n>` (like `b#2`) names one mark in one round. `<option>#note` names an option's note, `overall` the
overall note, and since 1.3 `check#<id>` a check of the checklist that failed. Replies, issue exports and `lastRound` all use these references, so closing an issue and answering
a note stay one thing. Writers **MUST** keep `n` stable once a document is sent. A merge renumbers marks per
option so each reference stays unique.

## Talking about notes (since 1.3)

A reviewer can answer any note on the page: their own, or a colleague's whose file they opened (or who is in the same
live review). There is no shared store: each person's answers go in their own document, as `team`, and a page puts
a note's thread together from every file it has. Each entry names one note:

- `on` (**MUST**): the note. `Sam:b#2` is a colleague's mark: their `reviewer` name, then the reference in their
  file. `b#2`, with no name, is the writer's own mark.
- `id`: the mark's `id` in its author's file. Readers **SHOULD** match on `id` when both sides have one, since a
  reference changes when its author deletes an earlier mark, and fall back to `on`.
- `replies`: `[{ text, at }]`, what they wrote under the note, `at` an ISO 8601 time.
- `resolved`: `{ done, at }`. `done: true` when they resolved it (settled: dealt with, a duplicate, or no longer
  needed), `false` when they opened it again. The newest one from anyone counts.
- `pinned`: `{ done, at }`. `done: true` when they pinned it (a note the whole team should keep in sight: the brief,
  a decision), `false` when they unpinned it. The newest one from anyone counts.
- `assigned`: `{ to, at }`, who they say should take the note: a name (`""` takes it off). The newest one from anyone
  counts. A document notifies nobody; pages show a person the notes given to them, or that @mention them, once the
  files are open.
- `reactions`: their reactions to the note: `👍` agree, `👎` disagree, `❤️` love it, `👀` looking into it, `❓` unclear.
  Readers **MUST** accept others and **MAY** ignore them.

Agents **SHOULD** read a note together with its replies: a colleague's answer can narrow or overrule it. Agents
**SHOULD NOT** act on a resolved note, and **SHOULD** read pinned notes first.

## Where it goes

A page **MAY** let the person keep some of their marks private; those **MUST NOT** be in the document (nor in
`state`), and the other marks are numbered without them.

Pages **MUST** let the person get the document out with no server: as a downloaded file named
`<review>-r<round>[-<name>].feedback.json`, as copied text (the digest), or both. A page **MAY** also save it to a
database (a Claude Artifact's storage, a local server) at `feedback/<review>-r<round>-<user>`.
