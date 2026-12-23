# Audio review and Wwise

[Open Audio Desk](https://youtouch.github.io/BetterArtifacts/audio/) · [Try Vault 09](https://youtouch.github.io/BetterArtifacts/examples/vault-09/) · [Vault 09 walkthrough](../../examples/vault-09/README.md)

## Mix a scene

Use a browser with Web Audio enabled. If an embedded browser lacks Web Audio, Vault 09 offers the individual recordings and an editable HTML download. Open that file in a desktop browser to mix.

1. Open Audio Desk. For an offline copy run `node tools/audio.mjs desk audio.html` and open the file. Drop in one to twelve recordings. They play together from the same start. Give the session a title and choose a listening profile. Short WAV files work well.
2. Expand **Open spatial mixer**. Choose the **Moving source** you want the listener to follow and a different **Timed effect** that competes with it. For a single recording both roles use that file. Click **Open mixer**. The track names come from the filenames.
3. Click **Loop clash**. The green line marks the cue, initially the moving source's loudest sample. Click a waveform and press **Set cue at playhead** to choose another moment. The orange handle starts at the timed effect's peak. Drag it or use the arrow keys to move that track in 10 ms steps. Moving a track before zero trims its opening.
4. Switch between **1** through **4** during playback. Each snapshot keeps its own edits and cue. **Reset mix** restores only the selected snapshot. **S** solos a track, **M** mutes it. **Mono** checks the fold-down. These monitoring switches stay out of exports.
5. Press **J** to pause and pin a note. Click a saved timestamp to seek back. Use **Blind test** with headphones to hear a randomized left or right pass. Choose the direction you heard. The score groups attempts by snapshot, including edits. This tests localization separately from hiding take names for a vote.

| Control | What to listen for |
| --- | --- |
| Door occlusion, source distance | The moving source loses treble behind the door. Distance also reduces its level. |
| Stereo spread, Reverse path | Narrow the pass toward center, widen it or reverse its direction. Hide route to remove the position display. |
| Early reflections | Blend in short filtered echoes of the tracks. |
| Effect timing | Move the competing sound against the cue. |
| Priority duck, recovery | Lower competing tracks around the cue, then choose how long they take to return. This envelope follows the cue time. |
| Other tracks · 2 kHz | Cut or boost the competing audio around 2 kHz. Duck and EQ need a second track. |

### Keep the mix or send it for review

- **Save session** downloads a self-contained, editable HTML file with the recordings, track labels, four snapshots, notes, scores and playhead. Save before changing the recordings or brief. Anyone with the file can recover the media and see the notes. Use this with trusted collaborators.
- **Build review** renders two sets of stereo stems for a standard BetterArtifacts review. It compares the original reference with your current settings. When the untouched reference is selected, it uses snapshot 3 for the comparison. Pinned notes become named timeline markers. Use **Save cue map** for the returned feedback workflow below. Keep that file with the designer. Send only the review HTML.
- **Save WAV** prints the full stereo master. **Stems ZIP** includes the master, aligned tracks and settings. Each render uses its own dynamics processing, so summed stems can differ from the master. Audio prints are 48 kHz, 16-bit PCM. **Save settings & notes** keeps exact values, timed edits and trial results as JSON.

The mixer accepts clips up to three minutes each within the desk's 128 MiB input limit. Printed comparisons have a 128 MiB media budget. The ZIP limit is 256 MiB. If a comparison is too large, save the two master WAVs and compare those as takes. Use the standard builder for reference picture, grouped takes or Wwise project binding. The mixer runs in the browser and never changes a Wwise project.

## Start with two recordings

Run `node tools/audio.mjs desk audio.html` once. Open the resulting file on a computer. Drop in two to nine takes, give the review a name and choose **Game audio**, **Music mix**, **Film and TV**, or **Dialogue and ADR**. Each profile starts with a different question and checklist.

- The overview shows duration, channels, decoded sample peak and leading and trailing time below −60 dBFS. A peak at full scale is a reason to listen for clipping. This is a listening aid. Use a calibrated meter for mastering or delivery.
- **Build review** prepares three files. Share only the HTML. Keep the cue map for incoming feedback. Save the project JSON beside your media if you want to add Wwise bindings or build a larger session.
- To review by ear, hide the names until the vote. Use three or more takes when possible. This hides labels during listening. The source material is still in the file.
- For an independent blind vote, collect the feedback files separately. For a team review, leave blind mode off and [invite a colleague](../SHARE.md#review-together-live).
- The reviewer can switch takes at the same moment, match loudness, drag on the waveform to loop a region and press **J** to annotate it. **Tweak** changes level or playback rate for comparison. **Send feedback** saves their choices and notes.
- Drop the cue map and returned feedback into **Turn returned notes into a cue sheet**. The CSV includes reviewer, verdict, pick, failed checks, requested changes, timecodes, regions, tags and replies. The original feedback retains recordings and drawings. [Send timed notes to a DAW](sound.md) or [to the picture editor](resolve.md).

## Mix, film and dialogue

For stems, enable **Group tracks into stem mixes**. Use the same names and aligned starts in every mix, for example `A__Dialogue.wav`, `A__Effects.wav`, `B__Dialogue.wav` and `B__Effects.wav`. Each mix can contain up to 12 stems. Solo and mute follow that stem when switching takes and affect monitoring only. The default gain per track is minus the ceiling of 20 log10(track count) dB to allow summing headroom. Set `trim` from −24 to 0 dB in a project to override it. Loudness matching is disabled for stems to preserve their balance.

For picture, use a short MP4 or WebM aligned with your recordings. The picture plays muted. Its audio track is still embedded, so remove confidential production audio before sharing. Match durations and export all stems from the same origin. For constant tempo, enter BPM and beats per bar. Beat one starts at zero. For picture, set the timeline start and rate. Use a semicolon for drop-frame at 29.97 or 59.94 fps, for example `01:00:00;00`. Markers use seconds relative to the start of the recording. Bar and beat are calculated for the cue sheet. Timecode conversion rounds to the nearest frame.

For a batch, put project objects inside a `cues` array. Each cue needs a unique ID. Keep the same ID and advance `round` when asking about revisions. An example with one dialogue line and one game Event follows. Replace the file names and settings with your own.

```json
{
  "title": "Station chase",
  "cues": [
    {
      "id": "line-41", "kind": "dialogue", "title": "Close the gate", "blind": true,
      "picture": "reel.mp4", "fps": 24, "start": "01:00:00:00",
      "moments": [{"t": 1.25, "label": "Door shuts"}],
      "options": [
        {"label": "Take 1", "line": "41", "language": "en", "file": "vo1.wav"},
        {"label": "Take 2", "line": "41", "language": "en", "file": "vo2.wav"},
        {"label": "Take 3", "line": "41", "language": "en", "file": "vo3.wav"}
      ]
    },
    {
      "id": "alarm", "title": "Low health warning", "kind": "game",
      "question": "Where does the warning disappear under combat?",
      "options": [
        {"label": "Exploration", "file": "calm.wav"},
        {"label": "Combat", "file": "fight.wav", "wwise": {
          "states": {"Mode": "Combat"}, "switches": {"Surface": "Wood"}, "rtpcs": {"Health": 12}
        }}
      ]
    }
  ]
}
```

A mix option can replace `file` with `"stems": {"Voice": "voice.wav", "FX": "fx.wav"}`. Add `"kind": "music", "bpm": 120, "beats": 4` at cue level for a constant-tempo review. A custom `checklist` is an array of statements. Use relative paths inside the project directory. The builder accepts up to 128 MiB of source media per session. Browser decoding takes additional memory. Split long features or large sound libraries into reels or groups. PCM WAV and H.264 MP4 are useful interchange formats. Playback support depends on the browser.

```sh
node tools/audio.mjs build cues.json --out review-r1
node tools/audio.mjs notes review-r1/audio-map.json returned.session.json --out cues.csv
node tools/audio.mjs notes review-r1/audio-map.json returned.session.json --retakes --out retakes.csv
node tools/audio.mjs notes review-r1/audio-map.json returned.session.json --json --out rows.json
```

Send `review-r1/index.html`. Each cue uses the normal review page. A batch returns one [session file](../../spec/session.md). You can also pass several individual feedback files to `notes`. A cue map can include private project details. Keep it off shared hosts. The builder refuses to overwrite files.

To request a retake, put `#retake`, `#adr` or `#pickup` in the note or use that tag on the mark. The retake filter includes those requests and ignores ordinary ratings.

## Wwise Authoring

Only the designer needs Wwise, Python 3, Audiokinetic's [waapi-client](https://github.com/audiokinetic/waapi-client-python) and a local WAAPI connection on port 8080. Use a virtual environment with `python -m pip install waapi-client`. The wrapper uses `python` on Windows or `python3` elsewhere. Set `PYTHON` to select a particular executable. Enable WAAPI in Wwise and open the correct project.

1. Record each condition in the game. Use a render you already have or export an existing profiler session with audio capture enabled. The capture command writes the entire captured WAV. Trim it in your editor if needed.
2. Select one Wwise object, such as the warning Event. Bind it to a take by its one-based position in the cue list. Set the capture offset to the profiler time, in milliseconds, corresponding to the start of the exported clip. Omit the offset for a recording without a matching capture.
3. Bind additional takes by using the previous output as the next input. Build the **bound** project. Keep its new map. Send only the new HTML.
4. Convert feedback to JSON rows. Choose a one-based row containing a take-specific note. Open the matching capture before using a timed jump or inspection. The object and project are checked by GUID. The capture itself must be matched by the designer.

```sh
node tools/audio.mjs wwise capture --out fight.wav
node tools/audio.mjs wwise bind cues.json --cue 2 --take 2 --offset-ms 8250 --out bound.json
node tools/audio.mjs build bound.json --out team-review
node tools/audio.mjs notes team-review/audio-map.json returned.session.json --json --out feedback-rows.json
node tools/audio.mjs wwise jump team-review/audio-map.json feedback-rows.json 3
node tools/audio.mjs wwise inspect team-review/audio-map.json feedback-rows.json 3
node tools/audio.mjs wwise note team-review/audio-map.json feedback-rows.json 3
```

**Jump** selects the object in the Project Explorer and sets the profiler cursor if the row has a time and the take has an offset. **Inspect** queries voices, RTPCs and meter data. Add `--voice 84` with an actual voice pipeline ID for volume and filter contributions. These features depend on the WAAPI version and captured profiler data. **Note** previews an append to the object's notes. Add `--apply` to append once. Existing notes stay intact. Save or discard the change in Wwise.

For a listening pass in Wwise, preview the game sync values you put in the cue file. Here `alarm` is the cue ID, `a` the second take (`today` is first), and 7 an example registered game object ID.

```sh
node tools/audio.mjs wwise syncs team-review/audio-map.json alarm a --game-object 7
```

With `--apply`, this sets the listed States globally, and Switches and RTPC values for the specified object in the authoring sound engine. These runtime changes persist until changed again. Use a test session, record your initial values and restore them afterwards. Actions are sequential and can partially succeed. Audition the Event in Wwise. The browser plays supplied recordings and never controls the game.

**Verification** covers local WAV files, HTML export and a simulated WAAPI client. A live Wwise installation, studio plug-ins, game soundbanks, and individual DAWs require integration testing before production use.
