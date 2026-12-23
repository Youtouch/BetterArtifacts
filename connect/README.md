# Connections

One small module per app, each a plain object. Two places run them: the command line (`tools/connect.mjs`) and a one-file page
(`node tools/connect.mjs page`), so people without Node can use them too. Adding a file here is all it takes: both find it.

**Notes out**, `connect/to/<id>.mjs`:

```js
export default {
  id: 'premiere', name: 'Premiere Pro', group: 'Video',      // Video, Sound, Trackers, Design, Art, Code
  ext: 'xml', takes: 'timed',                                 // 'timed': one option's notes that have a time; 'notes': all that ask for something; 'values': what the pick changes
  what: 'Notes as sequence markers.',                         // one line
  how: ['File > Import, pick the .xml.', '...'],              // the steps in the app, one act each
  options: { fps: { label: 'Frame rate', value: 30, help: "the sequence's own" } },
  write({ docs, notes, option, label, title, options }) {     // -> { text } or { bytes }, plus say: ['…'] for anything worth telling
    return { text: '…' };
  },
};
```

Two more fields, for the ones that draw notes on a picture (`to/psd.mjs`):

```js
  all: true,                                                  // notes include the likes and the overall note
  extra: { id: 'picture', label: 'The review page or the picture', accept: '.html,image/*', help: '…' }, // files to add; --picture on the command line
  async prepare({ docs, files, picture, font }) { … },        // its result is `ready` in write(). files: [{ name, bytes }]; picture(bytes, name)
                                                              // gives { width, height, data } in RGBA; font writes any language, in the page only
```

`psd.mjs`, `png.mjs`, `draw.mjs` and `layers.mjs` here write and read those files, and draw lines, shapes and words as pixels.

`docs` are feedback documents of one round (one or several people's, or a merged one), as `roundOf` in `notes.mjs` gives them: someone's newest
file only, and what the team settled, answered or assigned already on the marks; `notes` comes from `timedNotes` or `feedbackIssues`
in `notes.mjs`, or from a `notes(docs, { all })` of the module's own (the trackers share `trackerNotes` in `trackers.mjs`, with the
reference that brings a closed issue back as an answer). `timeline.mjs` has what marker files share: a marker's words, and times as
frames. With `takes: 'values'`, `write` gets `values`, the picked option's values that differ from Today (`pickedValues` in `notes.mjs`),
and `notes` is empty; the review.json, when it was given too, tells each one's unit. Throw an `Error` with a sentence a person can act on.

**Into a review**, `connect/from/<id>.mjs`: the same fields, with `accept: ['.json']` for the files it reads and
`read({ files, options })`, where a file is `{ name, text, bytes }` (`text` for text files, `bytes` a `Uint8Array`); it returns
`{ files: [{ name, text | bytes }], say }`. A file with `fresh: true` is never written over one that is there already. One that writes a
`review.json` with its pictures adds `makes: 'review'`: the connections page then saves one finished review page instead of the parts, and
shows `then` (steps for someone with only a browser) in place of `how`.

Rules
- No `node:` imports, no network, no libraries: the page runs the same files. Import only from files in `connect/`, and from
  `tools/rounds.mjs` (rounds, replies, `mergeFeedback`), which keeps to the same rules.
- Write `import { a, b } from './x.mjs';` on one line and `export default {`, `export const`, `export function` at the start of a line:
  the page's small bundler reads those forms and no others.
- Each has a test with a file the real app wrote or a reader that isn't ours, and a guide in `docs/connect/<id>.md` that says what
  was checked and what couldn't be.
