# DaVinci Resolve

Every note with a time becomes a marker on your timeline, in the color of what it asks for (red dislike, yellow change, green like,
blue idea). A note on a stretch is as long as the stretch. The marker's name has who wrote it, the words and the reference (`b#1`).

```
npx github:Youtouch/BetterArtifacts export feedback.json --to resolve --option b --fps 24
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. In the Media Pool, right-click the timeline.
2. **Timelines > Import > Timeline Markers from EDL**, and pick the file.

- `--fps` is the timeline's frame rate; 23.976, 29.97 and 59.94 work.
- `--start` is the timeline's first timecode, as Resolve shows it: `01:00:00:00` unless you changed it. For a timeline that counts
  drop-frame, write it with a semicolon: `01:00:00;00`.
- Two notes on the same frame become two markers, one frame apart. Emoji are left out, because Resolve garbles them in an EDL.
- Each option is its own cut, so each is its own file.

To bring Resolve's markers into a review page, see [markers](markers.md).

**Checked:** the EDL's structure and timecodes with OpenTimelineIO's CMX 3600 reader at seven frame rates, past one hour, and its lines against
one that Resolve 17 is known to accept. **Not checked:** in Resolve itself.
