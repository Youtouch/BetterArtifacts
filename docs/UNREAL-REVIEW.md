# Review anything inside Unreal

Click anything in the editor and press **Review**: a model, an animation, a material, an effect, a sound, a texture, an interface
screen, a Blueprint, a data table, an asset of a class that only your project has, the open level, or the running game. You look at the
real thing, in the editor: from several cameras and frame by frame where it moves, with its values to try, earlier versions beside it, and
notes on the picture. Then it goes to a colleague who approves it or asks for changes, or you look at it together, each at your own desk.

**[Try it in your browser](https://youtouch.github.io/BetterArtifacts/unreal/)**, with a stand-in for Unreal.

> **How far it has been tried.** In a real Unreal 5.8.4 for Linux, on a machine without a graphics card, where Unreal draws in
> software: stepping effects, animations, models, sequences and interface screens by the frame, with pictures of one moment that are the same to the last pixel;
> finding and trying values, writing them as one undo step, handing over; one asset of each of the 148 classes that Unreal and its own plugins bring along; a studio's [own additions](UNREAL-EXTEND.md); the window opens in the editor and its page answers; and a server
> with two players that all stand still and move on by one frame together; gameplay values that are moved while they play, which all three have at once.
> By pressing the buttons of the page, as people do: a review that one person hands over and another approves; four assets handed over at once and answered one after the other;
> an approval that waits for a failed build; a shot caught from the running game; a project in Git, with an earlier version beside today's and the review submitted from the window; a text with edits that go into its file; and a live review on one machine, between two editors and with somebody who has only a browser; and a review beside a colleague in the same Multi-User session. Most of it also ran in Unreal 5.9. **Not tried yet:** a graphics card, with Lumen, Nanite and ray tracing;
> playing and recording a sound; Windows and Mac; a real Perforce server, which is asked as its published command reference says; a live review from one computer to another. Those are only tested against stand-ins, on Windows and on a Mac too. If you try it, press **Check this Unreal** at the bottom of the window. It tries everything the window
> needs, takes about a minute, and writes `ReviewKit/unreal-check.txt`, which names nothing of your project.
> [An issue](https://github.com/Youtouch/BetterArtifacts/issues) with that text helps a lot.

## Put it in a project

1. Download `betterartifacts-unreal-python-X.Y.Z.zip` from the [releases](https://github.com/Youtouch/BetterArtifacts/releases) and unzip it into the project's `Plugins` folder.
2. Restart the editor. It turns on the plugins it uses: Python Editor Script Plugin, Web Browser, Editor Scripting Utilities, Niagara and Sequencer Scripting.

There is nothing to compile, no server and no account. With the folder in source control, everyone has it after their next
sync. Made for Unreal 5.8. It works from 5.6 on: a review by two people went through in a real 5.6, 5.7, 5.8 and 5.9. Before 5.8 Unreal can't say what an effect's values are today.

## Review anything

Three ways lead to the same review:

- **Review** in the toolbar opens the window with what is selected, in the Content Browser or in the level. What you picked last counts. With nothing selected it is the level that is open.
- Right click anything in the Content Browser or in the level and choose **Review This**.
- **Play and catch a moment**, in the window, reviews the [running game](#review-the-running-game).

What you get depends on what it is:

| You pick | You see |
| --- | --- |
| [An animation, a model, a material](#review-an-animation-a-model-or-a-material) | It stands in the level, stepped by its frames or turning |
| [An effect, a level sequence](#review-an-effect-or-a-level-sequence) | It plays in the level, stepped by the game's frames |
| [A sound, a texture](#review-a-sound-or-a-texture) | Its waveform with loudness, or the picture to zoom into |
| [An interface screen](#review-an-interface-screen) | Drawn on several sizes of screen, with its animations |
| A Blueprint | What it shows in the level: a model or an effect. [Its graphs](#its-graphs) and [its values](#change-gameplay-values-while-you-play) too |
| [A data asset, a data table](#change-gameplay-values-while-you-play) | Its values, which the running game follows at once |
| [Any other asset](#review-anything-else), also of a class that only your project has | Its values, and its small picture where Unreal keeps one |
| [Nothing](#review-the-level) | The level that is open, through its cameras |
| [A text, a page that an agent made](#review-a-page-an-agent-made-or-a-text) | The text to strike and rewrite, or the page as it is |

Whatever it is, these work the same way:

- **View from** changes the camera. What stands in the level has four placed around it, and the level's own cameras wait under **Set up**.
- **← →** step one frame of what moves, and turn what doesn't.
- **Fly around it** in the viewport as you always do. You stay where you flew while you step on, and a press on the camera takes you back to it.
- **Tweak** has its values. What you try is never in the project until you press [Apply](#take-it-from-there).
- When you stop, a picture of that moment arrives in the window, to pin a note on or draw on.
- **As in the game** in the bar changes how the viewport shows it: **Overdraw**, **Shader complexity**, **Wireframe** or **Unlit**, which are Unreal's own views. The pictures go with it, so a note can
  say *here it is drawn over itself nine times*. It works for models, materials, animations and levels too. What you hand over, keep or save as a web page is always as the game shows it, and your viewport has its own view back when the review closes.
- **Compare**, then **See it here too**, puts it in another place of the level as well, in the light there. Fly the viewport into the tunnel, out into the sun or under the street lamp, and press it: it stands three meters in front of you, or further away if it is large.
  The page has one more camera for that place, which looks at it from the same side as the one you had, on the same frame and with the same values. Go from one to the other beside **View from**, where **All** has the places side by side.
  A note belongs to the place it was made in, and a colleague gets the places with the review. Up to five more at a time; **Set up** takes one out. It works for models, animations and materials too, and nothing of it is saved in the level.
- **Compare**, then **In even light**, puts it in a closed room far below the level, where sun, sky and exposure are the same on every computer, whatever level is open. There are three: *Clear sky*, *Cloudy* and *Overcast*. The lit side is
  as bright in each, and the shadow side is darker the clearer the sky is. What it reflects is the sky of Unreal's own asset viewer. So you judge a model's or a material's own colors and not the level's light. **All** has them side by side. Nothing of it is saved in the level.
- **Compare** also has [a kept look, an earlier version and a reference](#before-and-after) to put beside it, and [what changed, in words](#what-changed-in-words).
- **Hand over** gives it to [someone who looks later](#hand-it-to-someone-who-looks-later), and **Review together** is for [looking at it at once](#look-at-it-together).

## Review an animation, a model or a material

Click one in the Content Browser, or a character or prop in the level, and press **Review**. It stands in the level in front
of you, in the level's own light, as a copy that is never saved. If you picked one that stands in the level, the copy takes
its place, size and materials, and the original is out of sight until you close the review.

- **An animation** (a sequence, montage or composite) is on the character Unreal previews it with. The arrow keys step one of the frames it was made with.
  What it sets off by its **notifies** comes along: a Niagara effect stands on its bone or socket, as old as it is on that frame, going back too, and every notify is a mark on the timeline that `Shift` with `,` and `.` jumps to. While it
  plays you hear its sounds; `M` mutes them. Under **Tweak**, *When it comes* moves an effect or a sound to another frame, and **Apply** moves the notify. In a montage you also see what the animations inside it set off, and you move those in the animation they belong to.
  What a Blueprint of yours does on a notify, and effects of the older Cascade kind, are marks only.
- **A model** (a static or skeletal mesh, or a Blueprint with one) turns ten degrees with each step. The page says how many vertices, levels of detail and materials it has. **Tweak** has the level of detail, which is only for looking.
- **A material** is on a ball, a box and a flat sheet. **Tweak** has its number and color parameters, first the ones this instance changes itself. **Apply** writes them into a material instance. For a material that isn't an instance, it lists them for you.

**Select two or more of a kind** in the Content Browser (up to six animations, models, materials or effects) and they are
versions of one review, side by side: the tabs or the number keys go from one to the next on the same frame and camera, so a
difference shows. Each has its own values, and **Apply** writes into the asset of your pick.

### How a model is made

- **Texture layout**, beside the cameras of a static mesh, shows how each of its parts lies in its texture, and how dense the texture is there, like *10.2 px/cm*. Where parts lie over each other it is brighter. **By density** colors a part green where it has as much
  as most, blue where it has less and red where it has more. Press a part's name to hide it, or to go to the texture that it lies on, if that is another one. Notes and drawing work as on any picture, and a colleague has the layout that you meant, without Unreal too.
- Your studio can say [how dense it should be](UNREAL-STUDIO.md#one-settings-file-for-everybody): `"limits": { "density": [5, 12] }`. Outside of that the review says which part it is before somebody approves it.
- **As in the game** in the bar has more ways for what has a surface: **Form only** is gray with its normal maps, **Surface by part** has its color, roughness, metal and normals beside each other, and **Collision for shots** and **Collision for characters** show what
  Unreal tests against.
- The density counts the largest texture of a part's material, on the first level of detail, at the size the model was made. What a material does to the places by itself, like repeating them ten times, isn't in it. A mesh with Nanite gives the triangles of its fallback.
  Characters and models above 400,000 triangles have no such view.

## Review an effect or a level sequence

Click a Niagara system, a Blueprint that has one, or an effect in the level, and press **Review**. The effect
plays by itself in the level, as a copy that is never saved. That way a bullet trail, which lives for a few frames, can be looked at for as long as you like.

- **← →** step one game frame. The viewport shows the real effect at that frame. Going back shows the very sparks that were
  there: the window remembers each frame as it goes by, since most effects roll their dice anew each time they start.
- **View from** changes the camera on the same frame. Cameras in the level are used; without any, four are placed for you.
- **Tweak** has the effect's own values. A slider changes the effect at once.
- **312 particles** in the bar is what this frame costs, and it changes as you step. Press it for each emitter: how many there are now, how many at most, and a button to the frame
  that has the most. **Play it through** counts the frames you haven't been on. Try other values, and both counts stand there, one under the other. Your studio can set [how many there may be](UNREAL-STUDIO.md#one-settings-file-for-everybody).
- **As in the game** in the bar also has **As on Low**, **Medium**, **High** and **Epic**: what players have whose effects quality is set to that. An effect can leave emitters or particles out there, and here you see whether the shot still
  reads without them, on the same frame. The table of the cost has the other qualities you looked at beside yours. Your editor's own quality comes back with *As in the game*, with everything that goes out to others, and when the review closes;
  until then it holds for every effect in your viewports. A project that gives its platforms settings of their own has those on the device, and not here.

A new value starts the effect again, so its sparks fall in other places then. On a colleague's computer they do too, and
a note there brings along the picture it was made on. For the same sparks everywhere, tick **Determinism** in the emitter's
properties in Niagara.

A new effect, or one you just synced, may need a moment: Unreal has to compile it first, and for some it only does that once their own editor was open. The window opens it for you and closes it again.

A level sequence works the same way, with its own frames.

## Review a sound or a texture

These are not in the level, so the page has the sound or the picture itself.

- **A sound wave** is a waveform to play, loop and mark, with its length, loudness and peak. **Volume** and **Pitch** start where the asset has them, and **Apply** writes them.
- **A Sound Cue or a MetaSound** has no recording of its own. Unreal plays it once, you hear it, and the window records what comes out. **Tweak** also has the inputs of a MetaSound that are numbers or switches. When you change one, it is played and recorded again with that value. One without an end is recorded for 30 seconds, or as long as you say under **Set up**.
- **A texture** is the picture that was brought in, to zoom into, with its size and compression.

Select two to six sounds, or textures, to compare them. **Match loudness** plays every sound as loud as the quietest, so the louder one doesn't win by being
louder. More than six textures come on one sheet: keep, maybe or no on each, and their asset paths come back with the feedback.
When someone brings in and saves a new version of what you are looking at, the page takes it by itself.

## Review an interface screen

Click a Widget Blueprint and press **Review**. Unreal draws it the way its designer shows it, on several sizes of screen.

- **View from** has the sizes: Full HD, ultrawide and a handheld, with a tablet, a phone and an old 4:3 screen waiting under **Set up**, where you can add your own. Each is laid out with your project's own DPI scale rule.
- **Tweak** has the texts, progress bars and variables of the screen. Try the longest translation, an empty bar or a boss with a long name. Font sizes and colors wait under **Set up**.
- **Animation** under **Tweak** puts one of its animations on. **Play** gets every frame first, and the arrow keys step them one by one.
- **Behind it** puts something dark, gray or light behind the screen.

**Apply** writes bars, colors, sizes and variables into the Widget Blueprint. A text that is there to be translated is listed for you instead,
because writing it from here would cut it off from its translations.

What the game fills in while it runs isn't here: only what the screen does in Pre Construct. Select two to six screens to compare them.

## Change gameplay values while you play

Click a data asset, a data table or a Blueprint and press **Review it** (for a Blueprint that has something to look at too, **Review its values**). You find
its numbers, switches and colors under **Tweak**, with what their tooltips say. This also works while the game runs.

- **The game has them at once**, on the server and in every player's game, because it reads the same asset. Actors of a Blueprint that are in the game already change with it, except one that was given another value by hand.
- **A data table waits.** A game may hold on to one of its rows, so a table only changes between two games. The window says so: stop, play again, and the new values are there.
- **What the game copied for itself** when it began, or when something appeared, keeps the old value until the next one appears.
- **Versions** are sets of values: make one, play, make another. **New picture** takes a picture of the game as it is, for whoever looks at your review later.
- **Set up** has all the values it found, with a search. In a table with many rows the first twelve are on.
- **Several at once:** select a weapon's data asset, its table and the Blueprint that fires it, and have them in one review.
- **Together:** a colleague's Unreal gets the same values, so both of you play with them, each in a game of your own.

**Apply** writes the pick into the asset, the row or the Blueprint, as one undo step. Closing the review puts everything else back.

A choice from a list, like a weapon's fire mode, is picked from what the project has. Texts wait under **Set up**, turned off, because they are often names that other things go by.

Values inside a list have their place in it, counted from 0 as in the Details panel, and the ones of a map what they are called there, like *Damage Fire* for a gameplay tag. What was made
inside the asset, like the parts of an item that each have a class of their own, is there with its values too, and so is a struct that was made in the editor.
A Blueprint that comes from another one has the values of all of them, and of the components that they added; what you apply is this one's, and the parent stays as it is. Of a component that a Blueprint added you get all the numbers if your project made that kind of
component, and for Unreal's own (a camera arm, a light, a projectile's movement) the usual ones and whatever somebody set. In a data table a choice can be tuned when its rows are made
in C++, and offers what some row already has.

### Its graphs

The event graph, the functions and the macros of a Blueprint, a Widget Blueprint or an Animation Blueprint, and the graph of a material or a material function, are views of their own beside the picture (**View from** at the top). A large graph is cut into several, where nothing links
one part to the other. You see every node with its values and links, and the comments.

- **What is different** is marked: nodes and links that are new, changed or gone, the gone ones where they stood. The first time you look at a graph the window asks Perforce or Git what was submitted last. If you changed nothing since,
  it shows what that submit changed. Somebody who reviews a later round sees what is different since the round they answered. The button with the number of differences has them as a list, like *Base Damage: 34.0, was 28.0*, and a press
  on one goes to its node. Moving a node, or the way a wire takes, is no difference.
- **Note on a node**, and the note comes back with its name, like `[apply-damage-3f2a]`.
- **Work on it in Unreal** and go back to the view: it shows the graph as it is now, saved or not. What you hand over is the graph of that moment, so a colleague reads what you meant, whatever version their project has.
- It is there to read: nodes are changed in Unreal's own editor. Pins that Unreal hides stay hidden, as do the gray events in a new Blueprint that do nothing. Above 4,000 nodes or 40 views the rest is named and not drawn. Of a Custom
  expression you see how many lines its code has and that it changed, not the code.

### What changed, in words

**What changed** in the header lists what is different since the last submit, for an effect, a material, a model, a texture, a sound, an animation, a level sequence and nearly every other kind of asset: *Sparks, Spawn Rate: 120, was 90*.
You need no window of Unreal's for it, which has one for some kinds only, and a colleague in a browser reads the same list.

- The window asks Perforce or Git what was submitted last, and reads both files with Unreal. If you changed nothing since, it says what that submit changed. In a later round a reviewer also sees what is different since the round they answered.
- An effect comes with its emitters, its modules and the numbers in them, in the order of the stack, and with what was added, taken out or turned off.
- **What it can't tell:** points of a curve, keys of an animation and the triangles of a model are not listed one by one. It says that they changed, or how many there are. Of a texture it tells the settings, the size and the format; whether the picture itself changed
  you see beside the earlier one. Names are the ones in Unreal's file, so now and then one reads a little differently from the editor. What only Unreal needs is left out, and if something of that kind slips through, tell us.

A curve inside an asset (`Runtime Float Curve`) has a slider for each of its points, called by where it stands: *At 10*. The slopes that Unreal sets by itself follow, as they do in its curve editor.
Where a point has the *smart* slope, Unreal may draw it a little differently once somebody touches the curve there. In a data table the texts that people read are there too, turned off: an edit keeps
the key a text is translated by, so your translators see that it changed. The name of a sound or the address of an asset is not one of them. For a text without a key, the rows have to be made in C++.

Not here, and why:

- **Curves that are assets of their own, and curve tables.** Unreal's Python can read what a curve asset comes to at a time, and has no way to its points. The only way in is to import it from a file
  again, which would lose the slopes and can't be tried without a change in the project.
- **Texts of an asset that are there to be translated.** Unreal's Python can only set them without their key, which would cut the translations off.

A small compiled part could do the first two. It would have to be built for each version of Unreal and each system, and again by every studio with an engine of its own, while all of this window works
without building anything. So it isn't there.

## Review anything else

Nearly everything in the Content Browser can be reviewed, also an asset of a class that only your project has, one in a plugin, or a Blueprint that never stands in a level, like an ability. Where the window
has no way of its own to show it, you get what every asset has:

- its values, as [above](#change-gameplay-values-while-you-play), when it has any
- the small picture that the Content Browser shows, where Unreal keeps one in the asset's file, to draw and note on
- **Open it**, for its own editor in Unreal
- everything of the process: versions, a hand over, answers, what changed since, **Differences**, the checks and an approval

An old effect made with Cascade is one of these: it has its values and its small picture, and can't be stepped by the frame. Epic's *Cascade to Niagara Converter* plugin makes one of it that can.

An actor in the level that was written in C++ is reviewed as the model it shows. A studio can also [teach the window its own kinds of asset, values and rules](UNREAL-EXTEND.md).

### What has no review of its own

- **Lights, fog, cameras, decals, volumes, landscapes and sounds that stand in the level** are seen and noted on in [the level's review](#review-the-level). Their own settings can't be tried from there.
- **A level that isn't open.** Open it in Unreal, and **Review** takes it.
- **Materials for interfaces, decals, post processing, volumes and light functions** can't be shown on a ball. Look at them where they are used: the screen, or the level.
- **Textures with values brighter than white** can't be written as a picture. Review a material that uses them.
- **An animation without a character:** choose a **Preview Mesh** for it in Unreal, or put a character that plays it into the level.
- **While the game runs**, only values and the game itself. Stop it for anything else.
- **What isn't an asset:** C++ and project settings. Design docs and other texts [can be](#review-a-page-an-agent-made-or-a-text).

## Review the level

With nothing selected, **Review** takes the level that is open, as it is: look through its cameras, leave notes and drawings on what each one sees, and
share the pictures. **Set up** adds the view you have at the moment, or a value of an asset to try, like one your sky or fog reads.

## Review the running game

Play as you always do, alone or with a server and clients (the players and net mode are the ones set in Unreal's Play menu).

**Any moment of it:** a jump, a hit, a door that opens. Press **Play and catch a moment** and choose 1, 2 or 4 seconds. When the game runs, press **Catch it now**: you have three
seconds to go back into the game, then that stretch is caught frame by frame from every player's screen, and by two cameras that go along with the first player, from the side and the front.
Change the code, a data asset or anything else, and **Catch it again** puts the next one beside it as a version. While it is caught the game stands still
between two frames, so a longer stretch keeps you waiting: about four pictures for every frame.

**Something too short to press a button for**, like a shot with its trail: press **Play and catch the next shot** and fire once. The moment an effect appears, every game stops between two frames.
They move on together, 1/60 of a second at a time, while each player's view is photographed, and then the game goes on. The review shows the same instant on every player's screen and
from three cameras around the shot. To see another version, change a value and press **Shoot this version**. Your next shot is caught with it, beside the first.

**Network delay** runs on the real clock, which goes on while the pictures are taken. A delay that players notice can look
shorter in what was caught.

## Review a page an agent made, or a text

The first page of the window has two more ways in.

- **Review pages in this project** lists every page that an agent or a tool made in `ReviewKit/` or `reviews/`: pictures, clips, level maps, dialogue, tables, interfaces, whatever it is about. It opens in the window as it is. **Apply** writes the values of your pick whose `~path` is an asset, after you see the list.
- **Review a text** opens a design doc, a spec or a plan (`.md`, `.txt`, `.rst`, `.adoc`, `.org`). Start typing its name, then select words to comment on, strike or replace. **Apply** puts your edits into the file and touches nothing else in it. It stops when the file has changed since you opened it. After you sent feedback, the next time you open it shows what is new. See [Review a text](TEXT.md).

Both work with **Review together**: give your colleague the link, which opens in a web browser.

## Before and after

Everything that can stand beside your work is under **Compare**. Press **Keep this look**, and go on working. How it is now stays in the review as a version of its own: pictures of every frame
from every camera, or the file itself for a sound or a texture.

- **Save the asset** and the review shows the new one, with its new values. The tabs and the number keys go from one to the other, on the same frame and camera.
- **New picture** appears while the asset has changes that nobody saved, and shows those.
- **Keep** as many as you need, also with values you only tried. Rename them or throw them away under **Set up**.
- **Apply** can write the values of a kept one back. Anything else that changed since stays: for that, take the earlier file from source control.
- Kept looks go with the review when you hand it over, look at it together or save a web page.

### An earlier one from Perforce or Git

You don't have to have kept it. Press **Compare**, then **Earlier ones**: the window lists what was submitted of this asset, by whom, when and with which words. Press one, and it comes beside
today's as a version of its own, with its values and pictures of every frame from every camera. Now you see what a colleague changed since last week, or what to go back to.

The file in your project stays as it is and nothing is checked out: the earlier one is put into the project's `Saved` folder and opened from there. What the asset uses, like a material or a texture, is the one of today.
For everything with a file of its own: effects, animations, models, materials, interface screens, sounds and textures. Unreal has to be connected to your source control, and for Perforce the `p4` command has to be installed.

With Perforce streams you also get what was made in the stream that this one came from, like *#2, //Game/main*, and what the asset was called before: *#1, NS_OldTrail*. Git starts anew where a file got another name.

**Differences** beside each of them opens Unreal's own window with what is different between that one and today's: the nodes of a Blueprint or a material side by side, the rows of a table, the properties of the
rest. Whoever reviews has the button too, and it is what **Earlier ones** does for gameplay values and level sequences, where nothing can come beside today's. So a programmer who is asked about a Blueprint
sees which nodes changed, and writes what they think in the same review.

Not for shots from the game, which are pictures already.

### A reference: a concept, a photo or filmed footage

Press **Compare**, then **A reference**, and choose a picture or a clip, or take the texture that is selected in the Content Browser. It is a version like a kept look, the same from every camera: side by side (**S**), wiped
across (**W**) or one over the other (**L**), and with notes of its own.

- **A clip** goes along by the frame. For a muzzle flash filmed at the range, say where in the clip it begins, and frame 12 of your effect stands beside frame 12 of the real one.
- **Which files:** pictures, and the clips that the window's browser can read. That is `.webm` everywhere. Unreal's browser may not read an `.mp4`; then choose the frames of it as pictures, all at once.
- **How many:** as many frames as the review has, at its frames per second. A large picture is made 1,920 pixels wide.
- It goes with the review to a colleague, into a live review and into a saved web page, and nothing of it becomes an asset in your project.

## Hand it to someone who looks later

A lead rarely has time at the moment an effect is ready. Press **Share**, then **Hand it over**: write who should look, what
they should look at, and press the button. They find it under **Waiting for you** when they open **Review** in their own Unreal.

- **They see the real thing**, in their own viewport, from your cameras and with your values. For a shot from the game, the pictures come along.
- **Answer** gives them four choices: approve, approve with changes, ask for changes, or only send notes.
- **Note from here.** In a level, a level sequence or for an effect, walk to where you see it and press **Note from here**: that view becomes a picture to note on. The author gets your view with your answer, and **Show it in the level**
  under a note takes their viewport there and selects what the note is on. It finds what can be hit by a line trace, so nothing without collision.
- **One after the other.** Write `Kim, Lee > Sam`, and Sam is asked once Kim and Lee have approved it. Until then it isn't on Sam's list. When somebody asks for changes it is the author's turn, and the next round starts with the first ones again, or with whoever you write.
- **A note marked High holds the approval back.** Give a note a priority under **Label**. As long as one of yours is High, **Approve** can't be chosen, and the author is told of each High note that has no answer from them before
  they hand over the next round. Approve with changes stays possible.
- **The Content Browser shows it too**, while the review window is open: in its **Collections** are *Review_waits_for_you*, *Review_in_review*, *Review_changes_asked* and *Review_approved*, to filter by or to look through. They are local collections, so only you have them, and no asset changes.
- **You see where it stands** on the first page and over the review: *Waiting for Kim*, *Kim asks for changes*, *Approved by Kim*. The answer opens beside your own notes.
- **Hand it over again** after your changes and it is round 2. The reader sees each of their notes with what you answered to it, and the rounds before under **History**.
- **Changed since Kim approved it** appears when the asset, or anything it uses, was saved after the approval.
- **3 changed** in the bar lists what is not as it was in the round the reader answered: values with what they were, files that were saved again, and in a level every actor that is new, gone, moved, turned or shows
  another mesh, with **Show it** to go there, and what got more or less expensive: *1,240 particles on one frame, was 800*. After an approval it lists what changed since that.
  In a world that is loaded in parts, what isn't loaded counts too. Another setting of an actor that stands where it was, like a light's brightness, is seen in such a world alone, and up to 3,000 actors.

### Everything of one piece of work at once

Work is rarely one asset. Select several in the Content Browser and press **Hand over all 6**, or press **Hand over everything you
changed**: Perforce or Git is asked what you have open and did not submit yet, and you tick what should go.

- **Each stays a review of its own**, with its own rounds, because one of six can be wrong. Together they are one line in the lists, with how many are approved.
- **The reader goes from one to the next**: the bar says *2 of 6*, with arrows, and after an answer the next one that waits is one press away. **The same answer for the others** is there for what doesn't need a look, and it says so.
- **One submit, one line**: the reviews go into source control together, and **Line for the changelist** says `Harbour props: 6 assets, 5 approved, 1 to change`, with a line for each under it.

A Blueprint with something to see is reviewed for that, and one without for its values. Code, maps and actors that a level keeps in files of their own are
counted and left out: open the level and review it as one.

### How it travels

It travels the way your project does. The review is a few small files in `ReviewKit/team`, and nothing else has to be set up:

| Your project is in | What happens |
| --- | --- |
| Perforce or Subversion | **Hand it over** submits the review's own new files, if you leave the box ticked, and nothing else of yours. **Get the latest reviews** on the first page fetches that folder only |
| Git | They are committed. Push and pull as you always do |
| Another source control, or none | They are in the project's folder, and reach the others with it |
| Anything, and you rather keep reviews out of it | Put `{ "team": "//server/reviews" }` in `ReviewKit/settings.json`, with a folder everyone can reach. Submit that one file, and the whole team uses the folder |

**It doesn't have to be submitted.** For an asset that is saved and not submitted yet, **Send the asset itself along** is ticked, up to 20 MB: its file goes with the review, and your colleague
opens it live, steps through it and moves its values, before anything of yours is in the project. Theirs stays as it is, because Unreal opens the one that came along from the project's `Saved` folder,
beside it. An approval then stands for the very file you have. What the asset uses comes from their project, so when you changed one of those too, the window says which. A level can't go along like this: that one has its pictures.

**It doesn't even have to be saved.** The window says what the others would not have, and then **Send pictures along** is
ticked: every frame from every camera goes with the review. Your colleague sees those pictures as *Round 1*, also when the asset isn't in
their project at all, and can approve them. The line for the changelist says when it was approved from pictures of unsaved work. When the reader's project has another version than yours, it says so on their side. In another level than the one
you used, it stands in front of the reader, with its cameras around it.

Every file is written once and never changed, so nothing has to be checked out and two people can answer at the same moment.

**Set it up once for the whole studio:** who reviews which folder, a checklist, limits, your tracker, a line to your chat. See
[For a studio](UNREAL-STUDIO.md). For kinds of asset, values and rules that only your project has, see [Make it your studio's](UNREAL-EXTEND.md).

**Someone without Unreal** gets the web page (**Share**, **Save a web page**). When they press Send there, they get a small file to send
back. **Share**, **Bring in feedback** finds it in your Downloads or in `ReviewKit` and puts it beside the other answers.

## Look at it together

1. Press **Share**, **Review together**, then **Make a code**.
2. Send your colleague the code or the link, in any chat.
   - **With Unreal:** they open **Review**, paste the code under **Join a colleague's review**, and press **Join**.
   - **Without Unreal:** they open the link in a web browser and type their name. There is nothing to install.

You are both on the same frame, camera and values, and see each other's notes, drawings and pointer as they happen. Who made
the code presents: the others follow, look around on their own when they untick **Follow**, or press **Present instead**. **Change values together**
in the same place starts one version that all of you change: every slider moves on every page, in each viewport, and in each game that runs with gameplay values. Each of you keeps it afterwards. The
code works for up to eight people until you leave the review.

- **Same effect on both computers:** it plays in your colleague's own viewport too.
- **Another version, or not saved yet:** your colleague sees pictures from your Unreal, so you never talk about two different effects. When their copy becomes the same, it moves to their viewport by itself.
- **In a browser:** the pictures come from your Unreal, one for each frame you stop on. **Get every frame** fetches them all, so that the effect also plays there. Your viewport steps through the frames while it does.
- **A shot from the game:** its pictures are copied over, and so is each new shot.
- **Send** on your colleague's side also puts their feedback into your project. **Apply** stays with you.

You connect directly, over the studio's network or its VPN, with no server to set up and no account. Your Unreal itself hands out the page behind the link. Nothing listens
before you make a code. Windows may ask once whether Unreal may be reached: allow it for private networks. An editor in the
background answers slowly, because Unreal slows itself down there.

## Take it from there

- **Apply** lists what changes, checks the files out, and is one undo step. Nothing is saved until you save. If someone else has a file checked out, it stops and says who.
- **Share**, **Save a web page** writes one page with every frame from every camera, for people without Unreal. What colleagues said in earlier rounds isn't in it.
- **Send** asks who it is for: a colleague, who gets it handed over, or nobody yet, which writes it into the project's `ReviewKit` folder, where an agent can read it too.
- **‹ Reviews** goes back to all your reviews. Notes are kept.

**An effect's own values** (its User Parameters) need one plugin more: turn on **Niagara Toolsets** under Edit > Plugins. It
comes with Unreal 5.8 and Epic calls it experimental. With it Apply writes them too and reads them back to be sure. Without
it, Apply lists them for you to type in. Values that live in other assets need no plugin: add one under **Set up**, like
`/Game/Weapons/DA_Trail.Speed`.

## What it does to your project

Nothing until Apply. What is under review and its cameras are temporary, and a material is tried on a copy in memory. A value tried in another asset is set without marking
the asset changed, and put back when the review closes. The running game gets its own clock settings back after a shot,
and you can stop it at any moment, also halfway through one.

**With Unreal's Multi-User Editing,** the others in your session see nothing of a review: not the effect, not its cameras, not a value you only try.
What you apply reaches them when you save the asset, as with any change to an asset there. Tried with two real editors in one session.

Reviews are kept in `Saved/ReviewKit`. Nothing leaves your computer, unless you hand a review over, or make a code and someone joins with it.

## If something doesn't work

| What you see | What to do |
| --- | --- |
| No Review button | Turn on **BetterArtifacts** under Edit > Plugins and restart |
| "needs Unreal's Web Browser plugin" | Turn on **Web Browser** under Edit > Plugins and restart |
| "Unreal took no picture" | Keep a level viewport open, and don't minimize the editor |
| The review closed when you opened another level | An effect is reviewed in the level it stands in. Open the review again from the list |
| Only one player's screen in a caught shot | Turn on **Run Under One Process** in Unreal's Play settings: games in other processes can't be held. The window says so when you press Catch |
| An animation has no character | Open it in Unreal and choose a **Preview Mesh**. A character in the level that plays it works too |
| A material "is not made for surfaces" | UI, decal and post process materials can't be shown on a ball. Review them where they are used |
| "Unreal puts nothing in the level while the game runs" | Stop the game first. Values can be reviewed while it runs, anything else can't |
| A value changes nothing in the game | The game read it once, when it started or when the thing appeared. Let it appear again, or play again |
| The effect has no values | Give it User Parameters, or add a value of another asset under Set up |
| "Nobody answered" when joining, or the link doesn't open | Be on the same network or VPN, keep the review open on the first computer, and let its firewall allow Unreal Editor on TCP ports 41780 to 41799. With a VPN, try the other addresses offered under the link |
| Anything else | Press **Check this Unreal** at the bottom of the window's first page. The Output Log also has lines that start with `Review` |

In Python: `import review_window; review_window.open_window()`, `open_review()` for what is selected, `catch_shot()` for the
running game, `close_review()`.
