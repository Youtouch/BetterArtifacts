# Review Format changes

## 1.3 (unreleased)

- Frames: `fps` in `review.json` gives the rate the pictures were made at, so a step is one of their frames; `screens: "views"` says that
  the screens show the same moment from different places. Feedback is unchanged.
- Web pages as options: a `page` panel and token in a review, and `web: { y, panel, selector, text }` on marks made on one.
- The reviewer's decision: `approval` is `approved`, `approved-with-changes` or `changes-required`, the three
  answers review tools such as Ziflow, Workfront Proof and Filestage give. It tells the agent whether to build the
  pick and stop, or make another round. A merged document carries each reviewer's in `approvals` and the strictest
  one in `approval`.
- A checklist: `checklist` in `review.json` lists what to check before the decision, and in feedback the answer to each, `pass`,
  `fail` or `na`, with a note. Replies and issues call a failed one `check#<id>`.
- Printed pieces: `print` in `review.json` gives the size once cut, bleed, safe margin and folds; in feedback, the pictures with too few
  pixels or no bleed, and on a mark `print: { at, size, unit }`, its place on the paper.
- Marks on a 3D model: `model: { mesh, part, material, clip, point, tri, view }` on a mark, the spot on the surface and the
  angle it was seen from.
- Voice notes: `voice: { audio, seconds }` on a mark or on the whole document, the sound inside the document as a
  `data:` URL (at most a minute), and `recordings`: videos of the person's screen with their voice, saved beside it.
- Reference pictures: `images` on a mark or on the whole document, each picture inside it as a `data:` URL.
- Note labels and priority: a mark can carry `tags` (the team's own labels, listed in `review.json` `labels`, or
  typed by the person) and `priority` (`high`, `medium`, `low`).
- The reviewer's setup: `setup` says the browser, system, screen, pixel ratio, the display's refresh rate and the
  frame rate the page ran at (both measured), the color range and the inputs used. Pages show it before sending
  and let the person leave it out. Merged documents keep each one in `setups`.
- `review.json` can ask for a `watermark`: the reviewer's name and the date across the pictures. A deterrent only.
- Two more mark kinds: `box` (a rectangle) and `text` (words written on the picture, which are its `label`). A
  1.0 reader shows them as a mark.
- Guides: `review.json` `guides` turns on an aspect mask, safe areas, thirds, a grid or a center cross; the feedback
  says which `guides` the person had on.
- Live review: `review.json` `live` can turn live review off or name the STUN or TURN servers it uses. Feedback is
  unchanged: each reviewer still sends their own.
- A page a person made: `review.json` `from` names who the feedback goes back to, and `maker` keeps what a page maker
  needs for the next round. Feedback is unchanged.
- One note in several places: `also` on a mark names other options it applies to at the same spot, and other moments.
- What a mark points at: `element: { selector, text, role, size, fontSize, color, background, padding, gap, component, source }` on a mark
  made on live markup.
- Other words, typed on the page: a mark of kind `words` with `words: { from, to, everywhere, within }`, the text as it reads and as
  it should read. A merged document lists two people's different words for the same text in `conflicts`.
- Timing tried on the page: `retime` on an option, stretches the person cut, held or played at another speed while
  watching, with the loop's length before and after. Replies answer it as `b#timing`.
- A fourth document, the session document (`betterartifacts.session/1.3`): one person's feedback documents for
  several pages gone through in one sitting, and one digest for all of them.
- Talking about notes: `team` lists what the person said about notes on the page, their own or a colleague's
  (`on: "Sam:b#2"`): `replies`, `assigned` (who should take it), `reactions` (👍 agree, 👎 disagree, ❤️, 👀, ❓) and `resolved` (`{ done, at }`, the
  newest from anyone counts). A merged document puts each reply on the mark it answers, in `thread`, who reacted
  in `reactions`, who it is for in `assigned`, and marks a resolved one `resolved: { by, at }`.
- `review.json` `reviewers`: the people on the team, offered when a note is assigned. A merged document lists the
  ones who sent nothing in `notYet`.
- Measurements: `measure` on a mark says what the person measured on the picture and kept as that note: a length, a size, a
  distance between two elements, a color or a contrast, in words (`text`) and as numbers, with the same measure on the other options.
  A new mark kind, `measure`, is the measured line.
- Responsive pages: `review.json` `widths` lists the widths a page of live markup is looked at, and a mark carries the `width` it was made at,
  with its spot in the page's pixels in `px`.
- Many pictures in one review: `review.json` `set` lists pictures to choose from (`keep`, `maybe`, `no`, with a
  `limit`), changes to accept or reject one by one, or the pages of a document in several versions. It takes the place
  of `panels`, and `options` can be left out. Feedback answers in `set.items`, a verdict and a note per picture, and
  marks on one carry its id in `screen` and the spot in its own pixels in `px`. Where two versions of a picture differ is `changed` on an item,
  in `review.json` when a tool worked it out, and in feedback on the ones that were rejected.
- Texts: `review.json` `text` names Markdown or text files to read and mark, in place of `panels` and `options`. Four new mark kinds, `comment`,
  `strike`, `replace` and `insert`, carry `passage: { file, line, quote, to, before, after }`: the exact source they are on and what it becomes. Feedback says in
  `text.files` which version of each file was read. A merged document lists two people's different edits of the same words in `conflicts`.
- The kit writes `betterartifacts.feedback/1.3`; `node tools/review.mjs merge` does too.

## 1.2 (2026-12-19)

- A mark can cover a stretch of time: `span: [from, to]`, in seconds of the loop, with `t` at its start. Marks the
  person draws while a section of the timeline loops carry it.
- A new mark kind, `span`: a note on a stretch of time with no spot on the picture (`on` is empty, no `region` or
  `at`). Readers already show unknown kinds as a mark, so a 1.0 reader shows it as a note at `t`.
- `lastRound` entries can say `retested: true`: the person checked that note again in this round's build, at the
  spot it was made, before saying whether it is settled.
- A mark can name a `clip`: a video of the seconds of play before it, saved by the person as a file beside the
  feedback document.
- An option can carry `accepted` and `rejected`: on a version the person made by accepting or rejecting another
  option's changes one at a time, which token changes they kept and which they turned down.
- The kit writes `betterartifacts.feedback/1.2`; `node tools/review.mjs merge` does too.

## 1.1 (2026-12-14)

- Token strings take a `?hint` at the end (the tooltip) and display names for choices (`value=Name`).
  Object tokens could already carry `hint`; their `options` items may now be `{ "value", "label" }`.
- A 1.0 reader can still open these documents, but it shows the hint inside the label and the name inside
  the choice, so pages should be built with kit 0.25.0 or later.
- An option can carry its own `moments`, shown while it is the option in focus.
- Three more units: `deg/s` and `bpm`, which the kit already showed, and `m` for metres. A 1.0 reader shows
  the number without its unit.
- Examples that use them say `betterartifacts.review/1.1`.

## 1.0 (2026-12-14)

The first versioned release. It describes the documents BetterArtifacts already wrote, so every file from
before this date is a 1.0 document as it is.

- Added the `format` field to all three documents (`betterartifacts.<document>/1.0`). Files without it are 1.0.
- Added JSON Schemas (2020-12) for `review.json`, the feedback document and the reply file, published under
  `https://youtouch.github.io/BetterArtifacts/schemas/1.0/`.
- Added the compatibility rules: readers ignore unknown fields, read any 1.x, and refuse another major.
- Added `tools/format.mjs validate`, `migrate` and `summary`, and the conformance suite in `conformance/`.
- `overlay` is a `view` value (the kit had it; `check.mjs` had refused it).
