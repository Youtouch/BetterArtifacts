# Nuke

A **Review** menu in Nuke. It puts frames of your script on a review page, and brings the notes back with the picture each one is about.
For Nuke 13 and newer. It saves files beside your script and nothing else: no account, no upload, no Node.

**This hasn't been tried in Nuke yet.** It is written from Foundry's documentation and tested against a stand-in for Nuke. If something doesn't
work, please [tell us](https://github.com/Youtouch/BetterArtifacts/issues) with your Nuke version.

## Install

1. [Download it](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-nuke.zip) and unzip it. You get one folder, `betterartifacts`.
2. Put that folder in your `.nuke` folder, which is in your home folder.
3. In `.nuke`, open `init.py` in a text editor (make the file if there is none) and add this line:

   ```python
   nuke.pluginAddPath("./betterartifacts")
   ```

   If the file is new, put `import nuke` on the line above it.
4. Start Nuke again. **Review** is in the menu bar.

To take it out, remove the line and the folder.

## Send something to review

1. Save your script, and look at the node you want to send in the Viewer.
2. **Review > Add this frame as a version** keeps the frame you see. **Add a range as a version…** keeps a stretch that plays.
3. Change your comp and add the next version. The first one is Today, the others are what you propose.
4. In the window that opens, double-click a name to change it, put them in order, and write your question.
5. **Make the review page** writes one HTML file and opens it in your browser. Send that file any way you like.

`shot010_v001.nk` and `shot010_v002.nk` share one list, so you can compare versions of the script itself.

## Bring the notes back

Reviewers press **Send feedback** and send you the `.feedback.json` file they get.

1. **Review > Bring notes in…** takes one or several of those files.
2. The window lists them: frame, who, what. Click one to go to its frame and see the reviewer's drawing over the picture.
3. Each person's notes are also on a sticky note in the node graph, beside the node they saw.
4. Tick **Done** or write an answer, then **Write replies**. Send each reviewer their `.reply.json`: they drop it on their page
   (or press **···** there and choose **Open a feedback file**).

**Remove all notes** takes the sticky notes out again.

## Good to know

- Everything is in a `review` folder beside your script.
- A frame is rendered through a Write node that is removed again right after, also when the render fails. Your own nodes aren't changed.
- The colors are those of a Write set to an 8-bit `.png` with Nuke's own default, normally sRGB. A look that is only in the Viewer (a show LUT) isn't
  in them. To send it, view a node that has the look in it.
- Ranges are 960 pixels wide and frames 1920, or smaller when your format is. A range has at most 300 pictures: a longer one gives every 2nd or 3rd frame.
- Only the view that shows is rendered, with the layer the Write takes by default (rgb).
- Drawings show in the window and not as RotoPaint strokes. Brackets, `$` and `<` in someone's words are written another way on a sticky note, because Nuke
  runs what is in brackets there.

**Checked:** every call against a stand-in that has only the functions, arguments and knobs of
[Foundry's Python reference](https://learn.foundry.com/nuke/developers/latest/pythondevguide/) and node reference; the window with PySide2 and PySide6; the pages it
makes opened from disk in WebKit. **Not checked:** anything in Nuke itself, on Windows or on a Mac.
