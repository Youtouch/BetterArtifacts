# Kdenlive

Every note with a time becomes a guide on your timeline, in the color of what it asks for (red dislike, yellow change, green like, blue idea).
A note on a stretch sits where the stretch starts. Each has who wrote it, the words and the reference (`b#1`).

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's), choose **Kdenlive**,
write your project's **Frame rate**, and save. You get a `.json`.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to kdenlive --option b --fps 25
```

1. **View > Guides** opens the list of guides.
2. Its menu button is at the bottom right: **Import…**, and pick the file.

- **Frame rate** (`--fps`) is the project's own: **Project > Project Settings** shows it.
- Guides you already have stay. The colors are the categories a new project comes with; if you changed them, the notes take yours.
- Two notes on the same frame become two guides, one frame apart.

**Checked:** in Kdenlive 23.08 itself: the guides land on their frames, in their colors, with accents, Japanese and emoji. **Not checked:** newer versions,
and Windows.
