# Sound software

Every note with a time becomes a marker in the program you mix or edit in: a pin on a waveform is a moment, a box or circle over it is a
stretch. Each has who wrote it, the words and the reference (`b#1`).

| Program | File | Get it in |
|---|---|---|
| Pro Tools | `.mid` (`--to midi`) | **File > Import > MIDI**. The notes become Memory Locations, but only in a session that has no markers yet. |
| Logic Pro | `.mid` (`--to midi`) | **File > Open**, and pick the file: a new project with the markers. |
| Cubase, Nuendo | `.mid` (`--to midi`) | Turn on **Import Markers** in Preferences > MIDI > MIDI File, then **File > Import > MIDI File**. |
| Studio One | `.mid` (`--to midi`) | Open the file as a new song and save it. In your own song, **Song > Import Song Data**, with markers ticked. |
| Ardour | `.mid` (`--to midi`) | **Session > Import**, pick the file, tick **Import MIDI markers**, and **Import**. The notes sit on the new region. To have them on the ruler: click the region, then **Region > Markers > Convert Region Cue Markers to Location Markers**. **Window > Locations** lists them. |
| Reaper | `.csv` (`--to reaper`) | Right-click the ruler and choose **Seconds**. **View > Region/Marker Manager**, right-click its list, **Import regions/markers**. |
| Adobe Audition | `.csv` (`--to audition`) | Open the sound, then **File > Import > Markers from File**. **Window > Markers** lists them. |
| Audacity | `.txt` (`--to audacity`) | Open the sound, then **File > Import > Labels**. |

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's),
choose your program, and save. For Pro Tools, Logic, Cubase, Studio One and Ardour, write your **Session
tempo** first.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to midi --option b --bpm 120
```

- **Set the tempo for a MIDI file.** Programs place MIDI markers by bar and beat. **Session tempo** (`--bpm`) is your session's own; with the right one the
  markers land on the right second whether or not you let the program take the tempo from the file. If your session changes tempo, import
  into an empty one at 120 first and copy the markers over.
- Two notes at the same moment become two markers in a MIDI file, a hundredth of a second apart, since some programs keep only one there.
- **Ableton Live and FL Studio** are not in the table: neither documents reading markers from a MIDI file.
- **Reaper** reads the times in whatever its ruler shows, so set it to Seconds first. Commas in a note become semicolons, because the file is
  a list with commas.
- Reaper gets a color for each note (red dislike, yellow change, green like, blue idea), and stretches as regions.
- Times are as you heard them on the page. If the option plays the sound faster or slower than the file, line the markers up with the sound
  at that speed.
- Accents, emoji and other scripts are written as UTF-8. Older programs may show those letters wrong in a MIDI file.

To bring markers from Reaper, Audition or Audacity into a review page, see [markers](markers.md).

**Checked:** the MIDI file with mido, at three tempos and past one hour; the Reaper and Audition files against files those programs exported;
notes put on the waveform of the coin sound example in a browser come out at the right times in all of them. In **Audacity 3.4** itself
the labels land on their moments and stretches, accents, Japanese and emoji included, and come back out of Export Labels the same. In
**Ardour 8.4** itself 48 notes in nine scripts, past one hour, came in as location markers, each at its exact time. **Not checked:** in any of the other programs
themselves. What each does with MIDI markers is from its makers' pages, and for Studio One from its users' forum:
[Pro Tools](https://apps.avid.com/protoolsfirsthelp/version12.3/enu/Pro%20Tools%20First%20Help/sess7.import.17.20.html),
[Logic Pro](https://help.apple.com/logicpro/mac/10.2.1/en.lproj/lgcpdf6a3851.html),
[Cubase](https://steinberg.help/cubase_pro/v10/en/cubase_nuendo/topics/markers/markers_importing_markers_via_midi_c.html),
[Studio One](https://studiooneforum.com/threads/how-to-import-time-signatures-and-markers-without-creating-a-new-session.1933),
[Audacity](https://manual.audacityteam.org/man/importing_and_exporting_labels.html).
