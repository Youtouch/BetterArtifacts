# Sound software

Every note with a time becomes a marker in the program you mix or edit in: a pin on a waveform is a moment, a box or circle over it is a
stretch. Each has who wrote it, the words and the reference (`b#1`).

| Program | Write | Get it in |
|---|---|---|
| Pro Tools | `--to midi` | **File > Import > MIDI**. The notes become Memory Locations, but only in a session that has no markers yet. |
| Logic Pro | `--to midi` | **File > Open**, and pick the file: a new project with the markers. |
| Cubase, Nuendo | `--to midi` | Turn on **Import Markers** in Preferences > MIDI > MIDI File, then **File > Import > MIDI File**. |
| Studio One | `--to midi` | Open the file as a new song and save it. In your own song, **Song > Import Song Data**, with markers ticked. |
| Ardour | `--to midi` | **Session > Import**, with **Import MIDI markers** ticked. |
| Reaper | `--to reaper` | Right-click the ruler and choose **Seconds**. **View > Region/Marker Manager**, right-click its list, **Import regions/markers**. |
| Adobe Audition | `--to audition` | Open the sound, then **File > Import > Markers from File**. **Window > Markers** lists them. |
| Audacity | `--to audacity` | Open the sound, then **File > Import > Labels**. |

```
npx github:Youtouch/BetterArtifacts export feedback.json --to midi --option b --bpm 120
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

- **Set the tempo for a MIDI file.** Programs place MIDI markers by bar and beat. `--bpm` is your session's tempo; with the right one the
  markers land on the right second whether or not you let the program take the tempo from the file. If your session changes tempo, import
  into an empty one at 120 first and copy the markers over.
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
the labels land on their moments and stretches, accents, Japanese and emoji included. **Not checked:** in any of the other programs
themselves. What each does with MIDI markers is from its makers' pages, and for Studio One and Ardour from their users' forums:
[Pro Tools](https://apps.avid.com/protoolsfirsthelp/version12.3/enu/Pro%20Tools%20First%20Help/sess7.import.17.20.html),
[Logic Pro](https://help.apple.com/logicpro/mac/10.2.1/en.lproj/lgcpdf6a3851.html),
[Cubase](https://steinberg.help/cubase_pro/v10/en/cubase_nuendo/topics/markers/markers_importing_markers_via_midi_c.html),
[Studio One](https://studiooneforum.com/threads/how-to-import-time-signatures-and-markers-without-creating-a-new-session.1933),
[Ardour](https://discourse.ardour.org/t/midi-markers-not-importing/109550),
[Audacity](https://manual.audacityteam.org/man/importing_and_exporting_labels.html).
