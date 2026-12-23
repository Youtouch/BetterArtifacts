# Avid Media Composer

Every note with a time becomes a marker on a track you choose, in the color of what it asks for (red dislike, yellow change, green like,
blue idea). The marker's user is whoever wrote the note, and its comment has the words and the reference (`b#1`).

```
npx github:Youtouch/BetterArtifacts export feedback.json --to avid --option b --fps 23.976 --start 01:00:00:00 --track V1
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. Open your sequence, so it is in the Record monitor.
2. **Tools > Markers**.
3. Right-click in the Markers window, choose **Import Markers**, and pick the `.txt`.

- `--fps` and `--start` are the sequence's own. For a drop-frame sequence write the start with a semicolon: `01:00:00;00`. If the start is
  wrong, Avid says a marker is past the end of the sequence and leaves it out.
- `--track` must be a track the sequence has: V1, A1, TC1 and so on.
- Media Composer can refuse a file whose markers overlap. A stretch that runs into the next note is therefore one frame long, and says
  where it ends in its words.
- Accents, emoji and other scripts are written as UTF-8. If they come in garbled, save the file again in the encoding your version uses.

To bring Avid's markers into a review page, see [markers](markers.md).

**Checked:** the columns against a marker file from Media Composer, and the timecodes at the rates above. **Not checked:** in Media Composer
itself, nor how it reads accents.
