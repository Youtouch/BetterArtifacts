# BetterArtifacts Review Format 1.x

The stable base is **1.0**, published 2026-12-14. The [changelog](CHANGELOG.md) covers released additions through **1.2**
and the **1.3 draft** supported by the current reader. The BetterArtifacts [maintainers](../.github/CODEOWNERS) edit the format.

The Review Format lets an agent and a person review work together with any tool on either side.
The original three JSON documents cover one review. The fourth groups feedback across several reviews.

| Document | Who writes it | What it is | Schema |
|---|---|---|---|
| [`review.json`](review.md) | the agent | the question, the values that can change, what to show, and the options to compare | [review.schema.json](../schemas/review.schema.json) |
| [feedback document](feedback.md) | the review page | the person's pick, stars, notes, marks on the picture, changed values, and what to write back into the game | [feedback.schema.json](../schemas/feedback.schema.json) |
| [reply file](reply.md) | the agent | an answer to each note and mark, and the decision for the log | [reply.schema.json](../schemas/reply.schema.json) |
| [session document](session.md) (since 1.3) | a session page | one person's feedback documents for several pages gone through in one sitting | [session.schema.json](../schemas/session.schema.json) |

One review is a loop of rounds: the agent writes `review.json` (round 1), a page shows it, the person sends
feedback, the agent writes a reply and the next round's `review.json`, and so on until the person is happy.

```
agent ──review.json──▶ page ──feedback──▶ agent ──reply + review.json (round 2)──▶ page ──▶ …
```

The reference implementation is this repository: `kit/review-kit.js` reads `review.json` and writes feedback,
`tools/review.mjs` builds pages, merges feedback and writes reply skeletons. The format does not depend on it:
any tool that follows this spec can take either side.

Changes to the format follow [PROPOSALS.md](PROPOSALS.md).

## Words used here

**MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are used as in
[RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174) when
they are in bold. Everything else is explanation.

- **Writer**: a tool that makes one of the documents (an agent, the kit, an engine plugin).
- **Reader**: a tool that reads one (a page, an agent, an issue tracker export, a dashboard).
- **Page**: a reader of `review.json` that shows it to a person and writes a feedback document.

## Rules for every document

1. A document is one JSON object ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)), UTF-8, in a file or in a database value.
2. Writers **MUST** put a `format` field in the object: `betterartifacts.<document>/<major>.<minor>`, where
   `<document>` is `review`, `feedback`, `reply` or, since 1.3, `session`. Examples include `betterartifacts.review/1.0`,
   `betterartifacts.feedback/1.2`, `betterartifacts.reply/1.0` and `betterartifacts.session/1.3`. Writers **SHOULD** put it first.
3. A document with no `format` field was written before 1.0. Readers **MUST** read it as version 1.0 of the
   document its shape says (below). Version 1.0 is exactly what those files already contained.
4. Readers **MUST** ignore fields they do not know, at any depth, and keep them when they copy a document
   through. This is what lets a 1.1 writer talk to a 1.0 reader.
5. Readers **MUST NOT** read a document whose major version they do not know. They **SHOULD** say which version
   it is and that a newer reader is needed, instead of failing silently.
6. A valid document matches its JSON Schema (JSON Schema 2020-12) in [`schemas/`](../schemas). The schemas are
   published at `https://youtouch.github.io/BetterArtifacts/schemas/1.0/<document>.schema.json`.
   Rules the schemas cannot express (option ids are unique, a token an option sets exists) are in each
   document's page; `tools/check.mjs` checks them for `review.json`.
7. Nothing in the format needs a network or a server. A page **MUST** work opened from its HTML file, from any
   static host, inside a Claude Artifact or inside a container. Feedback and replies travel as files, as
   database values, or as copied text: the transport is up to the tools.

### Telling the documents apart

With a `format` field, it says. Without one (files from before 1.0), a reader looks at the shape:

- `options` is an array: `review.json`.
- `options` is an object: a feedback document.
- otherwise, any of `replies`, `message`, `notes` or `decision`: a reply file.

A database or a tool may wrap a document as `{ "data": {...} }`, `{ "value": {...} }` or `{ "doc": {...} }`.
Readers **SHOULD** unwrap one level of these when the outer object is not itself a document.

## Versions

The version is `MAJOR.MINOR`. Each document has its own, but they move together in this spec.

- A **minor** version (1.1, 1.2…) only adds optional fields or new values that a 1.0 reader can safely ignore.
  A 1.0 reader reads a 1.3 document. Writers **SHOULD** write the lowest minor that has the fields they use.
- A **major** version (2.0) changes or removes something a reader relied on. It comes with a migration in
  `tools/format.mjs migrate` and a release note in [CHANGELOG.md](CHANGELOG.md).
- The kit's own version (`kit/review-kit.js`, `package.json`) is separate: the kit can change a lot while the
  document version stays the same.

`node tools/format.mjs validate <file or folder>` checks documents against the schemas.
`node tools/format.mjs migrate <file>` adds `format` to files from before 1.0, changing nothing else.

## Conformance

- A **conforming writer** writes documents that pass `tools/format.mjs validate` with no errors and includes `format`.
- A **conforming reader** reads every valid 1.x document, follows rules 3 to 5, and gives the person what the
  document says (for a page: every option, the pick, stars, notes and marks; for an agent: at least the
  `digest`, `pick`, `apply` and each mark's reference).
- A **conforming page** reads `review.json` 1.x and writes a valid feedback document with the reference that
  replies use (`<option>#<n>`) for every mark.

The [conformance suite](../conformance/README.md) has valid and invalid documents with the expected result, and
a runner that checks any reader, in any language. A reader that passes it can say it reads Review Format 1.0.
Two readers pass it today: the reference reader (`tools/format.mjs`) and a separate one in Python
(`readers/python/`).
The `review.json` files in `examples/` use different 1.x minor versions. Validate them with `node tools/format.mjs validate examples`.

## Pages

- [review.json](review.md)
- [Feedback document](feedback.md)
- [Reply file](reply.md)
- [Session document](session.md)
- [Changes](CHANGELOG.md)

## License

The text of this specification (the `spec/` folder) is licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
You can copy, change and implement it, in open or closed tools, as long as you credit
"BetterArtifacts Review Format" with a link to this repository. The JSON Schemas in `schemas/` and all code in
this repository are under the [Apache License 2.0](../LICENSE). See [LICENSE.md](LICENSE.md).
