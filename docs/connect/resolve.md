# DaVinci Resolve

Every note with a time becomes a marker on your timeline, in the color of what it asks for (red dislike, yellow change, green like,
blue idea). A note on a stretch is as long as the stretch. The marker's name has who wrote it, the words and the reference (`b#1`).

```
npx github:Youtouch/BetterArtifacts export feedback.json --to resolve --option b --fps 24
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. In the Media Pool, right-click the timeline.
2. **Timelines > Import > Timeline Markers from EDL**, and pick the file.

- `--fps` is the timeline's frame rate; 23.976 and 29.97 work, counted non-drop. On a drop-frame timeline markers slip by up to
  two frames a minute.
- `--start` is the timeline's first timecode. Resolve starts at `01:00:00:00` unless you changed it.
- Each option is its own cut, so each is its own file.

**Checked:** the EDL's structure and timecodes with OpenTimelineIO's CMX 3600 reader. **Not checked:** in Resolve itself.
