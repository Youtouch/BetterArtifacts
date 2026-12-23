# Unreal Sequencer

Every note with a time becomes a marked frame in the Level Sequence you have open, in the color of what it asks for (red dislike, orange
change, green like, blue idea). What you get is a small Python script that adds them.

```
npx github:Youtouch/BetterArtifacts export feedback.json --to sequencer --option b
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. Once per project: **Edit > Plugins**, turn on **Python Editor Script Plugin**, and restart the editor.
2. Open the Level Sequence the review was made from.
3. **File > Execute Python Script**, and pick the `.py`. It says how many marks it added; **Edit > Undo** takes them out again.

- The start of the review is the start of the sequence's playback range. No frame rate to set: the script uses the sequence's own.
- A mark is one frame, so a note on a stretch says in its comment where the stretch ends.
- Marks you already have stay, and running the script twice adds nothing twice.
- Unreal 5.4 or later.

**Checked:** the script run in Python against a stand-in for the editor, and its calls against
[Unreal's Python reference](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/MovieSceneSequence).
**Not checked:** in Unreal itself.
