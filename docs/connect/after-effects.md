# After Effects

Two ways. **The panel** sends frames of your composition to a review page and brings the notes back, without leaving After Effects.
**The script** only brings notes in, and there is nothing to install.

**Neither has been tried in After Effects yet.** They are written from the scripting guide and tested against a stand-in. If something doesn't work,
please [tell us](https://github.com/Youtouch/BetterArtifacts/issues) with your version.

## The panel

**Install**

1. [Download it](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-after-effects.zip) and unzip it. Keep its two files together:
   `BetterArtifacts Review.jsx` and `BetterArtifacts Review.html`.
2. Put both in After Effects' `Scripts/ScriptUI Panels` folder (on Windows under `Program Files\Adobe\Adobe After Effects …\Support Files`, on a Mac under
   `Applications/Adobe After Effects …`), and start After Effects again. It is at the bottom of the **Window** menu. (Copy them yourself: After
   Effects' own **Install ScriptUI Panel** takes the script without the page it needs.) To only try it: **File > Scripts > Run Script
   File**, and pick the `.jsx`.
3. **Preferences** (on a Mac, **Settings**) **> Scripting & Expressions**: tick **Allow Scripts To Write Files And Access Network**. The panel writes files beside your
   project and never uses the network.
4. After Effects needs to know how to write pictures, once: **Edit > Templates > Output Module**, **New**, Format **PNG Sequence**, OK, and give it a name.
   **JPEG Sequence** works too and makes smaller pages. The panel finds the template by its format, whatever you call it.

**Send something to review**

1. Save your project, open the composition and click in its timeline.
2. **Add this frame** keeps the frame you see. **Add the work area** keeps the work area as a version that plays.
3. Change your composition, or open the next one, and add the next version. The first one is Today, the others are what you propose.
4. **Make the page** writes one HTML file and opens it in your browser. Send that file any way you like. Your composition's markers are its key moments.

**Bring the notes back**

1. **Bring notes in…** takes one or several `.feedback.json` files that reviewers sent you.
2. Each note with a time becomes a marker on the composition its version came from, and what they drew a guide layer on that frame: you see it while you work, and it
   never renders.
3. Click a note in the list to go to it. Tick **Done** or write an answer, then **Write replies**. Send each reviewer their `.reply.json`: they drop it on their page
   (or press **···** there and choose **Open a feedback file**).

**Remove all notes** takes out the markers and layers it made, and none of yours.

**Good to know**

- Everything is in a `review` folder beside your project. `hop_v01.aep` and `hop_v02.aep` share one list.
- Frames go through the render queue, in a composition that is removed again right after. What waits in your queue isn't rendered, and waits again after. Edit > Undo
  may show a few steps for it.
- Ranges are at most 960 pixels wide and frames 1920. A work area has at most 300 pictures: a longer one gives every 2nd or 3rd frame.
- Writing a long clip into the page takes a while, and After Effects waits for it. The panel shows which picture it is at.
- A marker of yours stays: a note that lands on one goes a frame later.
- Sound isn't in the page.

## The script

Every note with a time becomes a composition marker, with a label color for what it asks for (red dislike, yellow change, green like, blue
idea). A note on a stretch is as long as the stretch. After Effects imports no marker files, so what you get is a small script that adds
them.

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), drop the feedback file (add everyone's),
choose **After Effects**, and save. You get a `.jsx`, which is the script.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export feedback.json --to after-effects --option b
```

1. Open the composition the review was made from, and click in its timeline.
2. **File > Scripts > Run Script File**, and pick the `.jsx`.
3. It says how many markers it added. **Edit > Undo** takes them all out again.

- Markers you already have stay: a note that lands on one goes a frame later.
- Running the script twice adds nothing twice.
- No frame rate to set: the script uses the composition's own.
- The script holds the notes and nothing else. It reads and writes no files and calls no network; you can open it in a text editor.
- Label colors need After Effects 16.0 (2019) or later, and are named after the labels it comes with.

**Checked:** both run against a stand-in for After Effects: the script with no composition open, markers already there and a second run; the panel with only the
objects and names of the [scripting guide](https://ae-scripting.docsforadobe.dev), reading the same notes from the same files as the other connections, and writing the
same page. Both use only the old JavaScript After Effects knows. The panel's pages opened from disk in WebKit. **Not checked:** in After Effects itself, on Windows or on a
Mac, and how long a long clip takes.
