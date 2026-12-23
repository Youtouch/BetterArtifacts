# Markers from an editor

The markers on your timeline become the review page's key moments: they show by name on the play bar, and a note says which one it is near
("Contact +0.07s"). So the people who review speak of the same beats as you do.

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), choose **Into a review**, drop the list,
choose **Markers from an editor**, write the timeline's **Frame rate** when it is from Premiere, Resolve or Avid, and save.

Or with Node:

```
npx github:Youtouch/BetterArtifacts import markers "Intro markers.csv" --fps 24
```

It tells by itself which program a list is from:

| From | How to save the list |
|---|---|
| Premiere Pro | File > Export > Markers, as CSV or text |
| DaVinci Resolve | in the Media Pool, right-click the timeline: Timelines > Export > Timeline Markers to EDL |
| Avid Media Composer | Tools > Markers, right-click: Export Markers, as text |
| Adobe Audition | in the Markers panel, select the markers, right-click: Export Selected Markers to CSV |
| Reaper | ruler set to Seconds, then View > Region/Marker Manager, right-click: Export regions/markers |
| Audacity | File > Export Other > Export Labels |

You get a `.moments.json`: a list called `moments`. It goes into `review.json`, the text file a review page is built from. If somebody else or an
AI agent makes your pages, send them the `.moments.json` and stop here. A page from the page maker has no
`review.json`, so it can't take them yet. If you build pages yourself:

1. Copy the list into `review.json`: beside `"title"` when every option has the same timing,
   or inside one option when only its cut has it.
2. Build the page again.

- **Frame rate** (`--fps`) matters for Premiere, Resolve and Avid, whose lists count in frames. The others count in seconds.
- **Timeline starts at** (`--start`) is your timeline's first timecode. Left at `auto`, it is the whole hour before the first marker, so `01:00:04:12` is 4.5 seconds in.
- Names longer than 40 characters are cut, so they fit on the play bar. A marker with no name takes its comment.

**Checked:** with lists in the exact layout of files from Reaper, Audition, Avid, Resolve and Premiere that people have published, and with
the files our own exports write. A list exported by Audacity 3.4 itself, with 48 labels past one hour, comes in
whole. **Not checked:** with a list fresh from the other programs' current versions.
