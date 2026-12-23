# Maya

A **Review** window in Maya. It puts playblasts on a review page, and brings the notes back on your time slider. For Maya 2022 and newer.
It saves files beside your scene and nothing else: no account, no upload, no Node.

**This hasn't been tried in Maya yet.** It is written from Autodesk's documentation and tested against a stand-in for Maya. If something doesn't
work, please [tell us](https://github.com/Youtouch/BetterArtifacts/issues) with your Maya version.

## Install

1. [Download it](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-maya.zip) and unzip it. You get one folder, `betterartifacts_maya`.
2. Put that folder in Maya's `scripts` folder: `Documents\maya\scripts` on Windows, `~/Library/Preferences/Autodesk/maya/scripts` on a Mac,
   `~/maya/scripts` on Linux. Start Maya again.
3. Open the **Script Editor**, choose a **Python** tab, and paste:

   ```python
   import betterartifacts_maya
   betterartifacts_maya.show()
   ```
4. Run it, and the window opens. For a button, select those two lines and use the Script Editor's **File > Save Script to Shelf**.

To take it out, remove the folder and the button.

## Send something to review

1. Save your scene, and click in the 3D view you want to send.
2. **Add this frame** keeps one picture. **Add this range** keeps a playblast of the frames you set; they start as your playback range.
3. Change your animation and add the next version. The first one is Today, the others are what you propose.
4. Double-click a name to change it, put them in order, and write your question.
5. **Make the review page** writes one HTML file and opens it in your browser. Send that file any way you like. On the page the versions play
   side by side, frame for frame, and your time slider bookmarks are its key moments.

`walk_v001.ma` and `walk_v002.ma` share one list, so you can compare versions of the scene itself.

## Bring the notes back

Reviewers press **Send feedback** and send you the `.feedback.json` file they get.

1. On the **Notes** tab, **Bring notes in…** takes one or several of those files.
2. The window lists them: frame, who, what. Click one to go to its frame and see the reviewer's drawing over the picture they saw.
3. Each note with a time is also a bookmark on the time slider, in the color of what it asks for (red problem, amber change, green keep, blue idea).
4. Tick **Done** or write an answer, then **Write replies**. Send each reviewer their `.reply.json`: they drop it on their page
   (or press **···** there and choose **Open a feedback file**).

**Remove all notes** takes out the bookmarks it made, and none of yours.

## Good to know

- Everything is in a `review` folder beside your scene.
- Pictures have the shape of your render settings, without the heads-up display. Ranges are at most 960 pixels wide and frames 1920.
- A range has at most 300 pictures: a longer one gives every 2nd or 3rd frame, and the notes still land on the right one.
- Sound isn't in the page.
- Bookmarks need Maya's own plug-in timeSliderBookmark. When it's off, the list works without it and says so.
- Drawings show in the window, not in the 3D view.

**Checked:** every call against a stand-in that has only the commands and flags of
[Autodesk's command reference](https://help.autodesk.com/cloudhelp/2025/ENU/Maya-Tech-Docs/CommandsPython/playblast.html); the window with PySide2 and PySide6; the
pages it makes opened from disk in WebKit. The bookmark's node and attribute names are from
[Autodesk's forum](https://forums.autodesk.com/t5/maya-programming-forum/timeslider-marker-scripting/td-p/10836230), because the reference doesn't list them. **Not
checked:** anything in Maya itself, on Windows or on a Mac, and how a bookmark one frame long looks.
