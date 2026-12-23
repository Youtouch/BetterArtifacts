# After Effects

Every note with a time becomes a composition marker, with a label color for what it asks for (red dislike, yellow change, green like, blue
idea). A note on a stretch is as long as the stretch. After Effects imports no marker files, so what you get is a small script that adds
them.

```
npx github:Youtouch/BetterArtifacts export feedback.json --to after-effects --option b
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. Open the composition the review was made from, and click in its timeline.
2. **File > Scripts > Run Script File**, and pick the `.jsx`.
3. It says how many markers it added. **Edit > Undo** takes them all out again.

- Markers you already have stay: a note that lands on one goes a frame later.
- Running the script twice adds nothing twice.
- No frame rate to set: the script uses the composition's own.
- The script holds the notes and nothing else. It reads and writes no files and calls no network; you can open it in a text editor.
- Label colors need After Effects 16.0 (2019) or later, and are named after the labels it comes with.

**Checked:** the script run against a stand-in for After Effects, including no composition open, markers already there and a second run; it
uses only the old JavaScript After Effects knows. **Not checked:** in After Effects itself.
