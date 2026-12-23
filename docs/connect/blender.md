# Blender

An add-on with one tab in the 3D view's sidebar. It makes a review page from your scene, and puts the notes that come back on your
timeline, on your camera view and on your model. It works in Blender 4.0 and newer, saves files on your computer and nothing else:
no account, no upload, no Node.

## Install

1. [Download the add-on](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-blender.zip). Don't unzip it.
2. In Blender, **Edit > Preferences > Add-ons**, the arrow at the top right, **Install from Disk**, and pick the zip. In Blender 4.0
   and 4.1 the button is **Install**, and you tick the add-on afterwards.
3. In the 3D view press **N** and open the **Review** tab.

## Send something to review

Choose what you have:

- **Pictures.** **Take a picture** keeps what you see, through the scene's camera or from where you stand. **Last render** keeps what
  you rendered with F12. **Files** adds pictures you already have, `.exr` too.
- **Clip.** **Take a playblast** keeps the scene's frame range (or the preview range, when that is on) as the view shows it. Esc stops
  it. **Rendered frames** takes an animation you already rendered: select its numbered pictures.
- **Model.** Select objects and **Add the selected objects**. The reviewer turns them and pins notes on the surface.

Then change your scene and take the next version. The list holds them all: double-click a name to change it, move them with the arrows.
The first one is Today, the others are what you propose.

**Make the page** writes one HTML file and opens it in your browser. Send that file any way you like. On the page the versions play
side by side, frame for frame, and your timeline markers are its key moments.

## Bring the notes back

Reviewers press **Send feedback** and send you the `.feedback.json` file they get. **Open feedback** takes one or several.

- **On the timeline:** each note with a time is a marker, like `Sam: too slow (b#2)`. A note on a stretch is two, the second `ends`.
- **On the camera view:** what they drew, at its frame, in the color of what it asks for (red problem, amber change, green keep, blue idea),
  with their words beside it. It is a Grease Pencil object with a layer for each person, tied to the camera, and it never renders.
- **On the model:** a spot on the surface where they put it, tied to the object, so it stays there when the object moves.
- **In the list:** click a note to go to its frame and its camera, view or side of the model.

Each version is its own take, so choose whose notes to see above the list. Tick **Done** when you dealt with a note (it leaves the scene)
or write an answer, then **Write replies**: one `.reply.json` for each reviewer, in `review/replies`. They drop it on their page
(or press **···** there and choose **Open a feedback file**) and see your answer under each note. Open the files again, or with one more reviewer's: your ticks and answers stay.

**Remove all notes** takes out what the add-on made, and nothing of yours.

## Good to know

- Everything is saved in a `review` folder beside your `.blend` (another one under **Settings**). While the file isn't saved yet, it
  goes to Blender's own user folder.
- A clip has at most 300 pictures. A longer one gets every 2nd or 3rd frame, and the notes still land on the right one.
- Clips are 960 pixels wide unless you change it under **Settings**. A 10 second clip adds a few MB to the page.
- A model goes as it is posed now, with its modifiers, colors and color pictures. Its animation doesn't: send a clip for that. The page draws no
  roughness, normal maps or lights.
- A picture from a non-square pixel aspect shows with square pixels.
- Drawings need the file the page saves. One that was merged or kept in a database holds only where a drawing was: you get a pin there,
  and Blender says so.
- Feedback from a page this `.blend` didn't make also opens. Its times count from the scene's first frame.
- Drawings are Grease Pencil and not annotations, because Blender 4.3 and newer can't make annotation strokes from an add-on.
- If **Add the selected objects** says numpy is missing (Blender from Ubuntu's own packages), install `python3-numpy`.

**Checked:** in Blender 4.0.2 with a window and without, and in 4.2.23, 4.5.18 and 5.3.1 without a window: taking pictures, playblasts,
renders and models, the page, and the notes back on the exact spot (drawings compared with what the camera sees, to within half a
percent of the picture), with cameras that cut, zoom and shift. Pages were opened from disk in WebKit, drawn on, and the file they saved opened in
Blender. The package passes Blender's own extension checker and installs in all four. **Not checked:** the panel on screen in 4.2 and newer, Windows,
macOS, reviewers on a phone.
