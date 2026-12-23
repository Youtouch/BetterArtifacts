# DaVinci Resolve

Every note with a time becomes a marker on your timeline, in the color of what it asks for (red dislike, yellow change, green like,
blue idea). A note on a stretch is as long as the stretch. The marker's name has who wrote it, the words and the reference (`b#1`).

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's),
choose **DaVinci Resolve**, write your timeline's **Frame rate**, and save. You get an `.edl`.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to resolve --option b --fps 24
```

1. In the Media Pool, right-click the timeline.
2. **Timelines > Import > Timeline Markers from EDL**, and pick the file.

- **Frame rate** (`--fps`) is the timeline's own; 23.976, 29.97 and 59.94 work. If the markers drift further off the longer it runs, this is what's wrong.
- **Timeline starts at** (`--start`) is the timeline's first timecode, as Resolve shows it: `01:00:00:00` unless you changed it. When Resolve
  shows a semicolon before the frames (`01:00:00;00`, which it calls drop frame), write it with the semicolon.
- Two notes on the same frame become two markers, one frame apart. Emoji are left out, because Resolve garbles them in an EDL.
- Each option is its own version with its own timing, so each is its own file: choose which under **Notes on** (`--option`).

To bring Resolve's markers into a review page, see [markers](markers.md).

**Checked:** the EDL's structure and timecodes with OpenTimelineIO's CMX 3600 reader at seven frame rates, past one hour, and its lines against
one that Resolve 17 is known to accept. **Not checked:** in Resolve itself.
