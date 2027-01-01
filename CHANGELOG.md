# Changes

All notable changes to BetterArtifacts. Versions follow [Semantic Versioning](https://semver.org/): the version
is the kit's (`kit/review-kit.js`), and `package.json`, the Unity package, the Godot add-on and the Unreal plugin
follow it. Before 1.0.0, a minor version can change how pages look and behave; the files that go between agent and page are versioned on their
own, by the [Review Format](spec/CHANGELOG.md), and stay compatible across all 1.x.

## 0.45.0 (2027-01-01)

**Review anything inside Unreal**, for Unreal 5.6 and later and made for 5.8 and 5.9. Click something in the editor and press **Review**: a model, an
animation, a material, an effect, a sound, a texture, an interface screen, a Blueprint, a data table, an asset of a class that only your project has, the
open level, or the running game. Look at it from several cameras and frame by frame, change its values live, compare versions, note on the
picture, hand it to colleagues and get it approved, or look at it in a live review with others, with or without Unreal. Nothing is compiled.
[The guide](docs/UNREAL-REVIEW.md), with [what has no review of its own](docs/UNREAL-REVIEW.md#what-has-no-review-of-its-own), [for a studio](docs/UNREAL-STUDIO.md),
[try it in a browser](https://youtouch.github.io/BetterArtifacts/unreal/).

It ran in a real Unreal 5.8.4 and 5.9 for Linux that drew in software. It has not run on a graphics card, with a real Unreal on Windows or a Mac,
with a real Perforce server, a build system or a sound device, or between two computers. **Check this Unreal** at the bottom of the window tries
it on yours in about a minute.

### Added
- **What a build or a test says stands in the review**, in Unreal: a build machine writes *passed*, *failed* or *running* for the files it tried, with a link to the run. A folder can wait for it (`"results"` in `ReviewKit/settings.json`): nobody can approve while it failed, and `gate.py` wants it to have passed for the file as it is. See [the studio's guide](docs/UNREAL-STUDIO.md#what-a-build-or-a-test-says).
- **A studio can extend the review window from its own project**, with a small Python file: its own kinds of asset, something only it can show, values from elsewhere, checks, who is asked, what an approval still needs, and what else happens. An update leaves it alone, and a mistake in one never stops the window. See [Make the review window your studio's](docs/UNREAL-EXTEND.md).
- **Any asset can be reviewed**, in Unreal: one of a class that only the project has, a physical material, a curve, an ability. It has its values, its small picture, notes, versions, checks and an approval, and **Open it** for its own editor. Values in maps, by gameplay tags too, and in objects that were made inside an asset are found, and what is in a plugin or written in C++ counts like the rest.
- Values that a Blueprint has from the ones it comes from, in Unreal, with the components that those added, a struct that was made in the editor, and a character without a model yet. What you apply stays this Blueprint's own.
- **Send the asset itself along**, in Unreal: work that is saved and not submitted yet goes with the review, so a colleague sees it live, steps through it and approves it before it is in the project. Theirs stays as it is.
- **Differences**, in Unreal: from a review, Unreal's own window with what changed between an earlier version in Perforce or Git and today's, for Blueprints, materials, tables and everything else that Unreal can
  compare. For the author and for whoever reviews.
- **Nothing goes in without an approval**, in Unreal, for the folders where a studio wants it (`"approval": "must"` in `ReviewKit/settings.json`): Unreal says it when somebody submits from the editor, and
  `gate.py` answers a computer, a build machine or Epic's Submit Tool. An approval is for the file as it was looked at, so one that was saved again needs another.
- **A Perforce server can refuse a submit without an approval by itself**: `trigger.py` is the question of `gate.py` for a trigger of the server, and needs no workspace. Nobody brings their own rule or approval along with the work, and an answer that its author submitted doesn't count. See [the studio's guide](docs/UNREAL-STUDIO.md#on-the-perforce-server-so-that-nobody-gets-around-it). Not tried on a real server yet.
- **Review This** in the right click menu of every asset and of whatever stands in the level, in Unreal. Of the level and the Content Browser, which both keep their selection, the one that you picked in last counts, and what has no review of its own says so.
- **What an effect costs**, in Unreal: how many particles it has on the frame you are on, by emitter, and on which frame there are the most, for today's values and the ones you try. A studio can set how many there may be: the limit `particles`, for a folder. The next round says what got more or less expensive since the last, for models, textures and materials too.
- **Overdraw, shader complexity, wireframe and unlit**, in Unreal: one press in a review, and the viewport and its pictures show it that way, to step through and to note on. What others get stays as the game shows it.
- **What an animation sets off**, in Unreal: its effects stand on the hand or the foot on every frame, going back too, its sounds are heard while it plays, and every notify is a mark on the timeline. An effect or a sound can come on
  another frame, tried in the review and then put into the animation.
- **As on Low, Medium, High or Epic**, in Unreal: an effect as players with that effects quality have it, on the same frame, and its particles beside the ones you have.
- **See it here too**, in Unreal: an effect, a model, an animation or a material stands in several places of the level, in the light of each. One press where you are in the viewport, and the review has it there too, on the same frame and from the same side, to compare and to note on.
- **The Content Browser shows what is in review**, in Unreal: collections that only you have, with what waits for you, what is in review, what needs changes and what is approved.
- **The graphs of a Blueprint or a material in its review**, in Unreal: event graphs, functions, macros and a material's expressions are views of the page, with their nodes, values and links. What is different since the last submit, or since the round that a reviewer
  answered, is marked on the nodes and comes as a list. A note on a node comes back with its name, and a reviewer needs neither the Blueprint nor Unreal to read along.
- **What changed, in words**, in Unreal: a press lists what is different in an effect, a material, a model, a texture, a sound, an animation or a level sequence since the last submit, like *Spawn Rate: 120, was 90*. Reviewers get the same list with a hand over, without Unreal.
- **How a model is made, in its review**, in Unreal: its layout in the texture is a view of its own, by part or by how dense the texture is on it, in px/cm, which a studio can set limits for. Its form without textures, its surface by part and its collision are one press away.
- **In even light**, in Unreal: a model or a material under a clear, a cloudy and an overcast sky that are the same on every computer, in any level.
- **A reference beside the work**, in Unreal: a concept, a photo, filmed footage or a texture of the project as a version of the review, on the same frame, to put side by side, wipe across or lay over. **Compare** in the bar has all that can stand beside it: a kept look, an earlier one, a reference, another place.
- **Limits for more kinds of asset**, in Unreal: `instructions` and `samplers` of a material, which its review says too, `memory` of a texture in MB, and `vertices` and `materials` of a character.
- **Earlier ones**, in Unreal: what Perforce or Git has of an asset, with what was made of it in the Perforce stream it came from or under another name, and any of them beside today's as a version, on the same frame and camera. Nothing is checked out, and the file in the project stays as it is.
- A note from a colleague brings the picture it was made on, in Unreal: sparks that fall in other places on the author's computer, or a value that was changed since, no longer make it hard to see what was
  meant. On every review page, a colleague's note shows the pictures they attached to it; those were kept in the file and not shown.
- **A whole game was packaged** in a real Unreal 5.8.4 with the plugin in its project, and started. Two small texts of the plugin were in it, and [one line in the `.uproject`](docs/UNREAL-STUDIO.md#keep-it-out-of-your-game-altogether) keeps those out too.
- Notes that know their spot in the level, in Unreal: **Note from here** makes a picture of where you stand to note on, and **Show it in the level** takes whoever reads the note there and selects what it is on.
- `ReviewKit.host.place`: a program that shows a review page can offer something of its own under each note that has a place on the picture.
- A studio's own tracker hears when a review is handed over, answered or closed in Unreal (`events` in `ReviewKit/settings.json`), so its automation can move the task once everything for it is approved.
- Approval in steps, in Unreal: `Kim, Lee > Sam` asks Sam once Kim and Lee have approved it, like a lead first and then the art director. A studio can set it for each folder.
- The overview for producers says how long each approval took, in how many rounds, and how that is on the whole.
- A note marked High holds the approval back in Unreal: **Approve** can't be chosen while one of yours is High, the lists say how many there are, and the author hears of the ones without an answer before the next round.
- What changed since you last looked, in Unreal: round 2 lists the values that are others now, with what they were, the files that were saved again, and in a level every actor that is new, gone, moved,
  turned or shows another mesh, with a button to go there. After an approval it lists what changed since that. Worlds that are loaded in parts too, from Unreal's own list of them.
- Hand over everything of a changelist at once, in Unreal: what is selected, or all that Perforce or Git says you have open. Each asset keeps a review of its own; the reader goes from one to the
  next, and the author gets one line for the changelist with how many are approved.
- A live review between two Unreal editors goes over TLS 1.3 now, with the OpenSSL in Unreal's Python and a certificate made for that one review, instead of an encryption of our own. A studio can name its
  own certificates (`certificate` in `ReviewKit/settings.json`), and colleagues who join from a browser are on `https://`. Both sides need this version.
- Who really approved: **Line for the changelist** and the overview say who submitted each answer, asked from Perforce or Git and not read from the answer. It says when that is the author's own account, when
  the file was changed later, and that a name in Git without a signature is only a name.
- Gameplay values in Unreal: the points of a curve inside an asset (`Runtime Float Curve`), live in the running game, and the texts in a data table that people read, which keep the key they are translated by.
- The review window in Unreal follows the editor's language: French, Spanish, German, Portuguese, Japanese and Simplified Chinese. A machine translated it, the window says so, and a button goes back to English.
- Review effects inside Unreal: a Review button opens a window beside the viewport. Step the real effect one frame at a time, change the camera and its values, or catch
  the next shot from the running game and see the same instant on every player's screen, with a server and clients or alone. Python only. Tried in a real Unreal 5.8.4 for Linux that drew in software, not on a graphics card or on Windows yet.
  See docs/UNREAL-REVIEW.md, and try it in a browser at /unreal/.
- Hand a review over inside Unreal to someone who looks later: they find it under **Waiting for you**, see it in their own viewport from your cameras, and approve it or ask for
  changes. Rounds, answers to each note, and *Changed since Kim approved it*. It travels with the project's files (Perforce, Git, others) or through a shared folder, with no server.
- The first page of the window in Unreal lists the reviews that were handed over: whose turn it is and for how many days, a search, and approved ones that changed since.
  **Save an overview** makes one web page of it for producers, and so does a build machine, without Unreal.
- One settings file for a whole studio (`ReviewKit/settings.json`): who reviews a folder, its checklist, limits, values and screen sizes, the tracker, a line to Slack, Teams or Discord when a
  review is handed over or answered, and switches that turn live reviews or web pages off. Reviews also show what Unreal's own Data Validation says about the asset. See docs/UNREAL-STUDIO.md.
- The review window's process no longer knows Unreal: it asks an engine through one [contract](docs/ENGINE-CONTRACT.md), Unreal's side answers it, and a test says what an add-on for another
  engine is still missing. A tiny example engine shows all of it. There is no window for Unity or Godot yet.
- Change gameplay values while you play, in Unreal: a data asset, a data table or what a Blueprint starts with, its values found by themselves, live in every player's game and on the server,
  as versions, then into the project as one undo step. Numbers, switches, colors, choices from a list and texts. Also inside lists, in the components a Blueprint added, and choices in a data table. A real Godot editor keeps to the same contract for its resources. Try it at /unreal/ with the soldier's movement.
- The review window in Unreal stays light however big the project and the team are: reviews on a shared drive are read beside the editor and never by it, so a slow server or one that is away
  can't hold the editor up; clicking assets no longer loads them; and a mistake somewhere is said and the review goes on, instead of a page that no longer answers.
- Values tried in an asset can't slip into the project in Unreal: the review warns while such an asset has unsaved changes, notices when it is saved, and puts back what was there on your word.
- **Changed:** Unreal's inbox for agents asks the developer once on each computer before it answers, always asks before it writes, and keeps pictures inside the project. A studio can turn it
  off with `"off": ["agents"]`.
- **Your reviews** in Unreal has a search and a **Remove** with an undo, shows more than the newest forty, and a closed review no longer keeps hundreds of pictures on the disk.
- An editor that is slow to open a project no longer leaves the review window with its slow way of talking to Unreal for the rest of the day, and on Mac and Linux a live review can start again at
  once after the last one ended.
- In the review window the page speaks of your team and of who asked you, not of an agent, says what **Send** does there, and no longer adds the setup of Unreal's own browser to the feedback.
  A program that shows a review page can say who it goes to: `ReviewKit.host.to` and `ReviewKit.host.hint`.
- **Send** in the review window asks who it is for: a colleague, or nobody yet. For somebody who was asked, it opens the answer, with approve or ask for changes.
- What waits for you comes first on the first page of the window. While an effect plays in the viewport, the page says so in the middle of its picture instead of staying black.
- An answer to a review in Unreal has the account of the computer it came from, beside the name that was typed. An approval from the author's own account says so.
- **Changed:** everything of BetterArtifacts in Unreal's menus is in one place now: **Review** in the toolbar, and **Review Window** and **Feedback and Pages** under Tools. There is no **Review**
  in the menu bar any more. The plugin's own page says which download to take and how to roll it out to a team.
- The review window in Unreal stays out of the way of a running game: it no longer asks for things that Unreal refuses while one runs.
- In a live review, **Change values together** makes one version that everybody's sliders move, on every page and in each person's editor. Each of you keeps it afterwards.
- Before and after, in Unreal: **Keep this look** keeps an asset as it is now, as pictures, while you go on working on it. The review follows when you save, and both are there on the same
  frame and camera. It works for effects, animations, models, materials, sounds, textures, interface screens and levels, and asks nothing new of an engine.
- The review window keeps your camera and frame when the page is made again, after a save, a change under Set up or a kept look. `ReviewKit.show(id, { screen, t })` does it.
- Ask a colleague about work that isn't submitted, or not even saved: the pictures go along, and your colleague needs neither the asset nor your version of it to answer.
- **Catch a moment** of the running game, in Unreal: not an effect that starts but any 1, 2 or 4 seconds, from every player's screen and with two cameras that go along. **Catch it again**
  puts the next try beside it.
- Feedback that somebody without Unreal sent back from the web page is found and brought into the review.
- Every name and argument the review window uses of Unreal is checked against the listing that Unreal writes of its own Python, in the tests and by **Check this Unreal** in the editor.
- Two or more people look at an effect together, each in their own Unreal: one makes a code, the others join with it, and all are on the same frame, camera and values, with
  each other's notes and pointer. The editors connect directly on the studio's network, encrypted. A colleague with another version of the effect sees pictures from the first Unreal,
  and **Get every frame** lets them play it. Try it in two windows of one browser at /unreal/.
- Someone without Unreal joins that live review from a web browser: one link, nothing to install, no server to set up. They see the same frame, camera, values, notes and pointer,
  can fetch every frame to play it, and their feedback lands in the project. A code pasted in **Join with a code** on any review page leads there too.
- The review window in Unreal also takes animations (each frame they were made with, on their own character), models (turning, with their levels of detail) and materials (on a ball, a box and
  a flat sheet, with their parameters; Apply writes them into the instance).
- Sounds and textures too: a sound wave, a Sound Cue or a MetaSound as a waveform with its loudness, volume, pitch and inputs, and textures as pictures, one, a few side by side,
  or many on one sheet. They go to colleagues in a live review and into the shared page like everything else.
- Interface screens too: a Widget Blueprint drawn on several sizes of screen with the project's own scale, its texts, bars and variables to try, and its animations frame by frame.
- With nothing selected, the window in Unreal reviews the open level from its cameras.
- The window in Unreal opens any review page an agent made in the project, and Markdown or text files to comment on and edit. Apply writes values into assets and edits into the file.
- `ReviewKit.sound`, `ReviewKit.soundFor` and `ReviewKit.texts`, for a program that shows the page and makes its sounds or keeps its texts itself.
- Select two or more animations, models, materials or effects in Unreal, and they are versions of one review, on the same frame and camera.
- `ReviewKit.host.live`, `ReviewKit.liveOver()` and `ReviewKit.me()`: a program that shows the page can carry a live review over its own connection.
- With Unreal 5.8's Niagara Toolsets plugin on, the review window writes an effect's own values into the project. Without it, it lists them to type in.
- Safer in a running game: clients never take a frame more than the server, the game can be stopped halfway through a shot, another level can be opened, and pictures come out as bright
  as the viewport. The brightness is from Epic's documentation and what others report, not from a real editor yet.
- Step through a capture one game frame at a time: `"fps": 60` in a review makes each step one of its frames, and the clock and the notes name the
  frame. A step was always 1/30 s, which skipped every second frame of a 60 fps capture.
- Look at one moment from several places: `"screens": "views"` keeps the time when you switch cameras, and each note stays with its view.
- Review a text: `betterartifacts document spec.md --out reviews/spec` makes a page of a Markdown or text file where people comment on, strike, replace and add to the words
  themselves. `apply` writes their edits into the file letter for letter, also when it changed since, and the next round shows what is new and what is gone. See docs/TEXT.md.
- Page makers can add review checklists, specify print sizes, and show web pages at phone, tablet and desktop widths. Failed checks carry into the next round.
- Print a session summary and annotated pages together. On phones, the question stays visible when the feedback panel is closed. Long notes expand as you type.
- Sixteen gallery examples have new artwork and updated credits.

### Fixed
- **Pictures in even light were too bright, or black under the overcast sky**, in Unreal, when all cameras were in sight and the viewport had been through one of them before, in this review or in an earlier one. The viewport takes the settings of the review's camera along for as long as the review is open now, and is as you had it after that.
- **Unreal 5.8 could crash when another level was opened while an effect was under review**, after a step back or while it looped. Unreal 5.8 plays the frames that it remembers of an effect on other threads, and could lose one while its level went: once in about 600 effects when a real 5.8.4 was made to do it again and again. The window has them played one after another now, by Unreal's own setting `fx.Niagara.SystemSimulation.AllowASyncSimCache`, and puts that back when the review closes.
- **One slow picture no longer changes the camera for the rest of a review**, in Unreal. The first picture of an effect can take longer than eight seconds, while Unreal makes its shaders; a camera of the window's own then takes it, and went on taking all of them. The viewport has them back now as soon as it gives one.
- A review of a Blueprint or an interface screen with an event dispatcher crashed Unreal 5.8: its Python gives out a dispatcher that it has thrown away already, and ends when it is asked for the same one again. The window leaves them alone now, as they are no values.
- A Blueprint whose construction script reports an error when it is put into the level, like one that misses another actor there, can be reviewed in Unreal. Until now the window gave up on it and left its copy in the level until the editor closed.
- The values in a struct that was made in Unreal's editor have the names people gave them, and no longer the letters that Unreal adds inside (*Damage*, not *Damage_2_01A2CE…*).
- Perforce is asked as its command reference says. A server that couldn't be reached was taken for one with nothing in it, so `gate.py` without a list let everything through and an answer was called *not submitted yet*. Now both say that Perforce didn't answer. Long lists of files no longer go over what Windows takes at once, a server that answers in another language than English is understood, and `p4` is found on a Mac when Unreal was started from the Dock.
- Stepping an effect back showed the scene without the effect in Unreal 5.7. It shows the frame from before now, as in 5.8 and 5.9.
- What changed in a very large level, in Unreal: beyond 20,000 things the list left some out and could call others new or gone that were neither. It counts all of them now, and what a hand over writes down for a large level takes a sixth of the room.
- A review with values from a studio's extension, opened by a colleague who hasn't got that extension yet, says which of them can't be tried there and why. It named an address that means nothing to anybody.
- The review window's own tab was an unsaved asset in the project, which **Save All** would have saved and a Multi-User session passed on. It comes with the plugin now.
- The Unreal plugin asks for the plugins it needs in the editor alone. Without that, Unreal's web browser would have been switched on for the finished game too. And nothing of it starts where Unreal runs without an editor, as on a build machine that makes the game's content.
- What you write in a review in Unreal is on disk within two seconds also while you go on writing. Before, that waited for a pause, so a crash could take more.
- The first review of a session made Unreal write an error report of its own, as the window took back a setting of the viewport that nobody had made. It leaves the viewport's **Realtime** as it is now.
- Unreal 5.6 and 5.7 could crash right after a picture that the window took with a camera of its own: for each view of a caught shot, and for an effect whenever the viewport gave no picture. Such a camera asked Unreal for one more picture that nobody needed, and was gone by the time it was drawn. In 5.8 it only cost time.
- The first picture of an interface screen could show its ground alone, on a computer that was busy. Seen once, in a real 5.7.
- The guide said that the window should open from Unreal 5.3 on. It can't before 5.6, as Unreal lacks a call there.
- Sending feedback a second time, or saving the web page again, failed on Windows once the first one was submitted to Perforce, which leaves files read-only. It is checked out now, or kept beside the first.
- On Windows, a review's file could not be written while a virus scanner or source control was reading it. The window tries again for a moment now.
- The question whether files may be submitted (`gate.py`) did not know a file again whose name Git or PowerShell wrote in their own way, as they do with letters other than English ones, and said nothing about it. It reads both now, and what it says can have any letters on Windows too, as can the Python reader of the Review Format.
- An effect that Unreal was still making programs for, as it does for sparks that are computed on the graphics chip, ran too late for the frames the window counted the first time it was opened, and stepping back from there took seconds. The window starts it again until it is ready, and says so.
- Whoever flew around an effect, a model or a level under review in Unreal was thrown back to the review's camera with every new picture, so with every step. They stay where they are now, and a press on the camera takes them back. **Note from here** could not be used from another place for the same reason.
- In a project that Git keeps, handing over said of every asset under it that you changed it too: Unreal calls all files checked out that Git has. It names only the ones you did change now.
- A hand over or an earlier version that is asked for while pictures are still being taken says so, instead of "Nothing can be kept of this one now".
- Pictures that go to somebody else from Unreal (a kept look, a page for others, a live review, a note) are about a tenth of the size again. In a real Unreal they all stayed PNGs, and a large one could be missing from a note, because Unreal reads a picture a moment after it says so.
- The review window in Unreal could stay empty when it was opened right after the editor started, and after another level was opened, because Unreal's browser wasn't ready yet and lost the page. The window sees that now and loads it again.
- What changed since you last looked stayed empty in a real Unreal for a level that is loaded in parts. It is there now, with actors that were placed or moved and not saved yet.
- Values of other assets that stand beside a sound or a texture in Unreal are tried in the project now, as in every other review. They only went in with Apply before.
- An effect that is new, or was just synced, could stay off in a review in Unreal: since 5.6 Unreal compiles effects only when they are needed, and some don't start until their own editor was open once. The
  window sees that, opens it for a moment, closes it again, and says so meanwhile.
- A shot from the running game in Unreal is caught whole or not at all: when a player was still joining the server, or the level changed, while its pictures were taken, it was lost with an error of
  Unreal's. Now the window says so and catches the next one.
- In a real Unreal 5.8.4, stepping back in an effect put its particles somewhere else, because most effects roll their dice anew each time they start. The window remembers every frame that went by and shows
  that one, and goes on from where the effect was. Undo of a value in an interface screen shows in the picture now too.
- A review in Unreal that is opened again starts with the values the project has now. It showed the ones from the first time as today's, when the asset had been changed in between.
- What a real Unreal 5.8.4 showed that our stand-in didn't: the window needed the Web Browser plugin and never turned it on, it could not open where Unreal counts the arguments of what it calls, undo after a review took back steps of the review
  instead of the person's own, and a shot was missed when a player joined the server late. All four are fixed, and the stand-in is as strict as Unreal now.
- In Unreal, an answer to a colleague is no longer set to **Approve** before anybody chose, there is one button to answer with, and a narrow window keeps its status line and readable words on the picture. A form that has something typed in it no longer closes when somebody clicks beside it, and its
  buttons stay in sight.
- After some hundred pictures in one review, Unreal's window could wait forever for one that had been cleared away. It takes it again.
- Reviewing the values of a data table with thousands of rows in Unreal opens about four times as fast, and its sliders answer sooner (measured in our stand-in, not in Unreal).
- Unreal's review window no longer slows a running game that has thousands of effects in its level while its first page is open.
- In Unreal's review window, a color keeps how see-through it is when it is tried or applied, and one that is partly see-through no longer starts out white. An effect that is opened again
  from another place brings its cameras along.
- In a live review, whoever follows sees every single frame the presenter steps to. A step of one frame at 60 fps or more could be missed.
- Pausing names the frame it stopped on. It could still show the one drawn before it.
- In a live review, someone who joins while nothing moves is taken to the presenter's frame at once.
- On a phone, a text review's bar takes a second row in place of running off the screen, so *With my edits* is in sight. The words you are on stay where they are when it appears.
- Switching views after sending feedback preserves its sent status. Changing the feedback still marks it as edited.
- Narrow screens fit the front page and app connections. Measuring handles an option moving out of view.
- The impact effect starts its trail at the angle where the swing begins, keeping gradient stops in range.

## 0.31.0 (2026-12-24)

### Added
- Open earlier rounds from **History** in one review file. Switch between the original options and each
  submitted review, inspect marks and layouts, or save that person's feedback. The current draft stays in place.
- The page maker and `review.mjs next` keep earlier media even when a file is replaced or an option is removed.
  Everyone with the new page can see the archived material.

### Fixed (review history)
- Picture reviews keep both the pick and the starting picture from earlier rounds. Comparing rounds shows the saved
  pictures and tells you if an older picture is missing.

### Review shortcuts and AI agents
- Saving a mark's label in WebKit releases keyboard focus so **Z** can select and move the mark.
- The MCP server loads export adapters on demand. Agents can request a short list of feedback, one session page, one guide section or a single app's settings. [Examples](docs/connect/agents.md#keeping-a-review-short-in-an-agents-context).
- Feedback reads respect the requested round, recognize Windows text encodings and database wrappers, and skip links below configured roots.

### Audio reviews
- Audio Desk now mixes up to twelve tracks. Shape the stereo path, door occlusion, reflections, EQ, timing and ducking. Compare four snapshots, run a blind direction test, and save an editable session, WAV master, stems or review. [Try Vault 09](examples/vault-09/README.md).
- The offline audio desk compares takes, stems and mixes against picture. A cue sheet collects timed feedback from individual reviews and sessions. The optional Wwise adapter links notes to authoring objects and profiler times.

### Fixed (clip playback)
- Reverse playback recovers when a paused video gets stuck seeking in WebKit. The clip cutter requests a preview frame before the first scrub.

### Added (languages)
- The buttons, hints and questions of a review page can be in French, Spanish, German, Portuguese, Japanese or Chinese: *Language of the
  buttons and hints* in the page maker, `"lang": "fr"` in a review.json, or several with the page following each reader's browser. What
  comes back stays the same for tools and agents. The lines are in `kit/words.txt`, made by a machine: corrections are welcome
  ([docs/LANGUAGES.md](docs/LANGUAGES.md)).

### Fixed (the four 3D examples)
- On a computer without a working graphics chip (a remote desktop, a virtual machine) they froze the page for half a minute. The page
  comes first now, and there the options show as still pictures. `#3d` at the end of the address asks for the scene all the same.
- A phone saving power, held at 30 pictures a second, no longer gets the coarsest picture.

### Fixed (pictures of the notes)
- While the page draws a picture of each note, presses and keys wait: one that landed in between could leave the page on an option that
  was gone, with an empty panel.

### Fixed (page maker)
- Files dropped on the front page reach the page maker in Safari's private windows too. Where a browser keeps nothing at all, the page
  maker says to choose them once more; they used to be gone without a word.
### Changed (examples)
- Fourteen older examples have new art, large in their cards: the boss bar (alone and with a team), health bar, damage numbers, combat HUD, color
  grades, level look, scene change, prompt text, screen shake, main menu, checkout, torch and campfire. Their questions, values and addresses are the same.

### Changed (the first second)
- A page shows its title and a turning ring as soon as it starts to arrive. On a slow phone or line it was a white sheet for five seconds
  until the kit had run. Where nothing runs, like a mail preview, the plain text and pictures show as before.

### Fixed (with the keyboard, a screen reader, or a page zoomed in)
- A whole review works without a mouse. With Note or a drawing tool the arrow keys move a crosshair over the picture and Enter puts
  the mark there; Adjust and Move go from mark to mark and part to part with Enter; + and - zoom the picture in hand.
- Every press used to send the keyboard back to the top of the page. The control in use now keeps its place, and closing a menu,
  a dialog, the label box or a question bar goes back to where it was opened. Dialogs keep Tab inside.
- Space and Enter press the button in hand; Space on a button used to show Today instead. The option tabs, panel tabs, stars and
  menus work with the arrow keys, and Hold works while Space or Enter is down.
- Screen readers get a name for every control, what is marked on each picture, headings, and one quiet place for messages; the
  running clock is no longer read out many times a second.
- Letters as shortcuts can be switched off in Help, for speech input.
- Words, stars and focus rings can be read in light, dark and with any `theme.accent`; Windows' high contrast shows what is on.
- When the system asks for less motion, the page's own movement stops and moving options wait for Play.
- Zoomed in to 300 or 400%, or on a small phone on its side, the page scrolls instead of leaving no room for the picture.
### Added (a few pictures beside each other)
- On a sheet to choose from, Compare (S) shows two to four pictures beside each other, as large as they fit, with Keep, Maybe and No under
  each. Looking closer at one looks closer at the same spot of all. Shift and click starts it from a picture, and a filter that
  shows two to four, like Maybe, compares those. Lightroom has Survey and Compare for the photographer, and Pixpa gives clients the
  same in their gallery; one photographer asks Adobe for it because clients take screenshots to compare
  frames that aren't final.

### Added (for the agents)
- `betterartifacts read <feedback | folder>`: what came back, as short as an agent can act on it. The decision first, then their words
  marked as theirs, the values to write with what the project has now, and the next command. Several people's files count as one.
- `apply` and `next` take several people's files or their folder too. `apply --skip shake` leaves out a value their words rule out,
  `--root` names the project, and it lists the notes no value covers.
- A feedback file can come from anybody, so values the review never had are left out and named, by `read`, `apply`, `next` and the MCP server.
- `betterartifacts show <files>`: 2 to 9 clips, pictures, drawing files, sounds or 3D models next to each other in one command, clips
  in step, with `--now` for the one in use, `--as "file=Name: line"`, `--moment "0.4 Dash starts"` and `--from` for who asks.
- `show` and `set choose` read Photoshop, Krita, Aseprite, TIFF, OpenEXR and camera files as they are, and `show` takes `.fbx`, `.stl` and `.ply`
  models with the pictures beside them, with the page maker's own readers. A camera file with its `.jpg` beside it is not shown twice.
- `betterartifacts look <page>`: a picture of the page and the texts that are cut off or on top of each other, taken by a browser the
  computer already has. `--option` and `--phone` for the other views.
- Every command has a `--help` that names all its options, and `betterartifacts help <command>`. `set` takes `--from` and `--note "file=text"`.
- `--one-file` puts the pictures in the page, so it can be sent by itself, and the build says whether it can.
- [docs/HTML-PANEL.md](docs/HTML-PANEL.md): a dialog, HUD or any screen from your own HTML as a panel, in one tested example. The page
  skill is a third of its length and starts from the job; AGENTS.md is the way in.
- Seven jobs that agents are measured on, with their projects: `test/agents/`.

### Fixed (for the agents)
- `apply` run from the wrong folder says so and ends with an error; it used to end well with nothing written.
- A build with a picture that isn't there, or that lies outside the review's folder, says which and where a near one is. It used to
  build a page with a gap in it.

### Added (your apps)
- Reviews fit into the apps you already use: [the list](docs/connect/README.md), each with a guide that says what was tried in the
  app itself. `betterartifacts export feedback.json --to <app>` and `betterartifacts import <app> <files>`, or
  [the connections page](https://youtouch.github.io/BetterArtifacts/connect/), which does the same in a browser with nothing to
  install. What came first was decided by what people ask review tools for.
- Video and sound: notes as markers in Premiere Pro, Final Cut Pro, After Effects, Avid Media Composer, Unreal Sequencer, Pro
  Tools, Logic Pro, Cubase, Studio One, Reaper, Adobe Audition and Audacity; Resolve at 23.976, 29.97 and 59.94 and on drop-frame
  timelines. Markers from those editors become a review page's key moments.
- Figma, with your own token: a file's open comments for your agent (`betterartifacts figma comments`), frames as a review,
  and your notes back as comments at their spots.
- Pull requests: `uses: Youtouch/BetterArtifacts@main` after your visual tests puts one page with every changed screen on the run.
  `betterartifacts shots` does it on your computer, for Playwright, Storybook, Jest, Cypress, BackstopJS, Loki, reg-cli, Unity,
  Unreal, two folders or a git branch, and `shots apply` puts the accepted pictures in the reference folder. `betterartifacts pr`
  writes a review as a comment, with its pictures, and never posts it.
- A Blender add-on (4.0 and newer): pictures, playblasts and models out as one page; notes back as timeline markers, drawings on
  the camera view and spots on the model.
- A Krita plugin that makes the page and brings notes back as layers. Notes as a layered `.psd` for Photoshop, Procreate, Clip
  Studio and others. Photoshop and Aseprite files into a review page, in the browser. New and not yet tried in the apps
  themselves: an Aseprite extension and a Photoshop script.
- Nuke, Maya and After Effects, new and not yet tried in the apps themselves: send frames, playblasts or the work area as a review page
  from inside the app; notes come back in a list, on the timeline and as drawings.
- Notes inside the engines, with no agent: a Review dock in Godot, a window in Unity and a menu in Unreal open the feedback, select the
  thing a note is about, take your answer, write the reply and put the picked values in after showing them. They also make a page from
  pictures of the scene. `doctor --fix` installs them. Tried in Godot; not yet in Unity or Unreal.
- Trackers: files that Linear, Jira, GitLab, Azure DevOps, Trello, Codecks, Asana, ClickUp and Notion import;
  `betterartifacts file-issues` files them on GitHub with your own `gh`, after asking and never twice. Closed issues come back as
  the next round's answers.
- Values: `new --from` and `apply` read and write CSS, SCSS, Less, Tailwind `@theme`, theme objects in `.ts` and `.js`, and design
  tokens, and change nothing but the value. The pick also exports as CSS variables or design tokens.
- Agents: `betterartifacts setup` puts the skills and the MCP server into Claude Code, Codex, Gemini CLI, Cursor, Copilot, Windsurf,
  Zed and opencode, and `--remove` takes them out. A plugin for Claude Code and Codex, and a Gemini CLI extension. The MCP server
  gains `wait_for_feedback` and `export_notes`, and with `--write` also `build_review` and `reply_feedback`.

### Fixed (your apps)
- Kdenlive: notes as colored timeline guides, tried in the app.
- The MIDI file's markers arrive in Ardour, tried in the app, and two notes at one moment are both kept. Marker names say who once; a stretch in Resolve
  ends on the same frame as in the other editors; emoji in a `.psd` keep their colors; a frame rate can be written 23,976.
- Figma: a note on a whole frame is one comment. Jira's and GitLab's steps follow their menus as they are now.
- Godot: pictures look like the running game, and a note finds the right node.
- `.psd` files with 16 bits a channel are read, layers included.
- Every command names all its options with `--help`, and `export --to <app> --help` that app's own.
- Notes on a set of pictures, and changes you rejected, reach trackers and `.psd` files, and their answers come back.
- Exports leave out what the team settled, keep replies and who a note is for, and say what they left out.
- The connections page has sample notes to try and lists the add-ons, shows the apps first, explains a wrong file, takes session files and works from the keyboard.
- Reviews named in any script keep an id of their own, and Godot's captures no longer hang in an idle editor.

### Fixed (merged feedback)
- A merged file keeps the object in the game that a note points to, and says who left a spoken note.
- In a merged file, the later lines of someone's note keep their author when they become issues.
- Command line: files from other people can't write outside the project, run commands or pass for instructions; printed commands work through
  npx.

### Faster and lighter
- A paused page stands still: the built-in panels and the play bar ask for no frames until something changes, where they
  kept drawing sixty times a second. Easier on a laptop's battery, and pages with many options answer at once.
- While playing, options scrolled out of sight wait until you scroll to them (sound and the option in focus go on).
- Reviews with hundreds of notes from several people switch options, open Feedback and take marks several times faster.
- Drawing, moving a slider and panning no longer draw every mark again.
- 3D models are read once for the page, not once for every option that shows them.
- Typing stays quick with voice notes and pictures in the draft: a big draft is saved once a second, and at once when you leave
  the page. Pictures written into the page itself are not copied into the draft, which could make it too big to save.

### Added (see what changed on a picture)
- On a page of changed pictures, a dashed line goes around each place that is not the same before and after, the bar says how many, and
  Shift and → goes to the next one, close enough to see. Argos and Percy do this; here the page
  works it out itself, with no service. Edges of letters that come out a little different are not counted.
- What was only pushed down by something new above it is not outlined, and the panel says how far it moved.
- The same change on several pictures, like one header color on twenty screens, is accepted or rejected in one press, after
  a verdict on the first (Percy's "snapshot grouping with matching diffs"). One undo takes it back.
- Feedback says where a rejected picture differs, in its own pixels.
### Fixed (feedback is never lost)
- When a browser has no room left (pictures and voice notes fill it), the draft stopped being saved without a word and a
  reload lost it. The pictures and sound now go to the browser's larger store. Where nothing can be kept (a blocked or
  sandboxed page), the page says so, points at Save my feedback as a file, and asks before it closes.
- Two tabs of one page wrote over each other's notes. Each now takes in what the other changed, as it changes.
- With the local server or a Claude artifact: changes made while a save was under way never got saved, a slow draft could
  turn "sent" back into a draft, work done while the page was still loading replaced what was saved elsewhere, two
  browsers wrote over each other, private notes were gone after a reload, and feedback over 5 MB was refused.
- Opening your own feedback file over newer work can be undone whole: stars, notes, pick and decision too.
- A page rebuilt in the same round: notes on an option it no longer has are kept, and come back with the option, and values
  the page changed are no longer reported as changes of yours.
- Closing the page keeps the words still in the note box, and asks first while a voice or screen recording runs.
- Reviewers whose names are not in Latin letters (さくら, Борис, an emoji) shared one file name and one draft. Each has their own now.
- Live review: a page with a lot of drawing stopped reaching the others, because a browser drops a message over 256 KB.

### Added (working web pages)
- Compare working web pages: mockups, prototypes, single-file web games. Each one runs in a sealed frame, at computer size,
  phone size or both, and they scroll together. People can press things, then draw and pin notes on them; a note stays on its
  spot while the page scrolls and says which element it points at (`web` in the feedback file, Review Format 1.3).
- In the page maker, drop the `.html` files or their folders: styles, scripts, modules and pictures beside them go in too, with
  what the scripts load by themselves, so two builds of a small web game can be played side by side. It says what is missing. From the command line: `betterartifacts pages a.html b.html --out review`. In `review.json`: the `page` panel.
### Fixed (any language, any length)
- Arabic and Hebrew names and notes read in their own order in the panel, on the picture, in note pictures and in the
  printed summary; they were scrambled around numbers, brackets and Latin words.
- Emoji and letters with marks are no longer cut in half in names and labels, which could stop Save pictures from saving any.
- Two reviewers with names in Japanese, Chinese or another alphabet get a feedback file and a draft each; before, both
  were one file name and one draft. Merge keeps each person's own version apart, with its votes and marks.
- A note of several lines keeps its author on every line of a merge, and no name, value or note can start a line of its
  own in the text the agent gets. Notes over 600 letters are no longer cut there without a word.
- Long names break onto a new line instead of running over the stars; the number of a mark in a corner and long
  words written on a picture stay on it; note pictures break lines in Japanese, Chinese and Thai.
- Pixel-size stages (16×16) show their picture; a picture or clip that doesn't load says which file.
- Enter that takes a Japanese, Chinese or Korean word no longer sends the reply or closes the label. Shortcuts work on
  Russian, Greek, Hebrew and Arabic keyboards, and 1 to 9 without Shift on French ones.
- An emptied number box no longer sets the value to its lowest, and typing 12,5 gives 12.5, not 125.
- `review.mjs` finds pictures with spaces, brackets or other alphabets in their names and `captures\a.png` from Windows,
  says which pictures are missing, and reads JSON with a byte order mark or in UTF-16; `apply` keeps a file's line ends.

### Added (make a page without an agent)
- iPhone photos (HEIC) in every browser, upright and in their own colors.
- Written work: Word files with their headings, lists, tables and pictures, Excel sheets, Markdown, plain text and CSV tables, one
  draft beside another, with notes on the words. AIFF sounds. A 3D model's card shows the model.
- 3D files as they are: FBX, as bytes or as text, with its materials, pictures, bones and animations; STL and PLY. A picture dropped
  with a model goes on it, Targa, TIFF and Photoshop files too.
- The [page maker](https://youtouch.github.io/BetterArtifacts/make/): drop pictures, clips, sounds, 3D models or numbered frames,
  or type words, name them, ask your question, and get one HTML file to send. Drop the page back with the feedback files to
  read everyone's answers and make the next round. It runs in the browser, from a link or a saved file, and uploads nothing.
- Drop a whole folder and people go through the pictures one by one, keeping up to the number you ask for. Drop a before and
  an after folder and they accept or reject each picture that changed. The file names come back, to copy or save as a list.
- Lock a page with a passphrase from the page maker (*More choices*), in the browser; no command needed.
- Feedback on a page an agent made can be dropped on the page maker too, to read everyone's votes and notes in one place and
  save them as one file for the agent.
- The page maker remembers the pages you made in this browser, with the answers they got: a feedback file finds its page by
  itself, and *Pages you made* opens each one again. Nothing is sent anywhere, and you can take a page off the list.
- Feedback shared from a phone as a `.txt` file is read too. `make/#clip` opens a starting point, `make/#clip-sample` its sample.
- Options made of several files can say what each one shows, such as Computer and Phone.
- An iPhone or a mail app shows a saved page without running it. A page from the page maker still shows its question and a plain
  picture of each option there, by number, so people can answer.
- Feedback that came as text in a chat (*Copy my feedback as text*) can be pasted on the page maker: the pick, stars and notes count
  like the file's. Several people's messages at once work too.
- *Type in an answer*: someone told you in a message or on the phone, and it counts with the others.
- Big clips: cut one to the part that matters and to a size that is enough, or make them all smaller in one press. It happens in the
  browser, the sound stays, and your own file is not touched. MP4 and MOV, where the browser has WebCodecs.
- `.mkv` captures from OBS work as they are: the same pictures and sound go into an MP4, untouched. A clip in a format that only
  some browsers play (HEVC, AV1) says so, with a button that makes it play everywhere.
- *Record the screen* in the page maker makes a take without a capture tool, then lets you cut it to the part that matters.
- Camera raw files (CR2, CR3, NEF, ARW, RAF, RW2, ORF, DNG and more) work as they are: people see the picture the camera made, and
  the names that come back are your raw files'. A photo that is there twice, raw and JPEG, goes in once.
- TIFF (16 bits and print colors too), OpenEXR and Radiance HDR renders open in the page maker, in every browser.
- Drop a `.zip`: a web build or a client's folder opens in place. Illustrator's `.ai` files open like a PDF.
- Drop a PDF (a brochure, a deck, a comic, a portfolio) and people go through it page by page, with notes drawn on each. Several
  PDFs are versions of one document, page against page. The PDF is read in the browser and not sent; the reader (Mozilla's
  pdf.js) is fetched the first time you use one.
- Twelve starting points, by what you want to show, each with a sample to try.
- Drop files from drawing apps as they are: Photoshop (`.psd`), Krita (`.kra`), Aseprite (`.aseprite`, playing with its own
  timing, each tag an option), OpenRaster and Targa. No export first.
- *Take the notes to your app*, beside the answers, opens the connections page with the feedback already in it.
- Guides for artists, solo developers, studios and software teams, one on how to send a page (`docs/SHARE.md`), and a README
  that fits on two screens. The long lists moved to `docs/FEATURES.md`, `docs/EXAMPLES.md` and `docs/WITH-AN-AGENT.md`.
- The gallery's front page has a way in for each kind of person, groups, and a search box.
- The front page starts with a small review to do on the spot: drag between two looks, tap to leave a note, pick one, and see what
  comes back. Files dropped on it open in the page maker. Links to it, and to every example, show a picture when they are shared.
- On a phone, the page maker offers to send the page with an app, and says so when it is open inside another app's small browser.

### Changed (notes and pictures side by side)
- A note in Feedback shows its whole text. Voice, Image and More sit under it; label, private, other places, reply, assign,
  pin, resolve and reactions wait behind More until the note uses them or a colleague's feedback is open.
- Side by side puts two wide pictures one above the other when that makes them at least a quarter bigger.

### Security
- A colleague's feedback file, a live reviewer or a shared link could run code in your page or make it call a web address,
  through a mark's position, color or picture. Everything from outside is now checked first; markup is only ever text.

### Fixed (odd files)
- One odd value in a feedback file (stars of -1, a missing point, a null) no longer empties the Feedback panel or stops the
  page. What makes sense is kept, your own feedback stays, and the message says what was wrong with the file.
- A damaged link or an old draft that doesn't fit no longer leaves the page blank each time it is opened.
- Pictures with notes no longer fail when a long note has an emoji where it is cut.
- `serve` no longer stops when a browser asks for an address like `/%`.
- `issues --format csv` puts a `'` before a note that starts with `=`, `+`, `-` or `@`, so a spreadsheet doesn't run it.
- `apply` never writes to `package.json`, `node_modules` or hidden files, or cuts a list short; `merge` and `split` keep their
  files in the folder; `merge` and `next` say which file is wrong and what is wrong with it.
- Text with `<!-- <script>` in `review.json` no longer breaks the built page.

### Added (read a document page by page)
- `betterartifacts document <v1.pdf> [<v2.pdf>] --out <folder>` makes a page of a document, from a `.pdf` or a folder of page pictures: every
  page on a sheet, then one at a time to mark, and notes come back as "on page 3". Several versions sit side by side, page by page, with
  what changed outlined and a filter for the changed pages. PageProof, Ziflow, Filestage and Approval Studio compare
  the versions of a document this way.
- Facing pages, in the View menu, lays the pages out two by two as they face each other in print.

### Added (accepted pictures go into place)
- `betterartifacts accept <review.json> <feedback.json>` copies each accepted picture over the old one, removes the ones
  accepted as gone, and lists the rest with their notes. It never writes over a file that changed after the review was made;
  `--dry` only says what it would do. For a review to choose from, `--to <folder>` copies the ones kept.
- `betterartifacts compare test-results` reads a Playwright run: every screenshot that differs, before and after, and `accept`
  updates only the snapshots you said yes to. Asked for on Playwright's tracker as an accept button in its report
  (#24310), where the answer is that a static report can't write files; here the page says what, and a command writes.
- `compare … --next <feedback.json>` makes round 2 of a comparison: what was accepted and still looks the same is not asked
  about again, and rejected ones come back with your notes.

### Added (for print)
- `print` in `review.json` gives a flyer's, poster's or brochure's size once cut, in mm or inches, with bleed, safe margin and folds.
  Print marks draws them where they belong and can dim what is cut off; Real size shows the piece as large as it will be, once
  you have matched the screen to a bank card or a ruler.
- Marks say where they are on the paper (`at 12 mm, 40 mm`), and when they are in the bleed or too close to the trim. A picture
  with too few pixels for its printed size, or with no bleed, is named on the page, in the feedback and when the page is built.
- PageProof and Approval Studio measure proofs in mm, Ziflow measures the bleed, and Acrobat shows a PDF's trim and bleed. Colors
  stay the screen's: no CMYK, no ink.

### Added (a checklist before the decision)
- `checklist` in `review.json` puts the things to check above Your decision: Yes, No or Doesn't apply on each, a note when
  something is wrong, what is left, and Show me, which goes to the option, picture, moment or part it is about. Shift C
  goes there, Y, N and X answer and move on. Headings, required ones, and checks for one reviewer or role.
- Failed checks come first in the digest, with their note; the ones nobody answered are named. They are in the merge (who said
  no), the printed summary, the issues and a live review, and come back in the next round with your answer.
- Ziflow, PageProof and GoProof ship checklists; Workfront's users have asked for one since 2019 (17 votes, "we desperately
  need this feature"). Theirs is one list that everyone ticks and that can hold back an approval; here everyone answers their
  own, side by side, and Send asks once about a required one that is open.

### Added (many pictures in one review)
- `betterartifacts choose <folder> --out <folder> --limit 15` makes one page of a whole folder of pictures: a sheet of all of them,
  or one at a time, with Keep (Y), Maybe (J) and No (N) on each, a count against the limit, filters, and a note and
  marks per picture. The file names come back (`KEPT DSC_0412.NEF, …`), and Copy the file names gives them to
  anything else. Photographers' proofing galleries (Pixieset, Pic-Time, Lightfolio) are built around this.
- `betterartifacts compare <before> <after> --out <folder>` pairs two folders by name, leaves out what is the same, and asks to
  Accept (Y) or Reject (N) each change, side by side, wiped or overlaid. Chromatic, Percy and Argos sell this for web
  screens; here it is a file, with no account.
- Pictures of any size and shape in one page: long web pages open at their top, as wide as fits, and scroll. Marks
  give the spot in the picture's own pixels. Several people's verdicts merge: what everyone keeps, and where they
  don't agree. `set` in `review.json` and in feedback, Review Format 1.3; see [docs/PICTURES.md](docs/PICTURES.md).

### Added (every width of a page)
- `"widths": [390, 768, 1280]` in `review.json`: a live web page, form or menu is laid out at phone, tablet and desktop width.
  Switch above the pictures, drag its edge to any width between, or see all widths beside each other. A page longer than the
  screen scrolls, and side by side, wipe, tweaks and measuring work at every width.
- The page's own `@media` width rules, `vw` and `vh` answer to that width, with nothing to rewrite, so it works from
  a file and inside a Claude artifact. A whole web page given as a `page` panel gets the width itself.
- A note keeps the width it was made at: `[at 390 px, Phone, 506 px down]`, shows only there, and takes you there from the list.
  Pastel's responsive view and BugHerd keep the screen size with each comment; Chromatic runs its checks per width.
  `widths` and a mark's `width`, Review Format 1.3.

### Fixed (the summary of a live page)
- Printed and saved summaries drew live markup in the summary's own headings and spacing, and a saved one lost the panels'
  layout. The pictures in them now look as they do on the page.

### Added (measuring)
- Measure and colors, in View (or `-`): drag from edge to edge for a length, and the ends catch on the edges in the picture;
  press a flat area for the room around it. On live markup, click an element for its size, padding and text size, and a
  second one for the distance between them. The same measure shows on every option on screen: 24 px here, 40 px there.
- Color reads a pixel, two give their contrast with a plain verdict (WCAG 2.2 AA and AAA), and text in live markup is
  read with what is behind it. A picture the browser won't let the page read still takes lengths, and the bar says why not colors.
- Keep as a note makes it a mark with its numbers: `"make this 24" [measured 40 px wide; today 24 px]`. Otherwise it leaves
  nothing behind. PageProof's ruler makes a comment this way, and Ziflow measures too; Figma users ask for spacing,
  padding and color checks of the built page against the design. `measure` on a mark, Review Format 1.3.

### Changed (a quieter page)
- How to review has every shortcut on a line of its own, grouped by what you are doing, and only those that work on this page.
- On a phone, going back to Look after drawing brings the panel back.
- The question is read whole: its first sentence in bold, and a line of its own above the pictures when it is long. On a phone
  it heads the Feedback tab only.
- "New" and "changed" on the option tabs shrink to a dot before the tabs take a second row.
- The 22 unnamed icons on the left are now a few tools with their names: Look, Note, Draw, Move, Undo, Redo. The shapes
  and what a mark means (Problem, Change, Keep, Idea) show above the pictures while you mark, by name.
- The question sits above the pictures, beside how they are laid out (One, Side by side, Wipe, Overlay, All), by name.
- Marks, guides, readability checks, onion skin and your own backdrop are in one View menu; a dot on its button says when
  one of them is changing what you see. Live review, files, links, printing and help are in one More menu.
- The page can be set to light, dark, or as the system is, in More; the choice holds for every review page.
- On a phone the title and the button row take one line instead of two, the layouts are in View, and while you draw the
  shapes sit right above the tools and the panel steps aside.
- A review session has its pages in one bar at the top, each with what you said on it, so the pictures get the whole width. Send
  all first says which pages have nothing from you, then shows a card with what was copied and saved. A page leaves
  sending to the session, stops playing when you leave it, and comes back after a reload.
- Fixed: in a session opened from a file in Chrome, the Feedback tab was empty and Send all did nothing.
- The printed summary is made for someone who never opens the page: the pick, the decision and the overall note first, the
  options that were talked about large with numbered notes under them, colleagues' notes, and the rest small. Fixed:
  pictures printed white unless "Background graphics" was on, clips printed empty, and panels were cut.
- The card after Send says what is in your feedback and what is missing, and copies it in plain words for a person.
- Only Send is in solid color. "Send to agent" is "Send feedback", since a person may be the one reading it.

- Coming back for a new round: what changed is one line once read, last round's notes start with the questions that wait for
  you, each settled note folds to one line, and Your decision says what you haven't answered yet.
- Retest shows your whole note and its answer, puts a ring around the spot instead of a badge on it, and shows one spot at
  a time. A note about something to keep asks "Still good" or "Not any more".
- History lists what each round changed once, under that round, and "See it beside this round" on each one opens the two side
  by side. Compare two rounds folds away.
- Colleagues: one line at the top goes to their new notes, option names in votes and new notes go to that option, who has
  answered comes first, and filters fold behind Filter notes.
- Review together live reads as two numbered steps, and lists who is here and who presents.

- The panel opens on Feedback: which one, then the option in front with its note and marks, then the whole question,
  your decision and Send. Saving, copying, printing and opening files are in More (or "Other ways", beside Send).
- Tweak starts with the option, Make my version and one "Ways to explore" menu, where each way says what it does: go through
  each change, every value side by side, mix and match, three variations.
- Changing a value moves nothing in the list. What you changed is counted in a bar under it, with Hold to see before and Reset.
- Values line up: names take only the room they need, sliders are longer and mark where the value started, a unit sits in the
  number's box, on and off is a switch, and a color's opacity has its own named slider instead of two more digits. Hex colors can
  be pasted without the # or as three digits. The keyboard stays in the control you use. ×3 and the color dropper show on
  the row in hand.
- Three variations and ×3 bring the new versions into sight, and "Keep only this one" clears the others in one press.
- With the Move tool in hand, its controls come first, with every part by name.

- First-time tips and what changed since last round sit at the top of the panel, not over the pictures, in three short
  steps.
- Send opens a card that stays: the text is copied, the file is saved and what to do with each, with the name asked for
  if there is none. On an untouched page Send first says there is nothing to send yet.
- All options picks the number of columns that makes every picture largest (four are two by two, not three and one).

- The play bar is one line at every size: play, frame steps, the timeline, speed and sound, and one Timing menu with
  every speed by name, start again, loop, loop one stretch, a note on a stretch, and trying another timing.

### Added (pages people make for people)
- `"from": "Mia"` in a page says who the feedback goes back to. The page then says Mia where it spoke of the agent, and the
  card after Send reads "Now send the file to Mia", with the device's own share sheet where it takes files.
- `"sound": true` on a `video` panel: the clip in front is heard, once the reviewer turns the sound on. Pages with
  silent clips no longer show a Sound button that did nothing.
- A page opened in a preview that can't run it (Files on an iPhone, a mail app) says so and what to do, instead of
  staying white.
- Pages from the page maker don't ask to send the reviewer's browser and screen.
- A page with nothing to change shows no Tweak tab, and a page with one picture offers nothing to compare it with.

### Fixed (features used together)
- Private notes could vanish on a reload where feedback is saved to a database (a Claude artifact, `serve.mjs`), and a
  note made private after sending turned public again when you opened your own file. What you wrote under a private note
  you then deleted no longer stays in the file you send.
- The eraser could take a mark off another picture or screen, out of sight, or one the filter hid. Pasted marks go on
  the picture or screen in front.
- Undo: with a note's words still being typed it lost them; undoing a version you had picked left a pick of nothing, and
  during elimination or accept and reject it broke the page. Your pick, the round's pictures and its voice note come back
  too, and in a set the page goes to the picture that changed.
- Two reviewers' own versions, both "My version 1", were counted, marked and merged as one. They stay apart now, on the
  page, in a live review and in `review.mjs merge`.
- A reply to a note its author later took off no longer lands on the note that took its number.
- `review.mjs next` after accept and reject: rejected changes came back in the next round. Timing from several reviewers
  reaches the checklist, and notes the reviewer resolved are not listed as open or filed as issues.
- Blind compare: the text to send, the printed summary, saved pictures, the values table and a shared link no longer give
  the names or the pick away, and Undo after the pick doesn't hide the names again.
- A note on an option names that option's key moments, whichever option is in focus. Pausing while a stretch loops stops
  on the frame you saw, not somewhere else on the timeline.
- Shortcuts work on Russian, Greek and other alphabets, on a French number row and with AltGr for `[` and `]`, and after a
  click on a pick or a tick box. Ctrl Z works with a slider in focus.
- Moving a mark on a web page that had scrolled made it jump by as much as the page had scrolled.
- Drawing on an earlier round, while comparing two, no longer breaks the page.
- Live review: followers go to the presenter's screen in a flow, and a pointer shows only on the screen it is on.

### Fixed (a quieter page)
- The time slider of the play bar has the same quiet track as the other sliders, in dark too.
- In the browser inside LinkedIn, Facebook, Instagram and other apps, where a download does nothing, Send copies the feedback and says how to
  get the file. Copying also works on a page served over plain http, where browsers have no clipboard.
- The number of people in a live review sits in the Live button; it was in the corner of the window.
- With all options shown, every option that changed can be held for the round before; only the last one had the button.
- A second row of option tabs that is still too short keeps the names and shows "changed" as a dot, and three panel tabs
  fit a narrow panel.
- In a frame that may not use gamepads (a session, some hosts), new Chrome versions stopped the page while it read the reviewer's setup.

- A note on a stretch could stay unfolded after a jump to another moment.
- Pages in a review session said "SecurityError" in the console where the browser keeps gamepads from framed pages.
- Links inside the panel looked like plain text, because every button took the text's color.
- Stars not given yet were drawn as dark as given ones, so every option looked like five stars.

### Added (what a note points at)
- On pages of real markup, a mark tells the agent which element it is on, with nothing named beforehand: `on <div.btn "Place
  order"> 753×42, 14px #ffffff on #3b5bdb, padding 12`. A component's name and file come along when the markup has them
  (`data-component`, `data-source`, and what Sentry, TanStack, Astro and the React, Vue and code inspectors write). The author's own part paths
  still come first. While placing a note with a mouse, a thin outline shows what is under it.
- Agentation (first on Product Hunt in March 2026) and Spikes exist for this alone; Marker.io and BugHerd attach the selector to every
  report. Review Format 1.3 (`element`); in issues and merged feedback too.

### Added (other words, typed on the page)
- Change words: with Draw open, press any text that is real text in the page and type what it should say, or double click it
  while looking. The page shows the new words as you type, underlined, and says when they take another line or run out of their
  box; the original is one press away. One place, everywhere the option says it, or the other options too.
- It goes to the agent as `change words [desktop] "Pay now" → "Pay $24"`, with a reference a reply answers (`b#3`), and into the
  printed summary, issues, the next round's checklist, live review and merged feedback, which lists two people who want
  different words for the same text. Words that come from a text token change the token instead. BugHerd added Suggest text
  edits this year and Ziflow has them for PDFs; content quality is the most voted request on Marker.io's board (61), with
  spelling and grammar (20 each) behind it. Review Format 1.3 (`words`).

### Added (looking at it another way)
- Mirrored: the checks (C) can turn every picture left to right, to see whether it is balanced. Marks you draw meanwhile
  land where they belong on the picture as it is. (Keyframe Pro's flip; asked for on Kitsu's board and by SyncSketch
  users.)
- Backwards: after slow motion, the speed button plays everything backwards, at normal or half speed and without
  sound, clips too. SyncSketch users ask for it with J/K/L (13 votes) and were told browsers can't; here the page's
  own clock runs backwards and clips are stepped to it.

### Added (one note in several places)
- Also… under a note puts it on other options at the same spot, and at other moments of the loop. It stays one note:
  its words, labels and replies change everywhere at once, the agent reads `[the same note also on b "Slow burn"; also
  at 1.2s]` and `here too: a#1` on the others, and answers it once. Copies show with the first one's number (`a1`).
  From two of the most voted requests on SyncSketch's board: one comment on several frames (27 votes; a copy won't do,
  since editing one leaves the others behind) and copying notes between videos (42).
- With the select tool, Ctrl C and Ctrl V copy marks to another option as notes of their own; Ctrl D makes a copy
  beside them. Review Format 1.3 (`also`).

### Added (timing)
- Try the timing (Y, or the hourglass on the play bar): pick a stretch and cut it or play it at half to double speed, or
  hold the frame you are on, a frame at a time, and watch the option play that way at once: clips, animations, models
  and cutscenes alike. Switch between your timing and how it was built. It goes to the agent as exact seconds
  (`hold 0.10 s at 0.42 s; cut 0.60-0.72 s`), into the printed summary, issues and the next round's checklist
  (`b#timing`), and a colleague's shows with Try it. SyncSketch users ask for it twice over (skip or hold frames, 8
  votes; retiming, 7); cutscene-timing has one from Sam. Review Format 1.3 (`retime`).

### Added (drawing)
- Adjust your marks (Z): click a mark, or drag a box around several, then drag to move, a corner to resize, the round
  handle to turn, or an arrow's ends. A color on the left recolors them, the arrow keys nudge, Delete takes them off.
  The mark stays the same note, with its words, labels and replies, and what it points at is read again where it
  lands. The most asked-for drawing tool on SyncSketch's board (24 votes).
- The eraser rubs out part of a pen line when you drag it (a click still takes a whole mark off), as Kitsu's does.
- Shift while drawing: straight pen lines, arrows at 45°, square boxes and round circles.

### Fixed
- Drawing with a pen on a tablet: once the pen has drawn, a hand resting on the screen no longer leaves marks; fingers
  move and zoom the picture. With a drawing tool in hand, two fingers scroll All options.
- On a phone, the panel moves down when you try the timing, retest or go through changes one by one, so the picture
  isn't squeezed to a strip above it.
- On a phone, Undo sat behind a long swipe of the toolbar; it stays in sight at its end now.
- Guides have a dark edge, so safe areas, thirds and grids show on a white picture too (asked for on SyncSketch's board).
- On a tablet or phone in All options, drawing up or down scrolled the page instead of drawing. It scrolls only with
  the look tool now.
- Feedback: the tick box of "Send my setup" was squeezed to nothing beside its words, so nobody could see it was on. The
  rows of buttons under it no longer touch. The layout audit flags a tick box with no width.
- Long notes on small pictures no longer run off the edge with their first or last words cut: their width is measured in
  the page's own font instead of guessed per letter. The same for the line a time-span note writes at the top.
- All options (G) hid the bottom of every picture when the options' rows were taller than the window: on `hero-walk`, the
  feet and the line under the model. Each picture is drawn whole, a little smaller, and the page scrolls only once they
  would be too small to read. The layout audit flags a picture its frame cuts.
- `check.mjs` reads a built page (the kit inside it) as the page alone: it no longer takes the kit's own source for the page's markup, and says so when handed a locked page or a review session.
- The "Hold for …" button on an option's picture no longer shrinks to a letter or two when the option has a long name
  (boss-bar-rounds at desktop size showed "Hold for r.."); it moves to its own line instead. The layout audit
  (`ReviewKit.audit()`, run by the browser check) now flags an ellipsis that leaves only a few letters.

### Added (collaboration)
- Pinned notes: Pin under any note keeps it in sight for the team, as Kitsu's pinned comments do. It goes in your
  feedback like a resolve (Review Format 1.3 `team` `pinned`), the newest pin or unpin from anyone counts, Pinned in
  the filter row shows only those, the digest says `pinned it`, and `review.mjs merge` puts `pinned: { by, at }` on the
  mark (`📌 pinned by Lee`). team-review has one.
- Live review: while you follow a presenter, the picture shows their values and moved parts on the option they show,
  marked with their name, so their tweaks are what you see; your own values stay in your panel and in what you send,
  and come back when you stop following. A second window that joins with a name already in the review is asked for
  another name first, since notes, replies and picks are kept by name (two windows of one browser start with the same
  one). When the presenter shows a version of their own (My version, a mix, Claude's variant), followers get it as a
  tab named for them while they follow: not in their feedback, not theirs to draw on or pick, gone when they stop
  following; Make my version turns it into one of theirs. A window keeps its own name across a reload (a second window
  of one browser keeps its own draft beside the first's). test/browser/live.mjs joins two windows over real WebRTC in Chrome and Firefox and checks that notes, marks,
  pick, stars, decision, replies, reactions, assigning, resolve and a presenter's tweak cross, and a private note does
  not.
- Replies: every note in Feedback, your own or a colleague's, has Reply, as in Frame.io, SyncSketch, Figma, Ziflow,
  Kitsu and Unity Studio. A reply goes in your own feedback, so it reaches a colleague the way the rest does: in the
  file they open, or live in a live review. The page puts each note's thread together from every file it has,
  oldest first, with no server keeping it. The digest says `ON Sam:b#1 "name still too small": replied "…"`;
  `review.mjs merge` puts each reply on the mark it answers (`thread`, `↳ Lee: "…"` in the digest), and issues carry
  them. team-review has a thread. Review Format 1.3 (`team`).
- Private notes: Keep private on one of your marks keeps it to yourself, as Ziflow's private comments, Frame.io's
  internal ones and BetaHub's do (and Figma users ask for "only me"). It stays on this page in this browser with a
  lock, and is left out of what you send, your file, the printed summary and a live review; your other marks are
  numbered without it. Opening your own file keeps it.
- Who has answered: with `reviewers` in review.json, Feedback lists the team with each one's decision and pick once
  their file is on the page, Not yet for the rest, and you, as Filestage and Ziflow show each reviewer's status.
  `review.mjs merge --review review.json` (or `--expect Sam,Lee`) lists who sent nothing in `notYet`, and the digest
  says `NOT YET Mia`. team-review lists four people, one of them still to answer.
- New since you last looked: a colleague's note, or a reply from someone else, carries a New tag until it has been
  on screen a moment, as Frame.io, Ziflow, Figma and Unity Studio mark unread comments. A line says how many and
  where, with Show only new and Mark all read, and New in the filter row shows only those. The page remembers
  what you have seen in this browser; a new reply brings an old note back.
- Link to one note: Link under any note copies the page's address with `#rk-note=Sam:b#1`, as Frame.io, SyncSketch,
  Figma, Linear and Unity Studio copy a link to a comment. Opening it goes to the note's option, moment or stretch
  and screen, opens Feedback with the thread lit and rings the note on the picture; a colleague's note waits until
  their file is opened. From a file, a local server or a site; not inside a Claude Artifact, which has no address.
- Assign a note and @mention: Assign under a note says who should take it, from the people on the page, the
  names in review.json `reviewers`, or one you type; `@Name` in a note or reply is a mention (BetaHub and ftrack
  assign; Frame.io, SyncSketch, Figma, Ziflow, Kitsu and Loom mention). Nobody is notified, which would need a
  server: once the files are open the page says how many open notes are for you, and For me shows only those. The
  digest says `assigned it to Mia`, merge puts `assigned` on the mark (`→ for Mia (assigned by Ana)`), and issues
  carry the assignee (a CSV column, `→ Mia` in Markdown). In team-review Ana gives her note to Mia.
- React to a note: 👍 agree and 👎 disagree under every note, and ❤️, 👀 (looking into it) and ❓ (unclear) one tap
  away, as in Frame.io ("the quickest way to agree or disagree"), Ziflow, Kitsu, Loom, Linear, Unity Studio and Figma.
  Each shows its count and who. The digest says `reacted 👍 (agree)`, merge lists who reacted on each mark
  (`👍 Lee (agree)`), and issues say who agreed. In team-review Lee agrees with Sam and Ana disagrees with Lee.
- Resolve a note: Resolve under any note settles it for the team (Frame.io's Mark as complete, SyncSketch,
  Figma, Ziflow, Linear, ftrack, Filestage's to-do list); Reopen takes it back, and the newest from anyone counts.
  Resolved notes fade on the picture, Hide resolved takes them out of the list and the picture, the digest marks
  them `[resolved by Ana: settled, nothing to do]`, merge marks the mark `resolved`, and issues leave them out
  unless `--all`. In team-review Ana resolves Sam's note as a duplicate of hers.

### Changed
- Guides: a button on the left draws aspect masks (16:9, 2.39:1, 1.85:1, 21:9, 4:3, 1:1, 4:5, 9:16), TV and
  phone safe areas (action and title), thirds, a grid and a center cross over every option at once. They follow
  zoom and every view; `"guides": { "safe": true }` in review.json turns them on from the start, and the digest
  says which were on (`GUIDES 2.39:1 mask, action safe 93%, title safe 90%`). unity-hud opens with the safe areas.
  Review Format 1.3 (`guides`).
- Text and box marks: two more tools on the left. Box (Q) draws a rectangle around something; Text writes your
  words on the picture where you click, in the mark's color. A text with nothing written leaves no mark. Both are
  in the feedback as marks like any other (`box around [minimap]`, `text written on [ammo] "TOO SMALL"`) and in the
  printed summary. Review Format 1.3 (kinds `box`, `text`).
- Name watermark: `"watermark": true` in review.json (or a text, like `"Studio confidential"`) draws the reviewer's
  name and today's date across every picture, the printed summary and saved clips, and Feedback says so beside the
  name. It discourages passing unannounced work around; it can't prevent it, since the page is HTML anyone can
  edit (docs/TRUST.md says the same). team-review uses it.
- Your setup goes with your feedback: the browser and system, screen size and pixel ratio, the display's refresh
  rate and the frame rate the page actually ran at (both measured in the page), the color range and the inputs you
  used (keyboard, mouse, touch, or the gamepad's name). It shows above Send, with "Send my setup" to leave it out;
  it is only what the browser tells any page. The digest adds a `SETUP` line and `review.mjs merge` keeps each
  reviewer's. Review Format 1.3 (`setup`, `setups`).
- Labels and priority on notes: each mark in Feedback has Label, which gives it High, Medium or Low and any of the
  team's own labels (`"labels": ["bug", "polish"]` in review.json), or one you type. A filter above the marks shows
  only your notes or a colleague's, one label or one priority, in the list and on the picture; it never changes
  what is sent. The digest lists the high ones first (`PRIORITY high: b#1`) and adds each note's labels, and
  `review.mjs issues` turns them into tracker labels. Review Format 1.3 (`tags`, `priority`; review.json `labels`).
- Reference pictures: paste a picture (Ctrl+V) while writing a mark's note, drop one on its row, or choose one with
  Image, to show what you mean ("the glow like this"). Overall takes them too. Each is made smaller in the page
  (1024 px at most, WebP or JPEG), shown beside the mark on the picture and as a thumbnail in Feedback, and kept
  inside the feedback, so an agent that reads pictures gets it with the note. Four per mark. Review Format 1.3
  (`images`).
- Voice notes: a mark's comment box and its row in Feedback have Voice, and Overall has one for the whole round:
  up to a minute of speech, kept inside the feedback so it travels with the file, the artifact's storage or a local
  server, with a player to listen back. The microphone is asked for only when you press record. Outside claude.ai,
  Record screen and voice saves a video of a screen or window you choose, with your voice, as a file beside the
  feedback. The digest says how long each one is and asks the agent to check with you when the typed words don't say
  enough, since it can't listen. Review Format 1.3 (`voice`, `recordings`).
- Your decision: Feedback has three answers under the pick, Approved, Approved with changes and Changes required,
  in the words review tools use (Ziflow, Workfront Proof, Filestage). They tell your agent whether to build the
  pick and stop, or make another round. The digest opens with the decision (`APPROVED WITH CHANGES: build c
  "Corners" with the notes below taken in; no new round`), the History tab shows each round's, and `review.mjs
  merge` keeps everyone's and counts the strictest. Review Format 1.3 (`approval`).
- Compare any two rounds: History's "Compare two rounds" picks any earlier round's pick (with the reviewer's own
  changes) or that round's Today, and another round or an option on this page, and shows the two side by side as
  pictures, with a table of the values that differ. Escape or Back to this round ends it. `review.mjs` builds each
  round's values into the decision log (`values`, `todayValues`) from the round files, and the digest says
  `COMPARED "Round 1: Chunky" with "Round 3 (this page): Quick trail"` when they sent while comparing.
- Save clip: on a playable option drawn in a canvas or a clip, a mark made with your input also offers Save clip:
  a short video (WebM, or MP4 where the browser only makes that) of what was on screen in those seconds, with the
  keys held drawn under the picture, saved as a file beside your feedback. The page keeps 12 small pictures a
  second in memory while you play, only for the last seconds, and never in its storage; Safari and older browsers
  without a video recorder get no button. The feedback names the file (`clip` on the mark) and the digest adds a
  `clip:` line under `play:`. Review Format 1.2.
- Accept or reject each change: Tweak's "Accept or reject each change" on a proposal goes through its values that
  differ from Today one at a time. A new version starts as Today, each change shows in it while you judge it, and
  Accept (Y) keeps it while Reject (N) puts Today's value back (← goes back one). At the end that version is your
  pick, so APPLY carries only what you accepted. The feedback lists `accepted` and `rejected` on the version, and
  the digest says `changes from c one by one: accepted fill, trail (2 of 5); rejected bar-height`. Review Format 1.2.
- Retest: from round 2, "Retest the fixes one by one" in Feedback walks through every note the agent marked done.
  Each one brings its option into focus, goes to the moment it was made at (or loops its stretch), rings the spot
  on the picture, and asks Fixed or Still wrong (Y or N, with a box for what is left). Each note in the checklist
  also has Go there. Fixes read Fixed / Still wrong instead of Agreed / Not yet. The feedback marks those verdicts
  `retested: true`, the digest adds `retested in this build: a#1, a#2`, and the History tab says how each round's
  fixes held up. The next round's checklist keeps each note's time, stretch and screen. Review Format 1.2.
- Notes on a stretch of time: the note button on the play bar (or J) writes a note that covers the looped section
  (or the stretch between the key moments around now), with no spot on the picture, for things like "the whole
  dash feels floaty". Marks drawn while a section loops cover that stretch too. Each shows as a band on the play
  bar and as a line at the top of the picture that lights up while the clock is inside it; its time in Feedback
  loops the stretch again. The feedback says `span: [from, to]`, a note with no spot is `kind: "span"`, and the
  digest reads `@0.4-1.15s (Dash to Land +0.10s)`. Review Format 1.2.
- Hold to see it before your changes: once you change an option, Tweak has a "Hold: before my changes" button,
  and Shift + Space does the same, so you can flick between your version and where it started.
- Share by link: Copy link in Feedback (on a page opened from disk, the local server or a site) copies an address
  that opens the page with your versions, your changes to proposals, the option you look at, the view and your
  pick. Values travel after `#`, are checked against their tokens when opened, and the address is cleaned once
  read. Opening the same link twice doesn't make the versions twice. Not on claude.ai, where a page in an artifact
  frame has no address of its own to share.
- Pick by elimination: with three options or more, "Not sure? Pick by elimination" in Feedback, or U, shows two
  side by side and asks which is better (← and → answer, = says too close to call). The one kept stays, the
  next comes in, and the last one standing becomes the pick. The digest says who won and what it beat
  (`ELIMINATION c "Arcade" won, beating a, b, d`). Escape stops it and changes nothing.
- Three variations: a button in Tweak, or I, makes three versions near the option in focus, each moving a
  few values a small step (colors shift a little in hue and lightness, numbers move within their range). It runs
  on the page with no agent, keeps the proposal as it was, names what moved in each version's summary, and only
  touches the values a search in Tweak shows. Pick the one you like and vary it again to walk toward what you want.
- Find a value: pages with eight values or more get a box at the top of Tweak (or press /). Typing part of a
  name, group or hint keeps only the values that match, groups with none fold away, Enter goes to the first one
  and Escape clears it. The words stay while you switch options.
- Loop a section: a button on the play bar loops the stretch between the key moments around now, [ and ] put
  an end at the current time, and both ends drag on the bar. The digest says which stretch they were looping
  (`LOOPED 3.5-6.5s`). Key moments' names are buttons that go there, and Shift + , and . jump between them.
- Every value side by side: a button in Tweak, or T, opens a table with a row for each value and a column for
  each option, the one in focus outlined. Values that differ from Today are tinted, rows where every option
  agrees fold away until Show all, and a tap takes one value into the option in focus (into a version of your
  own when it is a proposal).
- Mix and match: the Tweak panel opens with a board that has a row for each group of values and a column for
  each proposal. A tap takes that group from that proposal. On a proposal it starts a new version, "My mix",
  so the proposals stay as they were, and the digest says where each group came from (`mix: Colors from a`).
  It replaces the row of "Use … from" buttons under each group, which changed the proposal itself.
- On a phone, the panel opens as tall as it can while one picture still shows whole above it, so Tweak's
  controls are in view from the start and a wide picture leaves no empty band. It opens as a strip, as before,
  when the screen is too short or the view stacks several pictures.
- The feedback skill is 15% shorter for the agent to read each round: comments, several reviewers, the MCP
  server and trackers moved to `references/more.md`.

### Added
- Notes on a video timeline and in Jira: `review.mjs issues <feedback> --format edl --option b --fps 24` writes every note with a
  time as a marker (its meaning's color, its stretch's length, who said it) in the EDL DaVinci Resolve imports, as
  Frame.io exports comments. `--format jira` writes the CSV that Jira's own importer takes: Summary, Issue Type,
  Priority, Description and a Labels column for each label.
- One file to send: a page built from a `review.json` has its pictures inside it (up to 3 MB each, 12 MB in all), so
  `index.html` sent by itself opens with nothing missing. Before, its pictures stayed behind in the folder. Clips and larger
  pictures still sit beside it, and the build says so. Values and feedback keep the files' own names.
- Pictures with notes: a button in Feedback makes a picture of every moment you marked, on every option, with the notes
  drawn in and written under it, and saves them in one `.zip` with the text the agent gets (one picture saves as a
  `.png`). The page goes to each moment itself: the clip's frame, the animation's pose, the angle a model was turned to.
  Colleagues' notes are in them while they show. The most asked-for review feature on Kitsu's board; Unity Asset
  Manager and Frame.io put a picture on each comment. Print summary had one picture per option, at one moment.
- Image sequences: a sprite's sheet can be numbered pictures, `"frames/turn_####.webp"`, the way Blender and game engines
  write a render, with the same frame rate, order, strip and stepping as a sprite sheet. Asked for on Kitsu's board and
  planned there. New example: `examples/coin-spin`.
- Color look-up tables: a `lut` panel lays the files an engine's color grading takes over a still, a 3D `.cube` or the
  strip Unreal (256×16) and Unity (1024×32) use, at any strength, in every view and on the wipe. The line under the
  picture says what the table did to brightness and color strength against Today, and how much is lost to pure black
  or white. Asked for on Kitsu's board; cineSync and OpenRV Web have it. New example: `examples/color-grade`.
- Recorded sounds: a `sound` panel (`"data": { "sounds": { "coin": "sounds/coin.wav" } }`) shows each option's recording as
  a waveform on one timeline, with its length, loudness (LUFS, ITU-R BS.1770) and peak against Today. Switching options
  while it plays goes on from the same moment. Match loudness plays every option as loud as the quietest one, since the
  louder of two sounds tends to win. A pin on the waveform is a note on that moment, a box or circle on that stretch;
  pressing the waveform goes there and dragging loops a stretch. SyncSketch added audio review on request in 2024;
  Frame.io, Pibox and Talkback have it, and Opusonix and SoundCloud match loudness. New example: `examples/pickup-sound`.
- Notes that stay on a 3D model: a mark made on a model keeps the spot on its surface and the angle it was seen from. A
  pin follows its spot as the model turns and moves, faint while the spot is on the far side; a circle, arrow or
  drawing shows from the angle it was drawn at and is its number on the spot the rest of the time. The time beside a
  mark (⟲) turns the model back to that angle at that moment, for your notes, a colleague's, and last round's in a retest.
  The digest names what is under it (`on leg-left, colormap of the model hero, turned 35°, tilted 10°`), and the
  feedback has the point in the model's own units. Models stand still while you draw or type, and in a live review
  followers see the angle the presenter turned to. SyncSketch ties sketches to the camera, Maxon Review pins comments
  to the surface. Review Format 1.3 (`model` on a mark).
- glTF models in the 3D panel: `"models": { "hero": "models/hero.glb" }` (or a `.gltf` with its files beside it) puts a
  real game model in the page with its pictures, vertex colors, bones and morph targets, and plays its animations on
  the shared clock, so every option walks in step and frame stepping, slow motion and the loop work on it. Animation
  and Animation speed are values like any other, and the line under the model says how long the clip is against Today.
  SyncSketch, Frame.io (June 2026) and Maxon Review (November 2026) take the same files. The files are packed at build
  (`node tools/gltf.mjs hero.glb` says what is in one): only what the panel draws is kept, and compressed files are
  refused with how to export them. The readability checks (C) get three for models: clay, wireframe, and a checker
  that shows where a picture is stretched. New example: `examples/hero-walk`.
- Live review together: two or more reviewers on the same page see each other's marks, notes and pointer as they
  go, and can follow one presenter's option, view and playhead. The browsers connect directly (WebRTC): no
  BetterArtifacts server and no account; you swap an invite code and an answer code in any chat. Across two
  networks each browser asks Google's public STUN server for its public address (it sees IP addresses, never the
  review); untick the box to stay on your own network, or name your own STUN or TURN servers with
  `"live": { "ice": [...] }`. Hidden in blind reviews and where the browser has no WebRTC.
- Review sessions: `node tools/session.mjs <pages...> --out today.html` (or `betterartifacts session`) puts several
  review pages in one file, the kit and their pictures inside it once, so it opens like any page with no server. A
  list on the left shows each page and whether you said something on it, Next page (Alt + →) goes on, each page
  keeps what you did while you move between them, and **Send all** saves one session file with every page's
  feedback and copies the combined digest. `review.mjs split` turns it back into one feedback file per page. The
  gallery has a session of three pages. Review Format 1.3 adds the session document.
- A passphrase on a page: `node tools/lock.mjs page.html` (or `betterartifacts lock`) encrypts the whole page
  (AES-256-CTR with an HMAC-SHA-256 tag, key from PBKDF2-SHA-256 at 310,000 rounds) into a file that holds only the
  ciphertext and a passphrase box. Typed in, it opens in the browser with nothing sent: from disk, in a Claude
  Artifact, on a static host or in a pod, with WebCrypto, or the same steps in plain JavaScript where WebCrypto
  isn't offered (plain http). The gallery has a locked copy of health-bar, its passphrase on the card.
  docs/TRUST.md says what it can't do: offline guessing of a weak passphrase, saving what was opened, no expiry.
- A `dialogue` block and an example, `examples/npc-dialogue`, for reviewing writing and translations: the lines of
  a scene typed into a text box on the shared clock, in any of the scene's languages: buttons on each box switch every box at once. Box size, lines, text
  size, text speed, hold, paging, portrait and colors are values like any other. A strip under each box flags
  lines that are cut off, take more than one page, or move on before a player can read them, and names the other
  languages each line is too long in. The page check estimates the same for every option and language.
- A `sprite` block and an example, `examples/slime-hop`, for reviewing sprite animation: a sprite sheet played
  frame by frame on the shared clock at each option's frame rate and frame order, where a repeated frame number
  holds that frame. A strip shows the frames in play order with their pictures (click one to stop on it), the
  loop's length against Today, and onion skin shows the frame before.
- A `shake` block and an example, `examples/hit-shake`, for reviewing hit feel: a screen shake at a hit on the
  shared clock, on a capture, with strength, roll, speed, how it dies down, hit stop, a white flash and a punch
  zoom as values, a graph of the shake over the loop, and how long it takes to settle against Today.
- An `icons` panel and an example, `examples/item-icons`, for reviewing icons: one picture at every size it is
  used, on every background it sits on, with the size the game uses marked.
- A `meter` block and an example, `examples/health-bar`, for reviewing how a health bar shows a hit: a trail of
  the loss, a flash, ticks, a low-health color and pulse, over three hits and a heal.
- A `popup` block and an example, `examples/damage-numbers`, for reviewing floating combat text: size, rise, how
  long numbers stay, a pop, spread, an arc, outline and critical hits, with how many are on screen at once.
- A `controls` panel and an example, `examples/gamepad-controls`, for reviewing button layouts: a gamepad (Xbox,
  PlayStation or Switch) with each action at its button, the buttons with two jobs and the pairs that need one thumb.
- A `camera` block and an example, `examples/camera-follow`, for reviewing a side-scrolling camera: dead zone,
  look ahead, smoothing, zoom and framing on a hero's set run, with how far the hero gets from the middle.
- A `transition` block and an example, `examples/scene-transition`, for reviewing scene changes: a dip to a
  color, cross-fade, wipe, closing circle or push between two pictures, with how long the screen is hidden.
- A `label` set and panel and an example, `examples/prompt-text`, for reviewing game text: a line in a look made
  of values (font, size, weight, color, outline, shadow, a dark band, spacing, capitals) over every background it
  shows on, with the contrast ratio on each color. Expressions can use `contrast(a, b)`.
- [docs/TRUST.md](docs/TRUST.md): what a review page, the local server and the engine bridges can reach, what
  agents should treat as data, and a Content Security Policy for hosting pages yourself. The browser check opens
  every example over http under that policy, in Chrome, Firefox and WebKit.
- The page check warns when two tokens are bound to the same engine field (`~path`), since an apply can keep only
  one of the values. The Unity, Unreal and Godot bridges name any field that a feedback document sets twice, in
  the result (`twice`) and its summary, and write the later value, as before.
- Every example and the gallery are opened in real Chrome, Firefox and WebKit (the engine of Safari) on GitHub, at desktop and phone size, on
  each pull request (`test/browser/check.mjs`): page errors, the kit's layout audit, controls covered by other
  elements, and one review done by hand with real keys, mouse and typing, checked against the digest. Pictures of
  each page go to the `browser-shots` branch.
- The Unity bridge is compiled as C# 9 and its export, apply, capture, inbox and batch paths run against a
  stand-in for the Unity API (`test/unity`), in the Engines workflow. It is still not run in a real Unity editor.
- A post-processing look example (`examples/post-look`): one still of the sky islands level graded four ways
  (brightness, contrast, saturation, glow, fog, each bound to the level's Godot Environment) and compared with a
  wipe, built from `review.json` with no script. The recipe is in the page skill's recipes.

### Fixed
- On a claude.ai page, Save file and Summary page did nothing: a plain download link is blocked there. They now
  save through the page's downloads permission (`"downloads": true` in the declared capabilities, now in every
  quickstart), and say so when the page lacks it.
- In WebKit (Safari), a color with see-through, like `#ffffff0d`, was cut off in its box in the Tweak panel: the
  box shrank to make room for the slider. It keeps its width now.
- An image token with a group, label or hint after its picture (`"image =stills/a.webp :Shot ?…"`) left the
  picture out of the built page; `review.mjs` now copies it.
- On a phone, the two hold buttons on a round 2 picture (hold for Today, hold for round 1) showed the same icon
  and no words; each now keeps its short name.
- The release now carries an Unreal plugin zip for each of UE 5.6, 5.7 and 5.8, as Fab asks; 0.27.5 had only 5.8.

## 0.27.5 (2026-12-14)

The first tagged release. Everything below was built between 2026-12-13 and 2026-12-14.

### Latest
- Tokens can be in metres (`m`), so a distance in a 3D game shows its unit beside the slider; the Review Format
  lists `deg/s`, `bpm` and `m` as 1.1 units. The dash-clips example uses it.
- Two examples now use a real open-source game instead of drawn stand-ins: dash-clips plays four takes rendered
  from the models and animations of Kenney's Starter Kit 3D Platformer (CC0 art), and cutscene-timing is a level
  intro with stills shot in that kit's own level. Credits are in `examples/CREDITS.md` and NOTICE; the scripts that
  make the files are next to each example.
- A Godot add-on (`engines/godot/addons/betterartifacts`, Godot 4.2+): Project > Tools > Review Kit copies a
  node's or resource's values as tokens and applies a review's pick from the clipboard or a feedback file, as one
  undo step per file; while the editor runs it answers the same inbox commands as the Unity and Unreal bridges
  (ping, export, capture, apply), and capture renders each option of a scene to a picture without changing the
  scene in the editor. It comes with a demo scene and its review page, and is laid out for the Godot Asset Library
  (a `godot-addon` branch holds the add-on alone, with its license). `doctor --fix` installs it in a Godot project.
- An Unreal plugin (`engines/unreal/BetterArtifacts`): a Tools > Review Kit menu (apply from the clipboard or a
  file, start the inbox, open the guide), the Python bridge in its `Content/Python`, and the inbox started when the
  editor opens, without making any folder. Laid out for Fab's code plugin rules. `doctor` knows it.
- The Unreal bridge gains `apply_from_menu()` and `start_inbox(create=False)`.
- `node tools/version.mjs` keeps the add-on's and the plugin's versions with the kit's; `node tools/engines.mjs`
  builds the engine packages, and each release now carries `betterartifacts-godot-X.Y.Z.zip` and
  `betterartifacts-unreal-X.Y.Z-UE5.8.zip`. A new Engines workflow runs the add-on in real Godot editors, headless.
- Dragging a model no longer scrolls its card, which hid the card's name.
- In the All options view, dragging a model to turn it no longer opens or picks the option where the drag ends.
- 3D models stop turning by themselves while you drag or zoom them, and carry on from the same angle three seconds
  after you let go.
- Notes of marks close together no longer print over each other or over a pin: a note on the left of its pin ends
  before the pin's head, and a note that would cover another sits on the other side of its mark when that is free,
  before it steps down.
- Recorded clips stay on the page clock, so the frame on screen matches the time and the moments on the bar;
  options can carry their own moments (Review Format 1.1); the time readout keeps one width, so the play bar no
  longer shifts as a clip plays. The dash-clips example lights a DASH key on the press and has no ghosting.
- The examples gallery shows a picture of each page on its card. The pictures are files next to each example, so
  the gallery still works opened from disk or from the offline zip.

### The format
- Review Format 1.0: a versioned spec for `review.json`, the feedback document and the reply file, with JSON
  Schemas, `validate` and `migrate` (#58). Review Format 1.1 adds hints and display names for choices (#59).
- A conformance suite with a runner for readers in any language (#60), and a second reader in plain Python (#61).

### Review pages
- One self-contained HTML file per review: Today next to proposals, side by side, grid, wipe and overlay views,
  hold to flash the baseline, a Tweak panel for every value, layout edits, marks (pin, pen, circle, arrow,
  cross), stars, a pick, notes (#1, #34).
- Blocks for game work: particles, motion and easing curves, synthesized sound effects, music loops, cutscene
  sequences, tile maps with routes, balance tables (#3), recorded clips (#28), 3D models (#40, #41).
- Blind compare (#11) and tuning sweeps (#19, #20).
- Feedback as a file with no server, saved and opened on any page (#30); the agent closes each note and a
  decision log lives in the page (#31); several reviewers side by side, and a merge with votes (#32).
- Record your play: marks carry the last seconds of input, and Replay runs it on every option (#33).
- Part links to where each part lives in the game (#36), a printable summary (#37), issue export (#38).
- Pages show only the controls they can use, fit text in narrow layouts, and pass a layout audit (#44 to #57); every control has a tooltip and the side panel folds on narrow windows (#59, #63).

### Tools and engines
- `review.mjs`: a page from one `review.json` (#5), the capture command (#6), next round (#7), wait for Send
  (#8), apply the pick to JSON and Godot files (#12, #15), doctor and doctor --fix (#18, #23), ask (#24).
- Unity and Unreal editor bridges, Godot with no plugin, web and config-file projects (#1, #4, #13, #15).
- An optional MCP server that reads feedback from disk for an agent (#39).
- The examples gallery on GitHub Pages (#35, #42).

### Project
- README for outside readers, CONTRIBUTING, SECURITY, CODEOWNERS and tests on every pull request (#43).
- Releases: one version for the kit, npm and the Unity package, a `betterartifacts` command, a Unity package
  install by git URL, and a release workflow with checksums and build provenance (#62).
- Provenance: NOTICE, a name-use policy (TRADEMARKS.md), a `generator` mark in every built page and a kit header
  naming the official repository (#64).
