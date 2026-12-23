# Final Cut Pro

Every note with a time becomes a marker in a new project. A note that asks for something is a to-do marker, so you can tick it off; a
like is a plain marker. The marker has who wrote it, the words and the reference (`b#1`).

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's),
choose **Final Cut Pro** and your project's **Frame rate**, and save. You get an `.fcpxml`.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to finalcut --option b --fps 25
```

1. **File > Import > XML**, and pick the `.fcpxml`. It adds an event called Review notes with a project that holds only the notes.
2. Open the project. **Index > Tags** lists the notes; click one to go to it.
3. To see them under your own cut: in your project press Command-A and Command-C, then in the notes project go to the start and choose
   **Edit > Paste as Connected Clip**.

- **Frame rate** (`--fps`) is your project's own: 23.976, 24, 25, 29.97, 30, 50, 59.94 or 60, the ones Final Cut has.
- Final Cut Pro 10.6 or later. The notes project is 1920 x 1080; that changes nothing for the markers.
- Final Cut has no marker colors to choose from, so to-do or plain is all the difference you see. The note's own words say whether it is a
  dislike, a change or an idea.
- Two notes on the same frame become two markers, one frame apart.
- Each option is its own version with its own timing, so each is its own file: choose which under **Notes on** (`--option`).

**Checked:** the file is valid against Apple's own description of the format (DTD versions 1.10 to 1.15); the markers' times at 23.976, 24,
25, 29.97, 30, 59.94 and 60 frames a second, past one hour, by arithmetic and with OpenTimelineIO's FCPXML reader. **Not checked:** in
Final Cut Pro itself.
