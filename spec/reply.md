# Reply file (Review Format 1.0)

`format`: `betterartifacts.reply/1.0` · Schema: [reply.schema.json](../schemas/reply.schema.json) ·
More: [docs/FEEDBACK.md](../docs/FEEDBACK.md#replying-on-the-page)

The agent's answer to one round of feedback. A page shows it beside the feedback it answers; the next round's
page turns it into a checklist the person can agree with, and a decision log.

```json
{ "format": "betterartifacts.reply/1.0", "review": "boss-bar", "round": 1,
  "message": "Going with Chunky. Round 2 tries three ways to make hits feel bigger.",
  "replies": { "b#1": "done: the name is 24 px now.", "a#1": "won't do: lower bars sat under the subtitles.",
               "c#note": { "status": "question", "text": "Drop Minimal entirely?" } },
  "notes": { "b": "Shown at the top of option b's feedback" },
  "decision": "Chunky bar with a 24 px name, at the top of the screen." }
```

| Field | Type | Meaning |
|---|---|---|
| `format` | string | **MUST** (writers): `betterartifacts.reply/1.0` |
| `review` | string | The review it answers. **SHOULD** be present in files; a page **MUST** refuse a reply for another review. |
| `round` | integer | The round it answers. A page **MUST** show replies only on that round's feedback. |
| `message` | string | One or two sentences at the top: what was taken and what comes next. |
| `replies` | `{ ref: answer }` | One answer per mark or note, keyed by its reference (`b#2`, `b#note`, `b#timing`, `overall`, or a mark's `id`; since 1.3 `picture#<item id>` for what was said on a picture of a set, and `check#<id>` for a check that failed). |
| `notes` | `{ option: text }` | A note shown on that option's feedback. |
| `decision` | string | What this round settled, for the decision log. |

A reply **MUST** have at least one of `replies`, `message`, `notes` or `decision`.

## Answers

An answer is text or `{ status, text }`:

- `done: …` or `{ "status": "done", "text": "…" }`: the note was dealt with.
- `won't do: …` or `{ "status": "wontdo", … }`: it won't be, and why.
- text ending in `?` or `{ "status": "question", … }`: a question back to the person.
- any other text, or `{ "status": "answered", … }`: a comment.

Writers **SHOULD** start text answers with `done:` or `won't do:`. Readers **MUST** read those (in any case) as
that status, and **MAY** also accept the synonyms the kit accepts (`fixed`, `changed`; `won't`, `not doing`, `skip`, `no`).
