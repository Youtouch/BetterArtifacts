# Review a text: Markdown and plain text files

For a design doc, a spec, a plan an agent wrote, a README, a script: read it as a page, mark the words themselves, and send it back.
Your edits go into the file letter for letter, and the notes go to the agent or the person who wrote it.

```bash
node tools/text-review.mjs docs/dash.md --out reviews/dash            # one file
node tools/text-review.mjs docs/dash.md docs/trail.md --out reviews/dash   # several, or a folder
```

That makes `reviews/dash/index.html`: one file that opens from disk, from any host or as a Claude Artifact, with no server.
`.md`, `.markdown`, `.mdx`, `.txt`, `.rst`, `.adoc` and `.org` work; the last four, and `.txt`, are shown as they are.

## What you do on the page

Select some words. A small bar offers:

| | Key | What it does |
|---|---|---|
| **Comment** | C | Says something about the words: a problem, a change, something to keep, or an idea. Voice and pictures work too. |
| **Strike** | X | Takes them out. When all of a bullet, a line or an emphasis goes, its marks go with it. |
| **Replace** | R | Write what it should say. You edit the source, so Markdown works. |
| **Add after** | A | New words, a new bullet or a new paragraph after them. |
| **Keep** | L | It is good: the agent is told to leave it. |

**+** beside a paragraph, or a click on its line number, takes all of it (Shift for several). On a phone, tap a paragraph, or press and hold
a word. Without a mouse, J and K go from paragraph to paragraph.

- **With my edits** (V) shows the text as it will read.
- The notes on the right are in reading order; **Say why** adds a reason to an edit.
- Then the decision (Approved, Approved with changes, Changes required) and **Send**, as on every review page.

**In the next round** the page marks what is new and what is gone since you last read it (N goes to the next change), and lists each of your notes with
its answer. Edits of yours that are in the text now need nothing more from you.

## What the agent does

```bash
node tools/review.mjs read dash-r1.feedback.json          # their edits and notes, with line numbers, and whether the file changed since
node tools/review.mjs apply dash-r1.feedback.json --dry   # what would be written
node tools/review.mjs apply dash-r1.feedback.json         # writes the edits, lists the notes that are left
```

`apply` finds each edit by its words and by what is around them, so it also works when the file changed after it was read, and moves nothing else: line ends
and spacing stay as they were. It never guesses. An edit is left out, with the reason, when its words are gone, when the same words
are in several places and it can't tell which, or when two people want different things there. `--skip text#3` leaves one out.
Notes are for the agent to act on.

For another round, `next` writes a reply file (edits that are in the text are answered already), then build again:

```bash
node tools/review.mjs next reviews/dash/review.json dash-r1.feedback.json
node tools/review.mjs reviews/dash/review.json reviews/dash
```

`reviews/dash/text.r1/` keeps the text as it was reviewed: that is what the next page compares with.

## review.json

```json
{ "review": "dash", "title": "Dash", "question": "Is this ready to build?", "text": "docs/dash.md" }
```

`text` is a path from the project's folder or from the `review.json`, a list of them, or `{ "file", "label" }` for a name of your own. A file outside the project
(an agent's plan in your home folder) has its place in `path`, which stays out of the page; `apply` writes to it only with `--outside`.
Pictures that the text shows from beside it come along in the page. Ones on the web are named and not loaded.
Everything else on the page works as usual: `from`, `reviewers`, `checklist`, `lang`, several reviewers merged, notes as [tracker issues](FEEDBACK.md#issues-for-a-tracker).

In the feedback document each mark on a text has a [`passage`](../spec/feedback.md#marks): the file, the lines, the exact source it is on and what it becomes.

Not there yet: selecting across two files, and writing edits back into Word or PDF files. For a PDF, see [a document page by page](PICTURES.md#read-a-document-page-by-page).
