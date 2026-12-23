# Premiere Pro

Every note with a time becomes a sequence marker, in the color of what it asks for (red dislike, yellow change, green like, blue
idea). A note on a stretch is as long as the stretch. The marker's name has who wrote it and the first words; its comment has all of
them, and the reference (`b#1`).

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's),
choose **Premiere Pro**, write your sequence's **Frame rate**, and save. You get an `.xml`.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to premiere --option b --fps 23.976
```

1. **File > Import**, and pick the `.xml`. It adds a new sequence with your notes as markers, over one long clip called Review notes.
   Window > Markers lists them.
2. To move them to your own cut, open the **Markers** menu and turn on **Copy Paste Includes Sequence Markers**.
3. In the new sequence, select the clip and copy it.
4. In your own sequence, target an empty video track, put the playhead at the start, and paste. Then delete the pasted clip; the
   markers stay.

- **Frame rate** (`--fps`) is your sequence's own, as Sequence > Sequence Settings shows it; 23.976, 29.97 and 59.94 work.
- Premiere can't import markers straight into a sequence that is open, which is why there is a clip to copy.
- Some people report that a marker right at the edge of a copied clip isn't copied with it. If the first one is missing, a note at 0:00
  was probably there: add it by hand.
- Two notes on the same frame become two markers, one frame apart.
- Each option is its own version with its own timing, so each is its own file: choose which under **Notes on** (`--option`).
- Kdenlive doesn't get your notes from this file: version 23.08 opens it with its OpenTimelineIO import, and drops the markers.

To bring Premiere's markers into a review page, see [markers](markers.md).

**Checked:** the times, lengths and words of the markers at 23.976, 24, 25, 29.97, 30, 59.94 and 60 frames a second, past one hour, with
OpenTimelineIO's Final Cut XML reader; the layout of the file against two files exported from Premiere. Adobe staff say
[Premiere imports sequence markers from this kind of file](https://community.adobe.com/questions-729/import-markers-1392955).
**Not checked:** in Premiere itself. The marker colors are the numbers two other open source tools write for Premiere.
