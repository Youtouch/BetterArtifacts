# Review Format 1.0 conformance suite

Sample documents with the result a conforming reader gets from each. Use it to check a tool that reads or
writes [Review Format](../spec/README.md) files, in any language.

```
node conformance/run.mjs                                   # the reference reader in this repository
node conformance/run.mjs -- python3 readers/python/betterartifacts_format.py summary   # any other reader
```

- `valid/`: documents a reader **MUST** accept, including files from before 1.0 (no `format`), a newer minor
  version with fields the reader doesn't know, a document wrapped by a database (`{ "data": {...} }`) and a mark
  kind the reader has never seen.
- `invalid/`: documents a reader **MUST** report as invalid, and why (`manifest.json` says, per file).
- `manifest.json`: every case, what it tests, and the expected summary.

## The reader's side

The runner calls your reader once per case as `<command> <file>`. It prints one line of JSON, its summary:

| Field | For | Value |
|---|---|---|
| `kind` | all | `review`, `feedback`, `reply`, or `null` when the file is none of them |
| `version` | all | `"1.0"`, `"1.3"`…: the version it read the file as |
| `valid` | all | `true` if the file is a valid document this reader can read |
| `options`, `tokens` | review | option ids in order; token names, sorted |
| `pick`, `refs`, `apply` | feedback | the pick (or `null`); every reference a reply can answer (`a#1`, `a#note`, `overall`), sorted; `{ option, set: { token: value } }` or `null` |
| `spans` | feedback | since 1.2: `{ ref: [from, to] }` for every mark that covers a stretch of time, `{}` when none |
| `approval` | feedback | since 1.3: `approved`, `approved-with-changes`, `changes-required`, or `null` when the document has none |
| `voice` | feedback | since 1.3: the references that carry a voice note (`a#1`, `overall`), sorted, `[]` when none |
| `images` | feedback | since 1.3: `{ ref: count }` of reference pictures per mark (and `overall`), `{}` when none |
| `widths` | feedback | since 1.3: `{ ref: pixels }`, the width a page of live markup had when the mark was made, `{}` when none |
| `measured` | feedback | since 1.3: `{ ref: text }`, what was measured on the marks that carry `measure`, in its words, `{}` when none |
| `priority`, `tags` | feedback | since 1.3: `{ ref: level }` and `{ ref: [label, ...] }` (sorted) for marks that have them, `{}` when none |
| `setup` | feedback | since 1.3: `true` when the document says what the person reviewed on, else `false` |
| `team` | feedback | since 1.3: `{ on: { replies, resolved, reactions, assigned } }` per note the document talks about: the number of replies, `resolved` (`true`, or `false` when opened again) when it says, `{ emoji: count }`, and the name it is assigned to (a merged document: per mark, from `thread`, `resolved` and `reactions`), `{}` when none |
| `also` | feedback | since 1.3: `{ ref: { options, times } }` for marks that are also in other places (options sorted, only the lists it has), `{}` when none |
| `element` | feedback | since 1.3: `{ ref: selector }` for marks that say which element they are on, `{}` when none |
| `words` | feedback | since 1.3: `{ ref: [from, to] }` for marks that suggest other words, `{}` when none |
| `text` | review, feedback | since 1.3: the files of a text review in order, by `file`, `[]` when none |
| `passages` | feedback | since 1.3: `{ ref: [file, first line, quote, to] }` for marks on a text, `to` `null` on a comment, `{}` when none |
| `retime` | feedback | since 1.3: `{ option: [do, ...] }`, the edits in order (`cut`, `hold`, `speed`) for every option with a timing the person tried, `{}` when none. Such an option also has the reference `b#timing` in `refs` |
| `set` | review, feedback | since 1.3: for a review, the pictures of its set in order, each by `file`, else `id`, `label`, or its path (`[]` when none); for feedback, `{ id: verdict }` for the pictures the person said something about, `null` with only a note, `{}` when none |
| `accepted` | feedback | since 1.2: `{ option: [token, ...] }`, sorted, for every option with an `accepted` list, `{}` when none |
| `pages` | session | since 1.3: `"<review> r<round>"` for each page, in order |
| `replies` | reply | `{ ref: status }`, status one of `done`, `wontdo`, `question`, `answered` |

The runner compares only the fields each case lists. A reader that passes every case can say it reads Review
Format 1.0. A writer conforms when everything it writes passes `node tools/format.mjs validate`.

The suite is Apache 2.0, like the schemas: copy it into your own tests.
