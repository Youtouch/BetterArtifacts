# Avid Media Composer

Every note with a time becomes a marker on a track you choose, in the color of what it asks for (red dislike, yellow change, green like,
blue idea). The marker's user is whoever wrote the note, and its comment has the words and the reference (`b#1`).

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's),
choose **Avid Media Composer**, write your sequence's **Frame rate** and its first timecode, and save. You get a `.txt`.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to avid --option b --fps 23.976 --start 01:00:00:00 --track V1
```

1. Open your sequence, so it is in the Record monitor.
2. **Tools > Markers**.
3. Right-click in the Markers window, choose **Import Markers**, and pick the `.txt`.

- **Frame rate** (`--fps`) and **Sequence starts at** (`--start`) are the sequence's own. When Avid shows a semicolon before the frames
  (drop-frame), write the start with it too: `01:00:00;00`. If the start is
  wrong, Avid says a marker is past the end of the sequence and leaves it out.
- **Track** (`--track`) must be a track the sequence has: V1, A1, TC1 and so on.
- Media Composer can refuse a file whose markers overlap. A stretch that runs into the next note is therefore one frame long, and says
  where it ends in its words.
- Accents, emoji and other scripts are written as UTF-8. If they come in garbled, open the file in a text editor (Notepad,
  TextEdit), choose Save As with another encoding, and import that file.
- Each option is its own version with its own timing, so each is its own file: choose which under **Notes on** (`--option`).

To bring Avid's markers into a review page, see [markers](markers.md).

**Checked:** the columns against a marker file from Media Composer, and the timecodes at the rates above. **Not checked:** in Media Composer
itself, nor how it reads accents.
